// Handlers (controller) of the stats module. With the `stats` service
// (service.js, K4-08) every handler answers with the one document its K4-06
// pipeline returns: summary <- daily_stats (+ model_versions),
// weekly-by-category <- risk_events, top-reported-numbers <- complaints
// (+ reported_numbers), malicious-domains <- messages.links[]
// (+ blacklisted_domains).
//
// Without the service (tests that build the app without MongoDB) the
// handlers answer 200 with the contract's example body
// (mocks/<operationId>.json); a given `weeks` or `limit` is reflected so that
// a client can still exercise its controls.
import getStatsMaliciousDomainsMock from './mocks/getStatsMaliciousDomains.json' with { type: 'json' };
import getStatsSummaryMock from './mocks/getStatsSummary.json' with { type: 'json' };
import getStatsTopReportedNumbersMock from './mocks/getStatsTopReportedNumbers.json' with { type: 'json' };
import getStatsWeeklyByCategoryMock from './mocks/getStatsWeeklyByCategory.json' with { type: 'json' };

/** A capped list answer ({ weeks, limit, items }) with the query reflected. */
function capped(mock, { weeks = mock.weeks, limit = mock.limit }) {
  return { ...mock, weeks, limit, items: mock.items.slice(0, limit) };
}

/** Handlers keyed by operationId. */
export function createHandlers({ stats } = {}) {
  return {
    async getStatsSummary(req, res) {
      if (stats) return res.status(200).json(await stats.summary(req.validated.query));
      const { weeks = getStatsSummaryMock.weeks } = req.validated.query;
      res.status(200).json({ ...getStatsSummaryMock, weeks });
    },

    // The mock holds three weeks of data. Fewer weeks keep the most recent
    // ones; more weeks than that still answer with the three that exist, so
    // `counts` always has the length of `weekStarts`.
    async getStatsWeeklyByCategory(req, res) {
      if (stats) return res.status(200).json(await stats.weeklyByCategory(req.validated.query));
      const mock = getStatsWeeklyByCategoryMock;
      const weeks = Math.min(req.validated.query.weeks ?? mock.weeks, mock.weekStarts.length);
      res.status(200).json({
        weeks,
        weekStarts: mock.weekStarts.slice(-weeks),
        series: mock.series.map((series) => ({ ...series, counts: series.counts.slice(-weeks) })),
      });
    },

    async getStatsTopReportedNumbers(req, res) {
      if (stats) return res.status(200).json(await stats.topReportedNumbers(req.validated.query));
      res.status(200).json(capped(getStatsTopReportedNumbersMock, req.validated.query));
    },

    async getStatsMaliciousDomains(req, res) {
      if (stats) return res.status(200).json(await stats.maliciousDomains(req.validated.query));
      res.status(200).json(capped(getStatsMaliciousDomainsMock, req.validated.query));
    },
  };
}
