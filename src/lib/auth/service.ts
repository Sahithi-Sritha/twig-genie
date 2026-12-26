import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { Db } from '@/lib/db';
import { getDb } from '@/lib/db';
import { apiTokens, sessions, users, type User } from '@/lib/db/schema';
import { hashPassword, newRawToken, sha256, verifyPassword } from './crypto';
import { cityCoords, normalizeCity } from '@/lib/commerce/geo';
import { normalizeAllergens, normalizeDiet } from '@/lib/commerce/policy';

export const SESSION_COOKIE = 'twiggy_session';
const SESSION_DAYS = 30;

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  budget: number;
};

export function toPublicUser(u: User): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.addressText,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    budget: u.defaultBudget,
  };
}

export type SignupInput = {
  email: string;
  password: string;
  name?: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
  address?: string;
};

export async function signup(input: SignupInput): Promise<{ user: User; token: string }> {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) throw new AuthError('EMAIL_TAKEN', 'An account with this email already exists.');
  const city = normalizeCity(input.city);
  const loc = cityCoords(city);
  const [user] = await db
    .insert(users)
    .values({
      email,
      passwordHash: hashPassword(input.password),
      name: (input.name ?? email.split('@')[0]).slice(0, 60),
      city,
      addressText: (input.address ?? `${city} city centre`).slice(0, 240),
      lat: loc.lat,
      lng: loc.lng,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergens(input.allergens),
      defaultBudget: Math.min(100_000, Math.max(50, Math.round(input.budget ?? 500))),
    })
    .returning();
  const token = await createSession(user.id, db);
  return { user, token };
}

export class AuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function login(emailRaw: string, password: string): Promise<{ user: User; token: string }> {
  const db = await getDb();
  const email = emailRaw.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new AuthError('INVALID_CREDENTIALS', 'Email or password is not correct.');
  }
  const token = await createSession(user.id, db);
  return { user, token };
}

export async function createSession(userId: string, db?: Db): Promise<string> {
  const d = db ?? (await getDb());
  const token = newRawToken('ses');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await d.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  return token;
}

export async function userFromSessionToken(token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function deleteSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}

/**
 * Issues an MCP bearer token for a user. Only the hash is stored, so the raw
 * value must be shown once (or used immediately, as the eval and agent do).
 */
export async function createApiToken(
  userId: string,
  options: { label?: string; expiresInMs?: number | null } = {},
): Promise<string> {
  const db = await getDb();
  const raw = newRawToken('twg');
  await db.insert(apiTokens).values({
    tokenHash: sha256(raw),
    userId,
    label: options.label ?? 'mcp',
    expiresAt: options.expiresInMs ? new Date(Date.now() + options.expiresInMs) : null,
  });
  return raw;
}

/** Resolves an `Authorization: Bearer ...` token to its user. */
export async function userFromBearer(authHeader: string | null | undefined): Promise<User | null> {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  return userFromApiToken(match[1]);
}

export async function userFromApiToken(raw: string): Promise<User | null> {
  if (!raw) return null;
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .select({ user: users, tokenId: apiTokens.id })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(
      and(
        eq(apiTokens.tokenHash, sha256(raw)),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now)),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  // Best-effort activity timestamp; a failure must not block the request.
  db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.tokenId)).catch(() => {});
  return row.user;
}

export async function revokeCurrentApiTokens(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(apiTokens).where(eq(apiTokens.userId, userId));
}

/** Deletes one API token by its raw value (used to clean up per-turn agent tokens). */
export async function deleteApiTokenByRaw(raw: string): Promise<void> {
  if (!raw) return;
  try {
    const db = await getDb();
    await db.delete(apiTokens).where(eq(apiTokens.tokenHash, sha256(raw)));
  } catch {
    /* cleanup must never break a chat response */
  }
}
