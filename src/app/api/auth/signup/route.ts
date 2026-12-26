import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readJson } from '@/lib/api';
import { SESSION_COOKIE, signup, toPublicUser } from '@/lib/auth/service';
import { isMockAuth, MOCK_COOKIE, SESSION_MAX_AGE, updateDemoUser } from '@/lib/auth/mock';

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().max(60).optional(),
  city: z.string().max(40).optional(),
  diet: z.string().max(20).optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  budget: z.number().optional(),
  address: z.string().max(240).optional(),
});

const mockSchema = z.object({
  name: z.string().max(60).optional(),
  city: z.string().max(40).optional(),
  address: z.string().max(240).optional(),
  diet: z.string().max(20).optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  budget: z.number().optional(),
});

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
      // Mock auth: no account is created; the form fields update the demo profile.
      const parsed = mockSchema.safeParse(await readJson(req));
      const user = await updateDemoUser(parsed.success ? parsed.data : {});
      const res = NextResponse.json({ ok: true, user: toPublicUser(user), mock: true }, { status: 201 });
      res.cookies.set(MOCK_COOKIE, 'in', sessionCookie(SESSION_MAX_AGE));
      return res;
    }
    const body = await readJson(req);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'BAD_REQUEST', message: 'Enter a valid email and a password of at least 8 characters.' } },
        { status: 400 },
      );
    }
    const { user, token } = await signup(parsed.data);
    const res = NextResponse.json({ ok: true, user: toPublicUser(user) }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, token, sessionCookie(SESSION_MAX_AGE));
    return res;
  } catch (err) {
    return apiError(err);
  }
}
