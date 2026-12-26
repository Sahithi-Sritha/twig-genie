import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { deleteSession, SESSION_COOKIE } from '@/lib/auth/service';
import { isMockAuth, MOCK_COOKIE, SESSION_MAX_AGE } from '@/lib/auth/mock';

export async function POST() {
  const store = await cookies();
  await deleteSession(store.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  if (isMockAuth()) {
    // Remember the logout in mock mode; login or signup clears it again.
    res.cookies.set(MOCK_COOKIE, 'out', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
  }
  return res;
}
