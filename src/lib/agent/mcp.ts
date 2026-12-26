import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export type McpToolInfo = {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
};

export type McpPayload = Record<string, unknown> & {
  ok: boolean;
  error?: { code?: string; message?: string; [key: string]: unknown };
};

export type GenieMcp = {
  tools: McpToolInfo[];
  call(name: string, args?: Record<string, unknown>): Promise<McpPayload>;
  close(): Promise<void>;
};

/**
 * Opens a real MCP client connection to Twiggy's own `/mcp` endpoint, using
 * the signed-in user's bearer token. Genie does not call commerce services
 * directly: every read and write goes through these MCP tools. The connection
 * is short-lived (one chat turn).
 */
export async function openGenieMcp(origin: string, token: string): Promise<GenieMcp> {
  const client = new Client({ name: 'twiggy-genie-agent', version: '1.0.0' });
  const base = origin.endsWith('/') ? origin : `${origin}/`;
  const transport = new StreamableHTTPClientTransport(new URL('/mcp', base), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);

  const listed = await client.listTools();
  const tools: McpToolInfo[] = listed.tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
  }));

  async function call(name: string, args: Record<string, unknown> = {}): Promise<McpPayload> {
    const res = await client.callTool({ name, arguments: args });
    const blocks = Array.isArray(res.content) ? res.content : [];
    const text = blocks
      .filter((b): b is { type: 'text'; text: string } => (b as { type?: string }).type === 'text')
      .map((b) => b.text)
      .join('\n');
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(text || '{}') as Record<string, unknown>;
    } catch {
      payload = { ok: !res.isError, text };
    }
    if (res.isError && payload.ok !== false) {
      payload = { ok: false, error: { code: 'TOOL_ERROR', message: text || 'Tool call failed.' } };
    }
    return payload as McpPayload;
  }

  return {
    tools,
    call,
    close: async () => {
      try {
        await client.close();
      } catch {
        /* already closed */
      }
    },
  };
}
