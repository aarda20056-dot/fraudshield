// messages module, phase 1: request validation and mock responses, with the
// module mounted on its own (no registry involved). Status codes, schemas,
// 401/403 and permissions of every operation are also covered by
// contract.test.js once the module is registered.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import request from 'supertest';
import { createRouter } from '../../src/modules/messages/index.js';
import { bearer, buildApp, loadContract, readPermissionTable, UUID_PATTERN } from '../helpers.js';

const MODULE = { name: 'messages', createRouter };
const app = buildApp({ modules: [MODULE] });
const restrictedApp = buildApp({
  modules: [MODULE],
  roles: { ...readPermissionTable(), nopermission: [] },
});

const ID = '6650a0000000000000000051';
const ANALYZE = {
  text: 'Sayın müşterimiz, hesabınız askıya alınmıştır. http://guvenli-giris.example/dogrula',
  sender: '+905550000123',
  channel: 'sms',
};
const FEEDBACK = { isCorrect: false, suggestedLabel: 'normal', note: 'Bildiğim mağaza.' };

const contract = loadContract();
const mock = (operationId) =>
  JSON.parse(
    readFileSync(new URL(`../../src/modules/messages/mocks/${operationId}.json`, import.meta.url), 'utf8'),
  );
const json = (path, method, status) =>
  contract.paths[path][method].responses[status].content['application/json'];

const OPERATIONS = [
  { method: 'post', path: '/messages/analyze', url: '/messages/analyze', permission: 'messages:analyze', body: ANALYZE },
  { method: 'get', path: '/messages', url: '/messages', permission: 'messages:list' },
  { method: 'get', path: '/messages/{id}', url: `/messages/${ID}`, permission: 'messages:read' },
  {
    method: 'post',
    path: '/messages/{id}/feedback',
    url: `/messages/${ID}/feedback`,
    permission: 'messages:feedback',
    body: FEEDBACK,
  },
];

function call(target, { method, url, body }, headers = {}) {
  const req = request(target)[method](`/api/v1${url}`).set(headers);
  return body ? req.send(body) : req;
}

function assertValidationError(res, paths) {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
  assert.match(res.body.requestId, UUID_PATTERN);
}

test('the module covers exactly the operations tagged "messages" in the contract', () => {
  const tagged = [];
  for (const [path, item] of Object.entries(contract.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (operation?.tags?.includes('messages')) {
        tagged.push(`${method} ${path} ${operation['x-role']} ${operation['x-permission']}`);
      }
    }
  }
  assert.deepEqual(
    tagged.sort(),
    OPERATIONS.map((op) => `${op.method} ${op.path} user ${op.permission}`).sort(),
  );
});

test('every operation answers with its success status for a user and for an admin', async () => {
  for (const op of OPERATIONS) {
    for (const role of ['user', 'admin']) {
      const res = await call(app, op, bearer(role));
      const expected = op.path.endsWith('/feedback') ? 201 : 200;
      assert.equal(res.status, expected, `${op.method} ${op.path}: ${JSON.stringify(res.body)}`);
      assert.match(res.headers['x-request-id'], UUID_PATTERN);
    }
  }
});

test('every operation answers 401 without a token, before the body is validated', async () => {
  for (const op of OPERATIONS) {
    const res = await call(app, { ...op, body: op.body && { unknown: true } });
    assert.equal(res.status, 401, `${op.method} ${op.path}`);
    assert.equal(res.body.code, 'UNAUTHORIZED');
  }
});

test('every operation requires exactly its x-permission', async () => {
  for (const op of OPERATIONS) {
    const res = await call(restrictedApp, op, bearer('nopermission'));
    assert.equal(res.status, 403, `${op.method} ${op.path}`);
    assert.equal(res.body.code, 'FORBIDDEN');
    assert.deepEqual(res.body.details, { permission: op.permission });
  }
});

test('the mock files equal the success examples of the contract', () => {
  assert.deepEqual(
    mock('analyzeMessage'),
    json('/messages/analyze', 'post', '200').examples.fraudHigh.value,
  );
  assert.deepEqual(mock('listMessages'), json('/messages', 'get', '200').example);
  assert.deepEqual(mock('getMessage'), json('/messages/{id}', 'get', '200').example);
  assert.deepEqual(
    mock('submitMessageFeedback'),
    json('/messages/{id}/feedback', 'post', '201').example,
  );
});

test('POST /messages/analyze returns the fraud / high example by default', async () => {
  const post = (body) => request(app).post('/api/v1/messages/analyze').set(bearer('user')).send(body);

  for (const body of [ANALYZE, { text: 'Akşam 7 gibi geliyoruz.', channel: 'whatsapp' }]) {
    const res = await post(body);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, mock('analyzeMessage'));
    assert.equal(res.body.label, 'fraud');
    assert.equal(res.body.riskLevel, 'high');
  }
});

