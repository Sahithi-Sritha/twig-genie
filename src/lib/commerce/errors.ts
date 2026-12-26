export type ErrorCode =
  | 'RESTAURANT_NOT_FOUND'
  | 'DISH_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'CART_EMPTY'
  | 'CART_RESTAURANT_CONFLICT'
  | 'RESTAURANT_CLOSED'
  | 'ALLERGEN_VIOLATION'
  | 'DIET_VIOLATION'
  | 'VALIDATION_FAILED'
  | 'INVALID_QTY'
  | 'BUDGET_EXCEEDED'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_USED'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_SUPERSEDED'
  | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
  | 'CART_CHANGED'
  | 'CANNOT_CANCEL'
  | 'BAD_REQUEST';

export class CommerceError extends Error {
  code: ErrorCode;
  details: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function errorPayload(err: CommerceError) {
  return {
    ok: false as const,
    error: { code: err.code, message: err.message, ...err.details },
  };
}
