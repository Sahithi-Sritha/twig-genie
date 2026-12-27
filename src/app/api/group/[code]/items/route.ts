import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { apiError, json, readJson } from '@/lib/api';
import { addGroupOrderItem } from '@/lib/commerce/groupOrders';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const schema = z.object({
  participant_name: z.string().min(1).max(40),
  dish_id: z.string().min(2).max(20),
  qty: z.number().int().min(1).max(10).optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await ctx.params;
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) {
      return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'Enter your name and pick a valid dish.' } }, 400);
    }
    const db = await getDb();
    const group = await addGroupOrderItem(db, code, parsed.data);
    return json({ ok: true, group });
  } catch (err) {
    return apiError(err);
  }
}
