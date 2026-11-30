/**
 * `id` as a request path segment. Throws a `TypeError` unless it is a positive
 * integer: from plain JavaScript, a string such as "7/topup" or "../user" would
 * otherwise send the request to a different route.
 */
export function pathId(id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError(
      `An id must be a positive integer, got ${String(id)} (${typeof id}).`,
    );
  }
  return String(id);
}
