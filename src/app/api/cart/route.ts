import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { buildCartView, buildWarnings, clearCart, getOpenCart } from '@/lib/commerce/cart';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const db = await getDb();
    const cart = await buildCartView(db, user, await getOpenCart(db, user.id));
    return json({ ok: true, cart, warnings: buildWarnings(cart, user) });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const db = await getDb();
    const cart = await clearCart(db, user);
    return json({ ok: true, cart, warnings: [] });
  } catch (err) {
    return apiError(err);
  }
}
