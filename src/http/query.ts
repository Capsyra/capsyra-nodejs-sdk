import {ListQuery} from '../types/common';

/**
 * Builds the query string for the backend's generic filter engine. Reserved
 * keys (`orderby`, `page`, `count`, `fulltext`) are never treated as filter
 * fields; everything else is passed through as-is (unmapped keys are silently
 * ignored server-side, not rejected).
 */
export function buildListQuery(
  query?: ListQuery,
  extra?: {count?: boolean},
): URLSearchParams {
  const params = new URLSearchParams();
  if (query?.filter) {
    for (const [key, value] of Object.entries(query.filter)) {
      if (value === undefined) continue;
      params.set(key, String(value));
    }
  }
  if (query?.orderBy) {
    const orderBy = Array.isArray(query.orderBy)
      ? query.orderBy.join(',')
      : query.orderBy;
    params.set('orderby', orderBy);
  }
  if (query?.page) {
    params.set('page', `${query.page.limit},${query.page.offset}`);
  }
  if (query?.fulltext) {
    params.set('fulltext', query.fulltext);
  }
  if (extra?.count) {
    params.set('count', '1');
  }
  return params;
}
