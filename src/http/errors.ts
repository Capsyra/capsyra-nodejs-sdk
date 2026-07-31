/**
 * Thrown for any non-2xx response from the Capsyra API (except the 404 "not
 * found" responses that get-by-id resource methods translate to `null`).
 */
export class CapsyraApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly object?: unknown;
  readonly details?: unknown;
  readonly body?: unknown;

  constructor(
    status: number,
    message: string,
    options?: {
      code?: string;
      object?: unknown;
      details?: unknown;
      body?: unknown;
    },
  ) {
    super(message);
    this.name = 'CapsyraApiError';
    this.status = status;
    this.code = options?.code;
    this.object = options?.object;
    this.details = options?.details;
    this.body = options?.body;
  }
}

/**
 * Thrown for failures at the `/token` or `/auth` endpoints. Kept distinct from
 * `CapsyraApiError` because the token endpoint's error responses don't reliably
 * carry a meaningful 4xx status (backend quirk — see README "Known backend
 * quirks") so callers shouldn't pattern-match on `status` alone here.
 */
export class CapsyraAuthError extends Error {
  readonly status?: number;
  readonly body?: unknown;

  constructor(message: string, options?: {status?: number; body?: unknown}) {
    super(message);
    this.name = 'CapsyraAuthError';
    this.status = options?.status;
    this.body = options?.body;
  }
}
