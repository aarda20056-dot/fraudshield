// admin module in isolation: only its own router is mounted, so this file
// does not depend on the registry or on any other module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import request from 'supertest';
import { createRouter } from '../../src/modules/admin/index.js';
import { bearer, buildApp, loadContract, UUID_PATTERN } from '../helpers.js';

const modules = [{ name: 'admin', createRouter }];
const app = buildApp({ modules });
const FEEDBACK = '/api/v1/admin/feedback';
const FEEDBACK_ID = '6650a0000000000000000161';
const ONE = `${FEEDBACK}/${FEEDBACK_ID}`;
const SETTINGS = '/api/v1/admin/settings';
const MEDIUM = 'risk.mediumThreshold';
const HIGH = 'risk.highThreshold';

// method, path, permission and a valid body of each of the four operations.
const CALLS = [
  { method: 'get', path: FEEDBACK, permission: 'admin:read-feedback' },
  { method: 'patch', path: ONE, permission: 'admin:review-feedback', body: { status: 'approved' } },
  { method: 'get', path: SETTINGS, permission: 'admin:read-settings' },
  { method: 'put', path: SETTINGS, permission: 'admin:update-settings', body: { [MEDIUM]: 45, [HIGH]: 75 } },
];

function call(target, { method, path, body }, headers = {}) {
  const req = request(target)[method](path).set(headers);
  return body ? req.send(body) : req;
}

const contract = loadContract();
const readMock = (operationId) =>
  JSON.parse(
    readFileSync(new URL(`../../src/modules/admin/mocks/${operationId}.json`, import.meta.url), 'utf8'),
  );

const operations = Object.entries(contract.paths).flatMap(([path, item]) =>
  Object.entries(item)
    .filter(([, operation]) => operation?.tags?.includes('admin'))
    .map(([method, operation]) => ({ path, method, operation })),
);

function assertValidationError(res, paths) {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
}

test('the contract has exactly the four admin operations this module serves', () => {
  assert.deepEqual(
    operations
      .map((op) => `${op.method} ${op.path} ${op.operation.operationId} ${op.operation['x-permission']}`)
      .sort(),
    [
      'get /admin/feedback listAdminFeedback admin:read-feedback',
      'get /admin/settings getAdminSettings admin:read-settings',
      'patch /admin/feedback/{id} reviewAdminFeedback admin:review-feedback',
      'put /admin/settings updateAdminSettings admin:update-settings',
    ],
  );
  for (const { operation } of operations) assert.equal(operation['x-role'], 'admin');
});

test('every mock file equals the success example of the contract', () => {
  for (const { operation } of operations) {
    const example = operation.responses['200'].content['application/json'].example;
    assert.deepEqual(readMock(operation.operationId), example, operation.operationId);
  }
});

test('GET /admin/feedback returns the list envelope', async () => {
  const res = await request(app).get(FEEDBACK).set(bearer('admin'));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, readMock('listAdminFeedback'));
  assert.deepEqual(Object.keys(res.body).sort(), ['items', 'limit', 'page', 'total']);
});

test('GET /admin/feedback reflects page and limit from the query', async () => {
  const res = await request(app).get(`${FEEDBACK}?page=2&limit=1`).set(bearer('admin'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { items: [], page: 2, limit: 1, total: 1 });
});

test('GET /admin/feedback filters by status', async () => {
  const pending = await request(app).get(`${FEEDBACK}?status=pending`).set(bearer('admin'));
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 1);
  assert.equal(pending.body.items[0].status, 'pending');

  const approved = await request(app).get(`${FEEDBACK}?status=approved&limit=5`).set(bearer('admin'));
  assert.equal(approved.status, 200);
  assert.deepEqual(approved.body, { items: [], page: 1, limit: 5, total: 0 });
});

test('GET /admin/feedback rejects an invalid status, page or limit', async () => {
  const get = (query) => request(app).get(`${FEEDBACK}${query}`).set(bearer('admin'));
  assertValidationError(await get('?status=done'), ['status']);
  assertValidationError(await get('?page=0'), ['page']);
  assertValidationError(await get('?limit=101'), ['limit']);
  assertValidationError(await get('?status=x&limit=abc'), ['limit', 'status']);
});