test('POST /messages/analyze validates the body', async () => {
  const post = (body) => request(app).post('/api/v1/messages/analyze').set(bearer('user')).send(body);

  assert.equal((await post({ ...ANALYZE, sender: null })).status, 200);
  assert.equal((await post({ ...ANALYZE, channel: 'email', sender: 'destek@example.com' })).status, 200);
  assert.equal((await post({ ...ANALYZE, text: 'x'.repeat(2000) })).status, 200);

  assertValidationError(await post({}), ['channel', 'text']);
  assertValidationError(await post({ ...ANALYZE, text: '' }), ['text']);
  assertValidationError(await post({ ...ANALYZE, text: 'x'.repeat(2001) }), ['text']);
  assertValidationError(await post({ ...ANALYZE, text: 42 }), ['text']);
  assertValidationError(await post({ ...ANALYZE, channel: 'telegram' }), ['channel']);
  assert.equal((await post({ ...ANALYZE, sender: 'x'.repeat(254) })).status, 200);
  assertValidationError(await post({ ...ANALYZE, sender: 'x'.repeat(255) }), ['sender']);
  assertValidationError(await post({ ...ANALYZE, userId: ID }), ['userId']);
});

test('GET /messages paginates the mock items', async () => {
  const get = (query) => request(app).get(`/api/v1/messages${query}`).set(bearer('user'));

  const first = await get('');
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, mock('listMessages'));

  const second = await get('?page=2&limit=1');
  assert.deepEqual(second.body, { items: [mock('listMessages').items[1]], page: 2, limit: 1, total: 2 });

  const beyond = await get('?page=5&limit=10');
  assert.deepEqual(beyond.body, { items: [], page: 5, limit: 10, total: 2 });
});

test('GET /messages validates page, limit and the filters', async () => {
  const get = (query) => request(app).get(`/api/v1/messages${query}`).set(bearer('user'));

  const filtered = await get(
    `?label=fraud&riskLevel=high&from=2026-12-01&to=2026-12-09&q=${encodeURIComponent('şifre')}`,
  );
  assert.equal(filtered.status, 200);
  assert.deepEqual(Object.keys(filtered.body).sort(), ['items', 'limit', 'page', 'total']);
  assert.equal((await get('?from=2026-12-09&to=2026-12-09')).status, 200);

  assertValidationError(await get('?page=0'), ['page']);
  assertValidationError(await get('?limit=101'), ['limit']);
  assertValidationError(await get('?label=spam'), ['label']);
  assertValidationError(await get('?riskLevel=critical'), ['riskLevel']);
  assertValidationError(await get('?from=01.12.2026'), ['from']);
  assertValidationError(await get('?to=2026-02-30'), ['to']);
  assertValidationError(await get('?from=2026-12-09&to=2026-12-01'), ['to']);
  assertValidationError(await get('?q='), ['q']);
  assertValidationError(await get(`?q=${'x'.repeat(101)}`), ['q']);
});

test('GET /messages/{id} returns the detail mock and validates the id', async () => {
  const get = (id) => request(app).get(`/api/v1/messages/${id}`).set(bearer('user'));

  const res = await get(ID);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, mock('getMessage'));
  for (const field of ['text', 'sender', 'channel']) assert.ok(field in res.body);

  assertValidationError(await get('not-an-id'), ['id']);
  assertValidationError(await get(ID.toUpperCase().replace(/0/g, 'A')), ['id']);
  assertValidationError(await get(`${ID}0`), ['id']);
});

test('POST /messages/{id}/feedback validates the id and the body', async () => {
  const post = (body, id = ID) =>
    request(app).post(`/api/v1/messages/${id}/feedback`).set(bearer('user')).send(body);

  const ok = await post(FEEDBACK);
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body, mock('submitMessageFeedback'));
  assert.equal(ok.body.status, 'pending');

  assert.equal((await post({ isCorrect: true })).status, 201);
  assert.equal((await post({ isCorrect: true, suggestedLabel: null, note: null })).status, 201);
  assert.equal((await post({ isCorrect: false, suggestedLabel: 'fraud' })).status, 201);

  assertValidationError(await post({}), ['isCorrect']);
  assertValidationError(await post({ isCorrect: 'yes' }), ['isCorrect']);
  assertValidationError(await post({ isCorrect: false }), ['suggestedLabel']);
  assertValidationError(await post({ isCorrect: false, suggestedLabel: null }), ['suggestedLabel']);
  assertValidationError(await post({ isCorrect: false, suggestedLabel: 'spam' }), ['suggestedLabel']);
  assertValidationError(await post({ ...FEEDBACK, note: 'x'.repeat(501) }), ['note']);
  assertValidationError(await post({ ...FEEDBACK, status: 'approved' }), ['status']);
  assertValidationError(await post(FEEDBACK, 'not-an-id'), ['id']);
});
