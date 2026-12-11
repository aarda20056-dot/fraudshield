// Shared pagination helpers for list endpoints (docs/api-conventions.md, section 7).
import { z } from 'zod';
import { integerQuerySchema } from './schemas.js';
import { parseOrThrow } from './validation.js';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

/**
 * Query schema of the contract's `page` and `limit` parameters. A module that
 * also takes filters extends it: `paginationQuerySchema.extend({ label: ... })`.
 */
export const paginationQuerySchema = z.object({
  page: integerQuerySchema(1, Number.MAX_SAFE_INTEGER, '1 veya daha büyük bir tam sayı olmalı').default(DEFAULT_PAGE),
  limit: integerQuerySchema(1, MAX_LIMIT).default(DEFAULT_LIMIT),
});

/**
 * Reads `page` and `limit` from a query object. Missing values fall back to
 * the contract defaults; anything else that is not an integer in range is a
 * 400 VALIDATION_ERROR. Other query keys are ignored.
 */
export function parsePagination(query = {}) {
  const { page, limit } = query ?? {};
  return parseOrThrow(paginationQuerySchema, { page, limit });
}

/**
 * Cuts one page out of an in-memory list and wraps it in the list envelope.
 * A page past the end yields an empty `items` array, not an error.
 *
 * `total` defaults to the length of the list. Pass it when `items` holds
 * only the first records of a longer result, as a contract example does
 * (`{ items: [one], total: 8 }`): the envelope then reports that total.
 */
export function paginate(items, { page = DEFAULT_PAGE, limit = DEFAULT_LIMIT, total = items.length } = {}) {
  if (!Number.isInteger(total) || total < items.length) {
    throw new RangeError('paginate: total must be an integer that is not less than items.length');
  }
  const start = (page - 1) * limit;
  return { items: items.slice(start, start + limit), page, limit, total };
}
