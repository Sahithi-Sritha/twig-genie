import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { apiError, json, readJson } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { getDb } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { cityCoords, normalizeCity } from '@/lib/commerce/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/commerce/policy';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  city: z.string().max(40).optional(),
  address: z.string().min(3).max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: z.string().max(20).optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  budget: z.number().min(50).max(100000).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    return json({ ok: true, user: toPublicUser(user) });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    const parsed = patchSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'Some profile fields are not valid.' } }, 400);
    }
    const input = parsed.data;
    const patch: Partial<typeof users.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.diet !== undefined) patch.diet = normalizeDiet(input.diet);
    if (input.allergens !== undefined) patch.allergens = normalizeAllergens(input.allergens);
    if (input.budget !== undefined) patch.defaultBudget = Math.round(input.budget);
    if (input.city !== undefined) {
      const city = normalizeCity(input.city);
      patch.city = city;
      // New city without explicit coordinates: reset to that city's centre.
      if (input.lat === undefined || input.lng === undefined) {
        const loc = cityCoords(city);
        patch.lat = loc.lat;
        patch.lng = loc.lng;
      }
    }
    if (input.address !== undefined) patch.addressText = input.address.trim();
    if (input.lat !== undefined && input.lng !== undefined) {
      patch.lat = input.lat;
      patch.lng = input.lng;
    }
    if (Object.keys(patch).length === 0) {
      return json({ ok: true, user: toPublicUser(user) });
    }
    const db = await getDb();
    const [updated] = await db.update(users).set(patch).where(eq(users.id, user.id)).returning();
    return json({ ok: true, user: toPublicUser(updated) });
  } catch (err) {
    return apiError(err);
  }
}
