import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { users, type User } from '@/lib/db/schema';
import { cityCoords, normalizeCity } from '@/lib/commerce/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/commerce/policy';
import { hashPassword } from './crypto';

/** Cookie that marks the mock session. Value "out" means the demo user logged out. */
export const MOCK_COOKIE = 'twiggy_mock';
export const DEMO_EMAIL = 'demo@twiggy.local';
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

/**
 * Mock auth is the default. It signs every visitor in as one shared demo
 * profile, so the app works without accounts while the real auth is wired up.
 * Set TWIGGY_AUTH_MODE=real to use email + password accounts.
 */
export function isMockAuth(): boolean {
  return process.env.TWIGGY_AUTH_MODE !== 'real';
}

export type DemoProfileInput = {
  name?: string;
  city?: string;
  address?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
};

/** Returns the shared demo user, creating it on first use. */
export async function getDemoUser(): Promise<User> {
  const db = await getDb();
  const [existing] = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  if (existing) return existing;
  const city = normalizeCity('Bengaluru');
  const loc = cityCoords(city);
  const [created] = await db
    .insert(users)
    .values({
      email: DEMO_EMAIL,
      passwordHash: hashPassword('mock-auth-only'),
      name: 'Sahithi',
      city,
      addressText: 'Indiranagar, Bengaluru',
      lat: loc.lat,
      lng: loc.lng,
      diet: 'veg',
      allergens: ['peanut'],
      defaultBudget: 500,
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [row] = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  return row;
}

/** Applies mock signup fields to the demo profile. */
export async function updateDemoUser(input: DemoProfileInput): Promise<User> {
  const current = await getDemoUser();
  const patch: Partial<typeof users.$inferInsert> = {};
  if (input.name?.trim()) patch.name = input.name.trim().slice(0, 60);
  if (input.city) {
    const city = normalizeCity(input.city);
    patch.city = city;
    const loc = cityCoords(city);
    patch.lat = loc.lat;
    patch.lng = loc.lng;
  }
  if (input.address?.trim()) patch.addressText = input.address.trim().slice(0, 240);
  if (input.diet) patch.diet = normalizeDiet(input.diet);
  if (input.allergens) patch.allergens = normalizeAllergens(input.allergens);
  if (typeof input.budget === 'number' && Number.isFinite(input.budget)) {
    patch.defaultBudget = Math.min(100_000, Math.max(50, Math.round(input.budget)));
  }
  if (Object.keys(patch).length === 0) return current;
  const db = await getDb();
  const [updated] = await db.update(users).set(patch).where(eq(users.id, current.id)).returning();
  return updated ?? current;
}
