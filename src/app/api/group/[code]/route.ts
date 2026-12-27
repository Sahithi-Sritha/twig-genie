import type { NextRequest } from 'next/server';
import { apiError, json } from '@/lib/api';
import { getGroupOrderView } from '@/lib/commerce/groupOrders';
import { getDb } from '@/lib/db';
import { dishes } from '@/lib/db/schema';
import { asc, eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await ctx.params;
    const db = await getDb();
    const group = await getGroupOrderView(db, code);
    const menu = group.restaurant
      ? await db
          .select({
            id: dishes.id,
            name: dishes.name,
            price: dishes.price,
            veg_type: dishes.vegType,
            spice_level: dishes.spiceLevel,
          })
          .from(dishes)
          .where(eq(dishes.restaurantId, group.restaurant.id))
          .orderBy(asc(dishes.price))
      : [];
    return json({ ok: true, group, menu });
  } catch (err) {
    return apiError(err);
  }
}
