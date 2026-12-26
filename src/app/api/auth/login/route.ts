import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readJson } from '@/lib/api';
import { SESSION_COOKIE, login, toPublicUser } from '@/lib/auth/service';
import { getDemoUser, isMockAuth, MOCK_COOKIE, SESSION_MAX_AGE } from '@/lib/auth/mock';

const schema = z.object({ email: z.string().email(), password: z.string().min(1) });

function sessionCookie(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

export async function POST(req: Request) {
  try {
    if (isMockAuth()) {
      // Mock auth: any email and password signs in as the shared demo user.
      const user = await getDemoUser();
      const res = NextResponse.json({ ok: true, user: toPublicUser(user), mock: true });
      res.cookies.set(MOCK_COOKIE, 'in', sessionCookie(SESSION_MAX_AGE));
      return res;
    }
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: { code: 'BAD_REQUEST', message: 'Email and password are required.' } }, { status: 400 });
    }
    const { user, token } = await login(parsed.data.email, parsed.data.password);
    const res = NextResponse.json({ ok: true, user: toPublicUser(user) });
    res.cookies.set(SESSION_COOKIE, token, sessionCookie(SESSION_MAX_AGE));
    return res;
  } catch (err) {
    return apiError(err);
  }
}
