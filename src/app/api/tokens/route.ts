import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { createApiToken } from '@/lib/auth/service';
import { getDb } from '@/lib/db';
import { apiTokens } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

const TOKEN_DAYS = 30;

/**
 * Creates a fresh MCP bearer token for the signed-in user so they can connect
 * a real client (Claude Desktop, Cursor, MCP Inspector). The raw token is
 * returned once; only its hash is stored. Older manual tokens are revoked.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);

    const db = await getDb();
    await db.delete(apiTokens).where(and(eq(apiTokens.userId, user.id), eq(apiTokens.label, 'manual')));
    const token = await createApiToken(user.id, { label: 'manual', expiresInMs: TOKEN_DAYS * 24 * 60 * 60 * 1000 });

    const origin = process.env.APP_BASE_URL?.replace(/\/$/, '') || req.nextUrl.origin;
    return json({
      ok: true,
      token,
      endpoint: `${origin}/mcp`,
      expires_in_days: TOKEN_DAYS,
      note: 'Copy it now. It is shown once and cannot be recovered.',
    });
  } catch (err) {
    return apiError(err);
  }
}
