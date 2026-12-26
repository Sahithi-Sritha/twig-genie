import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import type { User } from '@/lib/db/schema';
import { getDemoUser, isMockAuth, MOCK_COOKIE } from './mock';
import { SESSION_COOKIE, userFromApiToken, userFromBearer, userFromSessionToken } from './service';

/** Session user from the httpOnly cookie (web pages and browser API calls). */
export async function getSessionUser(): Promise<User | null> {
  const store = await cookies();
  if (isMockAuth()) {
    // Mock mode: always signed in as the demo user unless that user logged out.
    if (store.get(MOCK_COOKIE)?.value === 'out') return null;
    return getDemoUser();
  }
  return userFromSessionToken(store.get(SESSION_COOKIE)?.value);
}

/**
 * User for JSON API routes. Accepts the session cookie (or the mock user) or
 * an MCP bearer token, so scripts and tests can call the same endpoints with
 * `Authorization: Bearer`.
 */
export async function getRequestUser(req: NextRequest): Promise<User | null> {
  const bearer = req.headers.get('authorization');
  if (bearer) return userFromBearer(bearer);
  if (isMockAuth()) {
    if (req.cookies.get(MOCK_COOKIE)?.value === 'out') return null;
    return getDemoUser();
  }
  return userFromSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
}

export function bearerFromRequest(req: NextRequest): string | null {
  const match = /^Bearer\s+(.+)$/i.exec((req.headers.get('authorization') ?? '').trim());
  return match?.[1] ?? null;
}

export { userFromApiToken };
