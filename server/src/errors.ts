export type ErrorCode =
  | 'invalid_input'
  | 'not_signed_in'
  | 'not_allowed'
  | 'not_found'
  | 'similar_products'
  | 'name_taken'
  | 'place_not_empty'
  | 'cannot_undo'
  | 'last_person'
  | 'assistant_unavailable'
  | 'changed_since'
  | 'not_prepared';

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400,
  not_signed_in: 401,
  not_allowed: 403,
  not_found: 404,
  similar_products: 409,
  name_taken: 409,
  place_not_empty: 409,
  cannot_undo: 409,
  last_person: 409,
  assistant_unavailable: 503,
  changed_since: 409,
  not_prepared: 404,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }

  get status() {
    return STATUS[this.code];
  }
}
