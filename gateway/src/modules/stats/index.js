// stats module: admin dashboard aggregates (summary tiles, weekly category
// distribution, most reported numbers, malicious domains). Every operation
// is x-role: admin and guarded by the single permission stats:read.
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { weeksLimitQuery, weeksQuery } from './schemas.js';

const PERMISSION = 'stats:read';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  router.get(
    '/stats/summary',
    authenticate,
    requirePermission(PERMISSION),
    validate({ query: weeksQuery }),
    handlers.getStatsSummary,
  );
  router.get(
    '/stats/weekly-by-category',
    authenticate,
    requirePermission(PERMISSION),
    validate({ query: weeksQuery }),
    handlers.getStatsWeeklyByCategory,
  );
  router.get(
    '/stats/top-reported-numbers',
    authenticate,
    requirePermission(PERMISSION),
    validate({ query: weeksLimitQuery }),
    handlers.getStatsTopReportedNumbers,
  );
  router.get(
    '/stats/malicious-domains',
    authenticate,
    requirePermission(PERMISSION),
    validate({ query: weeksLimitQuery }),
    handlers.getStatsMaliciousDomains,
  );

  return router;
}
