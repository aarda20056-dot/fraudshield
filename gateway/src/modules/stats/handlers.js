// Phase 1 handlers of the stats module: no database, no aggregation. Each
// handler answers 200 with the contract's example body
// (mocks/<operationId>.json). Without query parameters the body is the
// example as it is; a given `weeks` or `limit` is reflected so that a client
// can already exercise its controls. The real aggregations over daily_stats,
// risk_events, complaints and messages replace these bodies later without
// changing the routes.
import getStatsMaliciousDomainsMock from './mocks/getStatsMaliciousDomains.json' with { type: 'json' };
import getStatsSummaryMock from './mocks/getStatsSummary.json' with { type: 'json' };
import getStatsTopReportedNumbersMock from './mocks/getStatsTopReportedNumbers.json' with { type: 'json' };
import getStatsWeeklyByCategoryMock from './mocks/getStatsWeeklyByCategory.json' with { type: 'json' };

/** A capped list answer ({ weeks, limit, items }) with the query reflected. */
function capped(mock, { weeks = mock.weeks, limit = mock.limit }) {
  return { ...mock, weeks, limit, items: mock.items.slice(0, limit) };
}

/** Handlers keyed by operationId. */
export function createHandlers() {
  return {
    getStatsSummary(req, res) {
      const { weeks = getStatsSummaryMock.weeks } = req.validated.query;
      res.status(200).json({ ...getStatsSummaryMock, weeks });
    },

    // The mock holds three weeks of data. Fewer weeks keep the most recent
    // ones; more weeks than that still answer with the three that exist, so
    // `counts` always has the length of `weekStarts`.
    getStatsWeeklyByCategory(req, res) {
      const mock = getStatsWeeklyByCategoryMock;
      const weeks = Math.min(req.validated.query.weeks ?? mock.weeks, mock.weekStarts.length);
      res.status(200).json({
        weeks,
        weekStarts: mock.weekStarts.slice(-weeks),
        series: mock.series.map((series) => ({ ...series, counts: series.counts.slice(-weeks) })),
      });
    },

    getStatsTopReportedNumbers(req, res) {
      res.status(200).json(capped(getStatsTopReportedNumbersMock, req.validated.query));
    },

    getStatsMaliciousDomains(req, res) {
      res.status(200).json(capped(getStatsMaliciousDomainsMock, req.validated.query));
    },
  };
}
