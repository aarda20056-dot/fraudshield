// stats module on MongoDB (K4-08): the four endpoints run Kişi 4's K4-06
// pipeline builders through service.js. Every answer must equal the document
// the same builder returns when it is run directly on the database (what the
// mongosh script db/aggregations/stats.mongosh.js prints) and must match the
// contract's response schema. Without TEST_MONGO_URI the Mongo tests are
// skipped; the 503 test needs no database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import express from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import pipelines from '@fraudshield/db-models/pipelines';
import { MongoClient } from 'mongodb';
import request from 'supertest';
import { createRouter } from '../../src/modules/stats/index.js';
import { createStatsService } from '../../src/modules/stats/service.js';
import { bearer, buildApp, CONTRACT_PATH } from '../helpers.js';
import { TEST_MONGO_URI } from '../mongo.js';

const { STATS } = pipelines;
const MODULE = { name: 'stats', createRouter };

// Sunday 13 December 2026, 18:00 in Istanbul: the current week starts on
// Monday 7 December.
const NOW = new Date('2026-12-13T18:00:00+03:00');

const ENDPOINTS = [
  { name: 'summary', path: '/stats/summary', limit: false },
  { name: 'weekly-by-category', path: '/stats/weekly-by-category', limit: false },
  { name: 'top-reported-numbers', path: '/stats/top-reported-numbers', limit: true },
  { name: 'malicious-domains', path: '/stats/malicious-domains', limit: true },
];

/** The gateway with the stats module only, behind the contract's response validator. */
function validatedApp(stats) {
  const errors = [];
  const app = express();
  app.use(
    OpenApiValidator.middleware({
      apiSpec: CONTRACT_PATH,
      validateRequests: false,
      validateSecurity: false,
      ignoreUndocumented: true,
      validateResponses: {
        onError: (err, body, req) => errors.push(`${req.method} ${req.originalUrl}: ${err.message}`),
      },
    }),
  );
  app.use(buildApp({ modules: [MODULE], stats }));
  return { app, errors };
}

test('without a database every stats endpoint answers 503 SERVICE_UNAVAILABLE', async () => {
  const { app } = validatedApp(createStatsService(undefined));
  for (const { path } of ENDPOINTS) {
    const res = await request(app).get(`/api/v1${path}`).set(bearer('admin'));
    assert.equal(res.status, 503, path);
    assert.equal(res.body.code, 'SERVICE_UNAVAILABLE');
  }
});

const at = (iso) => new Date(iso);

async function seed(db) {
  await db.createCollection('risk_events', {
    timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'hours' },
  });
  await db.collection('daily_stats').insertMany([
    { _id: '2026-12-07', totals: { count: 10, label: { normal: 6, advertisement: 2, fraud: 2 }, riskLevel: { low: 7, medium: 1, high: 2 } } },
    { _id: '2026-12-09', totals: { count: 5, label: { normal: 4, fraud: 1 }, riskLevel: { low: 4, high: 1 } } },
    { _id: '2026-11-01', totals: { count: 99, label: { fraud: 99 }, riskLevel: { high: 99 } } },
  ]);
  await db.collection('model_versions').insertMany([
    { version: 'v1.0', isActive: false },
    { version: 'v1.1', isActive: true },
  ]);
  await db.collection('scam_categories').insertMany([
    { slug: 'credential-request', name: 'Şifre / kimlik isteme', ancestors: ['phishing', 'bank-phishing'] },
    { slug: 'other', name: 'Diğer', ancestors: [] },
  ]);
  const event = (iso, category, label = 'fraud') => ({
    ts: at(iso),
    meta: { label, riskLevel: 'high', channel: 'sms', category },
    riskScore: 90,
  });
  await db.collection('risk_events').insertMany([
    event('2026-12-01T10:00:00Z', 'credential-request'),
    event('2026-12-08T10:00:00Z', 'other'),
    event('2026-12-08T10:00:00Z', 'other', 'normal'),
  ]);
  await db.collection('complaints').insertMany([
    { reportedNumber: '+905550001023', createdAt: at('2026-12-01T09:00:00Z') },
    { reportedNumber: '+905550001023', createdAt: at('2026-12-08T09:00:00Z') },
    { reportedNumber: '+905559998877', createdAt: at('2026-12-08T11:00:00Z') },
  ]);
  await db.collection('reported_numbers').insertOne({
    number: '+905550001023',
    reportCount: 31,
    firstReportedAt: at('2026-10-02T08:14:00Z'),
  });
  await db.collection('messages').insertMany([
    { createdAt: at('2026-12-08T09:00:00Z'), links: [{ url: 'http://Guvenli-Giris.example/dogrula', verdict: 'malicious' }] },
    { createdAt: at('2026-12-08T09:05:00Z'), links: [{ url: 'https://guvenli-giris.example:8443/x', verdict: 'malicious' }] },
    { createdAt: at('2026-12-08T09:10:00Z'), links: [{ url: 'https://kargo-takip.test/ode', verdict: 'malicious' }] },
  ]);
  await db.collection('blacklisted_domains').insertOne({
    domain: 'guvenli-giris.example',
    source: 'seed',
    isActive: true,
  });
}

