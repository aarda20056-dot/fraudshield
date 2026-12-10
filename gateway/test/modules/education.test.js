// education module in isolation: only its own router is mounted, so this
// file does not depend on the registry or on any other module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import request from 'supertest';
import { createRouter } from '../../src/modules/education/index.js';
import { bearer, buildApp, loadContract, UUID_PATTERN } from '../helpers.js';

const modules = [{ name: 'education', createRouter }];
const app = buildApp({ modules });
const LIST = '/api/v1/education-contents';
const SLUG = 'sifre-isteyen-mesajlar';
const ONE = `${LIST}/${SLUG}`;

const contract = loadContract();
const readMock = (operationId) =>
  JSON.parse(
    readFileSync(
      new URL(`../../src/modules/education/mocks/${operationId}.json`, import.meta.url),
      'utf8',
    ),
  );

const operations = Object.entries(contract.paths).flatMap(([path, item]) =>
  Object.entries(item)
    .filter(([, operation]) => operation?.tags?.includes('education'))
    .map(([method, operation]) => ({ path, method, operation })),
);

test('the contract has exactly the two education operations this module serves', () => {
  assert.deepEqual(
    operations.map((op) => `${op.method} ${op.path} ${op.operation.operationId}`).sort(),
    [
      'get /education-contents listEducationContents',
      'get /education-contents/{slug} getEducationContent',
    ],
  );
  for (const { operation } of operations) {
    assert.equal(operation['x-role'], 'user');
    assert.equal(operation['x-permission'], 'education:read');
  }
});

test('every mock file equals the success example of the contract', () => {
  for (const { operation } of operations) {
    const example = operation.responses['200'].content['application/json'].example;
    assert.deepEqual(readMock(operation.operationId), example, operation.operationId);
  }
});

test('GET /education-contents returns the contract example: the list envelope with summaries only', async () => {
  const res = await request(app).get(LIST).set(bearer('user'));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  // The whole envelope is the example, including a total (8) that is larger
  // than the single item the example carries.
  assert.deepEqual(res.body, readMock('listEducationContents'));
  assert.deepEqual(Object.keys(res.body).sort(), ['items', 'limit', 'page', 'total']);
  assert.equal(res.body.page, 1);
  assert.equal(res.body.limit, 20);
  assert.equal(res.body.total, 8);
  for (const item of res.body.items) {
    for (const field of ['slug', 'title', 'summary', 'categorySlug']) {
      assert.equal(typeof item[field], 'string', field);
    }
    assert.ok(!('body' in item), 'the list never carries the article body');
  }
});

test('GET /education-contents reflects page and limit from the query', async () => {
  const res = await request(app).get(`${LIST}?page=2&limit=1`).set(bearer('user'));
  assert.equal(res.status, 200);
  assert.equal(res.body.page, 2);
  assert.equal(res.body.limit, 1);
  assert.deepEqual(res.body.items, []);
  assert.equal(res.body.total, readMock('listEducationContents').total);
});

test('GET /education-contents rejects an invalid page or limit', async () => {
  for (const query of ['?page=0', '?limit=101', '?limit=abc']) {
    const res = await request(app).get(`${LIST}${query}`).set(bearer('user'));
    assert.equal(res.status, 400, query);
    assert.equal(res.body.code, 'VALIDATION_ERROR');
  }
});

test('GET /education-contents filters by category', async () => {
  const match = await request(app).get(`${LIST}?category=credential-request`).set(bearer('user'));
  assert.equal(match.status, 200);
  // A filtered answer counts the matching mock items, not the example's total.
  assert.equal(match.body.total, 1);
  assert.equal(match.body.items.length, 1);
  assert.equal(match.body.items[0].categorySlug, 'credential-request');

  const none = await request(app).get(`${LIST}?category=no-such-category`).set(bearer('user'));
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, { items: [], page: 1, limit: 20, total: 0 });
});

test('GET /education-contents/{slug} returns the article with its Markdown body', async () => {
  const res = await request(app).get(ONE).set(bearer('user'));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, readMock('getEducationContent'));
  assert.equal(res.body.slug, SLUG);
  assert.equal(typeof res.body.body, 'string');
});

test('GET /education-contents/{slug} answers 404 NOT_FOUND for an unknown slug', async () => {
  const res = await request(app).get(`${LIST}/no-such-article`).set(bearer('user'));
  assert.equal(res.status, 404);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, 'NOT_FOUND');
  assert.match(res.body.requestId, UUID_PATTERN);
  assert.equal(res.headers['x-request-id'], res.body.requestId);
});

test('both operations are open to the user and the admin role', async () => {
  for (const path of [LIST, ONE]) {
    for (const role of ['user', 'admin']) {
      const res = await request(app).get(path).set(bearer(role));
      assert.equal(res.status, 200, `${role} ${path}`);
    }
  }
});

test('both operations answer 401 without a token', async () => {
  for (const path of [LIST, ONE]) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, path);
    assert.equal(typeof res.body.code, 'string');
    assert.match(res.body.requestId, UUID_PATTERN);
  }
});

test('both operations demand the education:read permission', async () => {
  const without = buildApp({ modules, roles: { user: ['auth:read-profile'] } });
  const only = buildApp({ modules, roles: { user: ['education:read'] } });
  for (const path of [LIST, ONE]) {
    const denied = await request(without).get(path).set(bearer('user'));
    assert.equal(denied.status, 403, path);
    assert.equal((await request(only).get(path).set(bearer('user'))).status, 200, path);
  }
});
