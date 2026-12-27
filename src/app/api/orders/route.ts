import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { listOrders } from '@/lib/commerce/orders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const db = await getDb();
    const orders = await listOrders(db, user, 5);
    const active = orders.find((o) => o.status !== 'CANCELLED' && o.status !== 'DELIVERED') ?? null;
    return json({ ok: true, orders, active });
  } catch (err) {
    return apiError(err);
  }
}
