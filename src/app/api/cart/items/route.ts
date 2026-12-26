import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { apiError, json, readJson } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { addToCart } from '@/lib/commerce/cart';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const schema = z.object({
  dish_id: z.string().min(2).max(20),
  qty: z.number().int().min(0).max(20).optional(),
  replace_cart: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'dish_id is required.' } }, 400);
    const db = await getDb();
    const result = await addToCart(db, user, parsed.data);
    return json({ ok: true, ...result });
  } catch (err) {
    return apiError(err);
  }
}
