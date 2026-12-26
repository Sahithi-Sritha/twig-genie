import type { NextRequest } from 'next/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { userFromBearer } from '@/lib/auth/service';
import { buildMcpServer } from '@/lib/mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function rpcError(status: number, code: number, message: string) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Stateless Streamable HTTP MCP endpoint. Auth is a per-user bearer token
 * (`Authorization: Bearer twg_...`). Each request gets a fresh server bound
 * to that user, so no session state is shared between users.
 */
export async function POST(req: NextRequest) {
  const user = await userFromBearer(req.headers.get('authorization'));
  if (!user) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized: send Authorization: Bearer <token>.' }, id: null }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer realm="twiggy"', ...CORS },
      },
    );
  }

  const server = buildMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export async function GET() {
  return rpcError(405, -32000, 'Method not allowed. This stateless MCP endpoint accepts POST only.');
}

export async function DELETE() {
  return rpcError(405, -32000, 'Method not allowed. This stateless MCP endpoint accepts POST only.');
}