test('PATCH /admin/feedback/{id} returns the reviewed record with the decision', async () => {
  const patch = (body) => request(app).patch(ONE).set(bearer('admin')).send(body);

  const approved = await patch({ status: 'approved' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(approved.body, readMock('reviewAdminFeedback'));

  const rejected = await patch({ status: 'rejected' });
  assert.equal(rejected.status, 200);
  assert.deepEqual(rejected.body, { ...readMock('reviewAdminFeedback'), status: 'rejected' });
});

test('PATCH /admin/feedback/{id} validates the body and the id', async () => {
  const patch = (body, path = ONE) => request(app).patch(path).set(bearer('admin')).send(body);
  assertValidationError(await patch({}), ['status']);
  assertValidationError(await patch({ status: 'pending' }), ['status']);
  assertValidationError(await patch({ status: 'approved', reviewedBy: FEEDBACK_ID }), ['reviewedBy']);
  assertValidationError(await patch({ status: 'approved', usedInModelVersion: 'v2' }), ['usedInModelVersion']);
  assertValidationError(await patch({ status: 'approved' }, `${FEEDBACK}/not-an-id`), ['id']);
  assertValidationError(await patch({ status: 'approved' }, `${FEEDBACK}/${FEEDBACK_ID.toUpperCase()}`), ['id']);
});

test('GET /admin/settings returns the two risk thresholds', async () => {
  const res = await request(app).get(SETTINGS).set(bearer('admin'));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, { [MEDIUM]: 40, [HIGH]: 70 });
});

test('PUT /admin/settings returns the new values', async () => {
  const put = (body) => request(app).put(SETTINGS).set(bearer('admin')).send(body);

  const example = await put({ [MEDIUM]: 45, [HIGH]: 75 });
  assert.equal(example.status, 200, JSON.stringify(example.body));
  assert.deepEqual(example.body, readMock('updateAdminSettings'));

  const other = await put({ [MEDIUM]: 30, [HIGH]: 100 });
  assert.deepEqual(other.body, { [MEDIUM]: 30, [HIGH]: 100 });

  const single = await put({ [HIGH]: 80 });
  assert.equal(single.status, 200);
  assert.deepEqual(single.body, { [MEDIUM]: 45, [HIGH]: 80 });
});

test('PUT /admin/settings accepts only the two keys and enforces the threshold rule', async () => {
  const put = (body) => request(app).put(SETTINGS).set(bearer('admin')).send(body);
  assertValidationError(await put({ [MEDIUM]: 45, [HIGH]: 75, 'risk.lowThreshold': 10 }), ['risk.lowThreshold']);
  assertValidationError(await put({ [MEDIUM]: 0, [HIGH]: 75 }), [MEDIUM]);
  assertValidationError(await put({ [MEDIUM]: 45, [HIGH]: 101 }), [HIGH]);
  assertValidationError(await put({ [MEDIUM]: 45.5, [HIGH]: 75 }), [MEDIUM]);
  assertValidationError(await put({ [MEDIUM]: '45', [HIGH]: 75 }), [MEDIUM]);
  assertValidationError(await put({ [MEDIUM]: 70, [HIGH]: 70 }), [HIGH]);
  assertValidationError(await put({ [MEDIUM]: 80, [HIGH]: 60 }), [HIGH]);
});

test('every operation answers 401 without a token, before looking at the body', async () => {
  for (const op of CALLS) {
    const res = await call(app, { ...op, body: op.body && { unknown: true } });
    assert.equal(res.status, 401, `${op.method} ${op.path}`);
    assert.equal(typeof res.body.code, 'string');
    assert.match(res.body.requestId, UUID_PATTERN);
    assert.equal(res.headers['x-request-id'], res.body.requestId);
  }
});

test('every operation answers 403 to the user role and 200 to the admin role', async () => {
  for (const op of CALLS) {
    const denied = await call(app, op, bearer('user'));
    assert.equal(denied.status, 403, `${op.method} ${op.path}`);
    assert.deepEqual(Object.keys(denied.body).sort(), ['code', 'details', 'message', 'requestId']);
    assert.equal((await call(app, op, bearer('admin'))).status, 200, `${op.method} ${op.path}`);
  }
});

test('every operation demands exactly its own permission', async () => {
  for (const op of CALLS) {
    const others = CALLS.map((other) => other.permission).filter((p) => p !== op.permission);
    const without = buildApp({ modules, roles: { admin: others } });
    const only = buildApp({ modules, roles: { admin: [op.permission] } });
    assert.equal((await call(without, op, bearer('admin'))).status, 403, op.permission);
    assert.equal((await call(only, op, bearer('admin'))).status, 200, op.permission);
  }
});
