// Query schemas of the stats module, mirroring components.parameters.Weeks
// and components.parameters.Limit in the contract. The stats endpoints are
// not paginated: `limit` here is "at most this many items" (1-50), not the
// page size of the list envelope, so the shared pagination schema is not used.
import { z } from 'zod';
import { integerQuerySchema } from '../../lib/schemas.js';

export const MAX_WEEKS = 26;
export const MAX_LIMIT = 50;

const integerBetween = (min, max) => integerQuerySchema(min, max).optional();

/** GET /stats/summary and GET /stats/weekly-by-category. */
export const weeksQuery = z.object({
  weeks: integerBetween(1, MAX_WEEKS),
});

/** GET /stats/top-reported-numbers and GET /stats/malicious-domains. */
export const weeksLimitQuery = weeksQuery.extend({
  limit: integerBetween(1, MAX_LIMIT),
});