describe('stats endpoints on MongoDB', { skip: !TEST_MONGO_URI && 'TEST_MONGO_URI is not set' }, () => {
  let client;
  let db;
  let app;
  let errors;

  before(async () => {
    client = new MongoClient(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(`fraudshield_stats_test_${randomBytes(4).toString('hex')}`);
    await seed(db);
    ({ app, errors } = validatedApp(createStatsService(db, { now: () => NOW })));
  });

  after(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  async function get(path, headers = bearer('admin')) {
    errors.length = 0;
    const res = await request(app).get(`/api/v1${path}`).set(headers);
    assert.deepEqual(errors, [], 'response schema violations');
    return res;
  }

  /** The pipeline run directly, as JSON (dates become ISO strings like in the HTTP body). */
  async function direct(name, params) {
    const { collection, build } = STATS[name];
    const out = await db.collection(collection).aggregate(build({ ...params, now: NOW })).toArray();
    assert.equal(out.length, 1);
    return JSON.parse(JSON.stringify(out[0]));
  }

  for (const { name, path, limit } of ENDPOINTS) {
    test(`GET ${path} equals its pipeline run directly, for several weeks${limit ? ' and limits' : ''}`, async () => {
      const cases = limit
        ? [{ weeks: 1, limit: 1 }, { weeks: 2, limit: 10 }, { weeks: 8, limit: 50 }, { weeks: 26, limit: 3 }]
        : [{ weeks: 1 }, { weeks: 2 }, { weeks: 8 }, { weeks: 26 }];
      for (const params of cases) {
        const res = await get(`${path}?${new URLSearchParams(params)}`);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.deepEqual(res.body, await direct(name, params), JSON.stringify(params));
      }
    });

    test(`GET ${path} without parameters is the same as weeks=8${limit ? '&limit=10' : ''}`, async () => {
      const plain = await get(path);
      const explicit = await get(`${path}?weeks=8${limit ? '&limit=10' : ''}`);
      assert.equal(plain.status, 200);
      assert.deepEqual(plain.body, explicit.body);
      assert.equal(plain.body.weeks, 8);
      if (limit) assert.equal(plain.body.limit, 10);
    });

    test(`GET ${path} still checks token, role and query before the database`, async () => {
      assert.equal((await get(path, {})).status, 401);
      assert.equal((await get(path, bearer('user'))).status, 403);
      assert.equal((await get(`${path}?weeks=27`)).status, 400);
    });
  }

  test('summary: totals of daily_stats in the window and the active model version', async () => {
    const { body } = await get('/stats/summary?weeks=2');
    assert.deepEqual(body, {
      weeks: 2,
      total: 15,
      byLabel: { normal: 10, advertisement: 2, fraud: 3 },
      byRiskLevel: { low: 11, medium: 1, high: 3 },
      fraudRate: 0.2,
      activeModelVersion: 'v1.1',
    });
  });

  test('weekly-by-category: Istanbul weeks, only fraud events, zero filled', async () => {
    const { body } = await get('/stats/weekly-by-category?weeks=2');
    assert.deepEqual(body, {
      weeks: 2,
      weekStarts: ['2026-11-30', '2026-12-07'],
      series: [
        { slug: 'credential-request', name: 'Şifre / kimlik isteme', parentSlug: 'bank-phishing', counts: [1, 0] },
        { slug: 'other', name: 'Diğer', parentSlug: null, counts: [0, 1] },
      ],
    });
  });

  test('top-reported-numbers: masked numbers, never the full number', async () => {
    const { body } = await get('/stats/top-reported-numbers?weeks=2&limit=1');
    assert.deepEqual(body, {
      weeks: 2,
      limit: 1,
      items: [
        {
          maskedNumber: '+90 5** *** ** 23',
          total: 2,
          weeks: [
            { weekStart: '2026-11-30', count: 1 },
            { weekStart: '2026-12-07', count: 1 },
          ],
          reportCount: 31,
          firstReportedAt: '2026-10-02T08:14:00.000Z',
        },
      ],
    });
    assert.doesNotMatch(JSON.stringify(await get('/stats/top-reported-numbers?weeks=26&limit=50')), /5550001023|5559998877/);
  });

  test('malicious-domains: host names folded to lower case, blacklist source', async () => {
    const { body } = await get('/stats/malicious-domains?weeks=1');
    assert.deepEqual(body, {
      weeks: 1,
      limit: 10,
      items: [
        { domain: 'guvenli-giris.example', count: 2, isBlacklisted: true, blacklistSource: 'seed' },
        { domain: 'kargo-takip.test', count: 1, isBlacklisted: false, blacklistSource: null },
      ],
    });
  });
});
