// Service of the stats module: runs Kişi 4's pipeline builders (K4-06,
// @fraudshield/db-models/pipelines) on MongoDB. The same builder feeds the
// mongosh evidence scripts (db/aggregations/stats.mongosh.js), so an API
// answer and the mongosh output come from one definition.
//
// Every pipeline starts with $match on its time window, ends in $facet and a
// final $project, and so returns exactly one document even when the window
// is empty. That document is the response body of the contract as it is.
import pipelines from '@fraudshield/db-models/pipelines';
import { serviceUnavailable } from '../../lib/errors.js';

const { STATS } = pipelines;

/**
 * @param {import('mongodb').Db | undefined} db  without a database every call answers 503
 * @param {{ now?: () => Date }} [options]        clock of the week window (tests pin it)
 */
export function createStatsService(db, { now = () => new Date() } = {}) {
  async function run(name, { weeks, limit } = {}) {
    if (!db) throw serviceUnavailable();
    const { collection, build } = STATS[name];
    const [body] = await db.collection(collection).aggregate(build({ weeks, limit, now: now() })).toArray();
    return body;
  }

  return {
    summary: ({ weeks }) => run('summary', { weeks }),
    weeklyByCategory: ({ weeks }) => run('weekly-by-category', { weeks }),
    topReportedNumbers: ({ weeks, limit }) => run('top-reported-numbers', { weeks, limit }),
    maliciousDomains: ({ weeks, limit }) => run('malicious-domains', { weeks, limit }),
  };
}
