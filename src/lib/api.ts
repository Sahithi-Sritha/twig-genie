import { NextResponse } from 'next/server';
import { AuthError } from '@/lib/auth/service';
import { CommerceError, errorPayload } from '@/lib/commerce/errors';

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

const COMMERCE_STATUS: Record<string, number> = {
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  CART_EMPTY: 400,
  CART_RESTAURANT_CONFLICT: 409,
  RESTAURANT_CLOSED: 409,
  ALLERGEN_VIOLATION: 422,
  DIET_VIOLATION: 422,
  VALIDATION_FAILED: 422,
  INVALID_QTY: 400,
  BUDGET_EXCEEDED: 422,
  CONFIRMATION_INVALID: 400,
  CONFIRMATION_USED: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_SUPERSEDED: 409,
  HIGH_VALUE_CONFIRMATION_REQUIRED: 409,
  CART_CHANGED: 409,
  CANNOT_CANCEL: 409,
  BAD_REQUEST: 400,
};

/** Maps domain errors to HTTP responses with a stable JSON error code. */
export function apiError(err: unknown) {
  if (err instanceof CommerceError) {
    return NextResponse.json(errorPayload(err), { status: COMMERCE_STATUS[err.code] ?? 400 });
  }
  if (err instanceof AuthError) {
    return NextResponse.json({ ok: false, error: { code: err.code, message: err.message } }, { status: err.code === 'EMAIL_TAKEN' ? 409 : 401 });
  }
  const message = err instanceof Error ? err.message : 'Unexpected error';
  console.error('[api] unexpected error:', err);
  return NextResponse.json({ ok: false, error: { code: 'INTERNAL_ERROR', message } }, { status: 500 });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
