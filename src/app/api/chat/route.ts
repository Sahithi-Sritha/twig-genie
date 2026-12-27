import type { NextRequest } from 'next/server';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  dynamicTool,
  jsonSchema,
  stepCountIs,
  streamText,
  type ToolSet,
  type UIMessage,
} from 'ai';
import { apiError, json, readJson } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { createApiToken, deleteApiTokenByRaw } from '@/lib/auth/service';
import type { User } from '@/lib/db/schema';
import { extractUserTexts, isConfirmationText, latestUserText } from '@/lib/agent/confirm';
import { openGenieMcp, type GenieMcp } from '@/lib/agent/mcp';
import { runOfflinePlanner, type PlannerResult } from '@/lib/agent/planner';
import { buildSystemPrompt } from '@/lib/agent/prompt';
import { listOrders } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const DEFAULT_MODEL = 'google/gemini-2.5-flash';
const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';
const GROK_DEFAULT_MODEL = 'grok-2-latest';

/** Streams a planner result with the same UI message format the LLM path uses. */
function offlineResponse(result: PlannerResult): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      let i = 0;
      for (const entry of result.trace) {
        const toolCallId = `call_${Date.now().toString(36)}_${i++}`;
        writer.write({ type: 'tool-input-start', toolCallId, toolName: entry.name, dynamic: true });
        writer.write({ type: 'tool-input-available', toolCallId, toolName: entry.name, input: entry.input, dynamic: true });
        writer.write({ type: 'tool-output-available', toolCallId, output: entry.output, dynamic: true });
      }
      const textId = `txt_${Date.now().toString(36)}`;
      writer.write({ type: 'text-start', id: textId });
      writer.write({ type: 'text-delta', id: textId, delta: result.text });
      writer.write({ type: 'text-end', id: textId });
      writer.write({ type: 'message-metadata', messageMetadata: { model: result.model, trace: result.trace.map((t) => t.name) } });
      writer.write({ type: 'finish', finishReason: 'stop', messageMetadata: { model: result.model, trace: result.trace.map((t) => t.name) } });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

async function offline(mcp: GenieMcp, user: User, messages: UIMessage[]): Promise<Response> {
  const result = await runOfflinePlanner(mcp, user, extractUserTexts(messages));
  return offlineResponse(result);
}

/**
 * Genie chat endpoint. The browser sends the UI message history; the server
 * opens a short-lived MCP client to /mcp with a per-turn bearer token, exposes
 * those MCP tools to the model, and streams text plus a visible tool trace.
 * Without OPENROUTER_API_KEY it uses the deterministic offline planner on the
 * same MCP tools.
 */
export async function POST(req: NextRequest) {
  let mcp: GenieMcp | null = null;
  let token = '';
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);

    const body = await readJson(req);
    const messages = (Array.isArray(body.messages) ? body.messages : []) as UIMessage[];
    if (messages.length === 0) {
      return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'messages is required.' } }, 400);
    }

    // Genie calls Twiggy's own /mcp endpoint. In local, preview and self-hosted
    // runs that is the loopback address (a proxy in front may terminate TLS,
    // so the public URL is not always reachable from inside). On Vercel the
    // deployment URL works from a function.
    const port = process.env.PORT || '3000';
    const origin =
      process.env.APP_BASE_URL?.replace(/\/$/, '') ||
      (process.env.VERCEL ? req.nextUrl.origin : `http://127.0.0.1:${port}`);
    token = await createApiToken(user.id, { label: 'genie-turn', expiresInMs: 10 * 60 * 1000 });
    mcp = await openGenieMcp(origin, token);

    const openrouterKey = process.env.OPENROUTER_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const grokKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY;
    const apiKey = openrouterKey || geminiKey || grokKey;
    if (!apiKey) {
      const res = await offline(mcp, user, messages);
      await mcp.close();
      await deleteApiTokenByRaw(token);
      return res;
    }

    const latest = latestUserText(messages);
    const userConfirmed = isConfirmationText(latest);

    // Bridge the MCP tools into AI SDK tools. Confirmation gates live here, in
    // code, so a confused or injected model cannot skip the user's yes.
    const tools: ToolSet = {};
    for (const toolInfo of mcp.tools) {
      tools[toolInfo.name] = dynamicTool({
        description: toolInfo.description ?? toolInfo.name,
        inputSchema: jsonSchema(toolInfo.inputSchema as Parameters<typeof jsonSchema>[0]),
        execute: async (input) => {
          const args: Record<string, unknown> = { ...((input as Record<string, unknown>) ?? {}) };
          if (toolInfo.name === 'place_order' && !userConfirmed) {
            return {
              ok: false,
              error: {
                code: 'USER_CONFIRMATION_REQUIRED',
                message:
                  'The user has not clearly said yes to the preview yet. Show the preview and ask one clear yes/no question. Do not call place_order on the next turn until the user says yes.',
              },
            };
          }
          if (toolInfo.name === 'preview_order' && args.high_value_ack === true && !userConfirmed) {
            // Above-₹2000 orders need the user's second confirmation, not the model's.
            args.high_value_ack = false;
          }
          return mcp!.call(toolInfo.name, args);
        },
      });
    }

    const providerKind = openrouterKey ? 'openrouter' : geminiKey ? 'gemini' : 'grok';
    const modelName =
      providerKind === 'openrouter'
        ? process.env.OPENROUTER_MODEL || DEFAULT_MODEL
        : providerKind === 'gemini'
          ? process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL
          : process.env.GROK_MODEL || GROK_DEFAULT_MODEL;
    const provider = createOpenAICompatible({
      name: providerKind,
      baseURL:
        providerKind === 'openrouter'
          ? 'https://openrouter.ai/api/v1'
          : providerKind === 'gemini'
            ? 'https://generativelanguage.googleapis.com/v1beta/openai'
            : process.env.GROK_BASE_URL || 'https://api.x.ai/v1',
      apiKey,
      headers: providerKind === 'openrouter' ? { 'HTTP-Referer': origin, 'X-Title': 'Twiggy Genie' } : {},
    });

    let cleaned = false;
    const cleanup = async () => {
      if (cleaned) return;
      cleaned = true;
      try {
        await mcp?.close();
      } finally {
        await deleteApiTokenByRaw(token);
      }
    };

    const db = await getDb();
    const recentOrders = await listOrders(db, user, 3).catch(() => []);

    const result = streamText({
      model: provider(modelName),
      system: buildSystemPrompt(user, new Date(), recentOrders),
      messages: convertToModelMessages(messages),
      tools,
      stopWhen: stepCountIs(12),
      temperature: 0.2,
      onError: ({ error }) => {
        console.error('[genie] LLM error:', error);
        void cleanup();
      },
      onFinish: async () => {
        await cleanup();
      },
    });

    return result.toUIMessageStreamResponse({
      messageMetadata: ({ part }) =>
        part.type === 'finish'
          ? { model: modelName, usage: part.totalUsage }
          : undefined,
    });
  } catch (err) {
    try {
      await mcp?.close();
      if (token) await deleteApiTokenByRaw(token);
    } catch {
      /* ignore cleanup errors */
    }
    return apiError(err);
  }
}
