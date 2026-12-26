import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { apiError, json, readJson } from '@/lib/api';
import { createApiToken, toPublicUser } from '@/lib/auth/service';
import { hashPassword } from '@/lib/auth/crypto';
import { getDb } from '@/lib/db';
import { ensureSeeded } from '@/lib/db/seed';
import { users } from '@/lib/db/schema';
import { cityCoords, normalizeCity } from '@/lib/commerce/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/commerce/policy';

export const dynamic = 'force-dynamic';

const schema = z.object({
  diet: z.string().max(20).optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  city: z.string().max(40).optional(),
  budget: z.number().min(50).max(100000).optional(),
  name: z.string().max(60).optional(),
  address: z.string().max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/**
 * Required test contract: creates a FRESH user with the given profile and
 * returns {"token": "..."}. The token works as the MCP bearer token.
 *   curl -X POST /api/eval/token -H 'content-type: application/json' \
 *        -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
 */
export async function POST(req: Request) {
  try {
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) {
      return json({ ok: false, error: { code: 'BAD_REQUEST', message: 'Invalid profile body.' } }, 400);
    }
    const input = parsed.data;
    const city = normalizeCity(input.city);
    const loc = cityCoords(city);
    const db = await getDb();
    // First eval call on a fresh database seeds the catalog (no seed step needed).
    await ensureSeeded(db);
    const suffix = randomBytes(8).toString('hex');
    const diet = normalizeDiet(input.diet);
    const allergens = normalizeAllergens(input.allergens);

    const [user] = await db
      .insert(users)
      .values({
        email: `eval-${suffix}@twiggy.test`,
        passwordHash: hashPassword(randomBytes(16).toString('hex')),
        name: input.name?.trim() || `Eval ${diet}`,
        city,
        addressText: input.address?.trim() || `${city} city centre`,
        lat: input.lat ?? loc.lat,
        lng: input.lng ?? loc.lng,
        diet,
        allergens,
        defaultBudget: Math.round(input.budget ?? 500),
      })
      .returning();

    const token = await createApiToken(user.id, { label: 'eval-token' });
    return json({
      token,
      user_id: user.id,
      profile: toPublicUser(user),
    });
  } catch (err) {
    return apiError(err);
  }
}
