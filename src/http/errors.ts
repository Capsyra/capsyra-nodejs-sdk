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
 * Whether `err` is the API's 402 Payment Required. From the download methods
 * it means the file version is not paid yet: until it is, only Capsyra admins
 * can download it.
 */
export function isPaymentRequired(
  err: unknown,
): err is CapsyraApiError & {readonly status: 402} {
  return err instanceof CapsyraApiError && err.status === 402;
}

/**
 * Whether the API refused the request for its 2FA code: none was sent
 * (`OTP_REQUIRED`), or it was wrong or expired (`OTP_INVALID`). Ask the user
 * for a new code. A lost login is a 401 too, but without a `code`, and so is
 * a refused code from an API that doesn't send these codes yet.
 */
export function isOtpRefused(
  err: unknown,
): err is CapsyraApiError & {readonly code: 'OTP_REQUIRED' | 'OTP_INVALID'} {
  return (
    err instanceof CapsyraApiError &&
    (err.code === 'OTP_REQUIRED' || err.code === 'OTP_INVALID')
  );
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
