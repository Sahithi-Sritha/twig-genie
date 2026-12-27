import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { importGroupOrderToHostCart } from '@/lib/commerce/groupOrders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in as the host to load this order.' } }, 401);
    const { code } = await ctx.params;
    const db = await getDb();
    const result = await importGroupOrderToHostCart(db, user, code);
    return json(result);
  } catch (err) {
    return apiError(err);
  }
}
