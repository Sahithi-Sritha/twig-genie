import { apiError, json } from '@/lib/api';
import { getRequestUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user) return json({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Log in to continue.' } }, 401);
    return json({ ok: true, user: toPublicUser(user) });
  } catch (err) {
    return apiError(err);
  }
}
