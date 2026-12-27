import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { apiError, json, readJson } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { createGroupOrder } from '@/lib/commerce/groupOrders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const schema = z.object({
  restaurant_id: z.string().max(20).optional(),
  title: z.string().max(80).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to start a group order.' } }, 401);
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'Invalid group order details.' } }, 400);
    const db = await getDb();
    const group = await createGroupOrder(db, user, parsed.data);
    const origin = process.env.APP_BASE_URL?.replace(/\/$/, '') || req.nextUrl.origin;
    return json({ ok: true, group, url: `${origin}/group/${group.code}` });
  } catch (err) {
    return apiError(err);
  }
}
