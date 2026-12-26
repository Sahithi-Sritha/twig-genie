import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { cancelOrder } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const { id } = await ctx.params;
    const db = await getDb();
    const order = await cancelOrder(db, user, id);
    return json({ ok: true, order });
  } catch (err) {
    return apiError(err);
  }
}
