// stats module in isolation: only this module's router is mounted (the
// registry is bypassed), behind a response validator built from the contract.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import express from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import request from 'supertest';
import { listOperations } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/stats/index.js';
import { bearer, buildApp, CONTRACT_PATH, loadContract, readPermissionTable } from '../helpers.js';

const MODULE = { name: 'stats', createRouter };
const PERMISSION = 'stats:read';

const contract = loadContract();
const operations = listOperations(contract).filter((op) => op.tag === 'stats');

const responseErrors = [];
const app = express();
app.use(
  OpenApiValidator.middleware({
    apiSpec: CONTRACT_PATH,
    validateRequests: false,
    validateSecurity: false,
    ignoreUndocumented: true,
    validateResponses: {
      onError: (err, body, req) => responseErrors.push(`${req.method} ${req.originalUrl}: ${err.message}`),
    },
  }),
);
app.use(buildApp({ modules: [MODULE] }));

const restrictedApp = buildApp({
  modules: [MODULE],
  roles: { ...readPermissionTable(), nopermission: [] },
});

const mockOf = (operationId) =>
  JSON.parse(
    readFileSync(new URL(`../../src/modules/stats/mocks/${operationId}.json`, import.meta.url), 'utf8'),
  );

const exampleOf = (op) => op.operation.responses['200'].content['application/json'].example;

async function get(path, headers = bearer('admin')) {
  responseErrors.length = 0;
  const res = await request(app).get(`/api/v1${path}`).set(headers);
  assert.deepEqual(responseErrors, [], 'response schema violations');
  return res;
}

function assertValidationError(res, paths) {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
}

test('the contract has the four stats operations, all admin only with stats:read', () => {
  assert.deepEqual(operations.map((op) => `${op.method} ${op.path}`).sort(), [
    'get /stats/malicious-domains',
    'get /stats/summary',
    'get /stats/top-reported-numbers',
    'get /stats/weekly-by-category',
  ]);
  for (const op of operations) {
    assert.equal(op.role, 'admin');
    assert.equal(op.permission, PERMISSION);
  }
});

for (const op of operations) {
  describe(`GET ${op.path} (${op.operationId})`, () => {
    test('its mock file equals the success example of the contract', () => {
      assert.deepEqual(mockOf(op.operationId), exampleOf(op));
    });

    test('answers 200 with the example body, valid against the response schema', async () => {
      const res = await get(op.path);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.match(res.headers['content-type'], /^application\/json/);
      assert.deepEqual(res.body, exampleOf(op));
    });

    test('answers 401 UNAUTHORIZED without a token', async () => {
      const res = await get(op.path, {});
      assert.equal(res.status, 401);
      assert.equal(res.body.code, 'UNAUTHORIZED');
    });

    test('answers 403 FORBIDDEN with a user token', async () => {
      const res = await get(op.path, bearer('user'));
      assert.equal(res.status, 403);
      assert.equal(res.body.code, 'FORBIDDEN');
      assert.deepEqual(res.body.details, { permission: PERMISSION });
    });

    test(`requires the permission ${PERMISSION}`, async () => {
      const res = await request(restrictedApp).get(`/api/v1${op.path}`).set(bearer('nopermission'));
      assert.equal(res.status, 403);
      assert.deepEqual(res.body.details, { permission: PERMISSION });
    });

    test('rejects a weeks value outside 1-26', async () => {
      for (const weeks of ['0', '27', '-1', '1.5', 'abc', '']) {
        assertValidationError(await get(`${op.path}?weeks=${weeks}`), ['weeks']);
      }
      assert.equal((await get(`${op.path}?weeks=1`)).status, 200);
      assert.equal((await get(`${op.path}?weeks=26`)).status, 200);
    });

    test('checks the token before the query', async () => {
      assert.equal((await get(`${op.path}?weeks=0`, {})).status, 401);
      assert.equal((await get(`${op.path}?weeks=0`, bearer('user'))).status, 403);
    });
  });
}

test('GET /stats/summary reflects weeks', async () => {
  const res = await get('/stats/summary?weeks=4');
  assert.deepEqual(res.body, { ...mockOf('getStatsSummary'), weeks: 4 });
});

test('GET /stats/weekly-by-category keeps counts as long as weekStarts', async () => {
  const mock = mockOf('getStatsWeeklyByCategory');

  const two = (await get('/stats/weekly-by-category?weeks=2')).body;
  assert.equal(two.weeks, 2);
  assert.deepEqual(two.weekStarts, mock.weekStarts.slice(-2));
  assert.deepEqual(two.series.map((s) => s.slug), mock.series.map((s) => s.slug));
  for (const series of two.series) assert.equal(series.counts.length, two.weekStarts.length);
  assert.deepEqual(two.series[0].counts, mock.series[0].counts.slice(-2));

  // The mock holds three weeks only; asking for more answers with those three.
  assert.deepEqual((await get('/stats/weekly-by-category?weeks=26')).body, mock);
});

for (const [path, operationId] of [
  ['/stats/top-reported-numbers', 'getStatsTopReportedNumbers'],
  ['/stats/malicious-domains', 'getStatsMaliciousDomains'],
]) {
  test(`GET ${path} reflects weeks and limit and caps items at limit`, async () => {
    const mock = mockOf(operationId);

    const one = (await get(`${path}?weeks=4&limit=1`)).body;
    assert.deepEqual(one, { weeks: 4, limit: 1, items: mock.items.slice(0, 1) });

    const many = (await get(`${path}?limit=50`)).body;
    assert.deepEqual(many, { ...mock, limit: 50 });
    assert.deepEqual(Object.keys(many).sort(), ['items', 'limit', 'weeks']);
  });

  test(`GET ${path} rejects a limit value outside 1-50`, async () => {
    for (const limit of ['0', '51', '-5', '2.5', 'ten']) {
      assertValidationError(await get(`${path}?limit=${limit}`), ['limit']);
    }
    assertValidationError(await get(`${path}?weeks=0&limit=0`), ['limit', 'weeks']);
  });
}

test('limit is not a parameter of the summary and weekly operations and is ignored there', async () => {
  assert.equal((await get('/stats/summary?limit=0')).status, 200);
  assert.equal((await get('/stats/weekly-by-category?limit=999')).status, 200);
});
