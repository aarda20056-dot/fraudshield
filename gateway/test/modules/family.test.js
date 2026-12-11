// family module in isolation: the app is built with this module only, so the
// test does not depend on which other modules are registered. The operations
// are read from the contract (tag "family"); status codes, 401/403 and
// permissions are checked here per operation, and again for the whole gateway
// by contract.test.js.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { listOperations } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/family/index.js';
import { bearer, buildApp, loadContract, readPermissionTable, UUID_PATTERN } from '../helpers.js';

const modules = [{ name: 'family', createRouter }];
const app = buildApp({ modules });
const restrictedApp = buildApp({ modules, roles: { ...readPermissionTable(), nopermission: [] } });

const GROUP_ID = '6650a0000000000000000021';
const MEMBER_ID = '6650a0000000000000000002';
const INVITE_TOKEN = 'inv_7f3c2a9e5b1d4c08';
const INVITE = { email: 'mehmet.demo@example.com' };
const GROUP = { name: 'Demir Ailesi' };

// operationId -> how to call it. The paths come from the contract; only the
// sample path values and request bodies are given here.
const CALLS = {
  createFamilyGroup: { body: GROUP },
  getMyFamilyGroups: {},
  inviteFamilyMember: { params: { id: GROUP_ID }, body: INVITE },
  acceptFamilyInvite: { params: { token: INVITE_TOKEN } },
  removeFamilyMember: { params: { id: GROUP_ID, userId: MEMBER_ID } },
  listFamilyAlerts: {},
};

const operations = listOperations(loadContract()).filter((op) => op.tag === 'family');

const successStatus = (op) =>
  Number(Object.keys(op.operation.responses).find((code) => /^2\d\d$/.test(code)));

function send(target, op, { headers = {}, query = '', withBody = true } = {}) {
  const { params = {}, body } = CALLS[op.operationId];
  const path = op.path.replace(/\{(\w+)\}/g, (placeholder, name) => params[name]);
  let req = request(target)[op.method](`/api/v1${path}${query}`).set(headers);
  if (withBody && body) req = req.send(body);
  return req;
}

function assertErrorBody(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.match(res.body.requestId, UUID_PATTERN);
}

test('the contract has six family operations and each one has a call definition', () => {
  assert.equal(operations.length, 6);
  assert.deepEqual(operations.map((op) => op.operationId).sort(), Object.keys(CALLS).sort());
  for (const op of operations) {
    assert.equal(op.role, 'user', `${op.operationId}: x-role`);
    assert.match(op.permission, /^family:/, `${op.operationId}: x-permission`);
  }
});

for (const op of operations) {
  const name = `${op.method.toUpperCase()} ${op.path} (${op.operationId})`;

  test(`${name} answers with the success status of the contract`, async () => {
    const status = successStatus(op);
    const res = await send(app, op, { headers: bearer('user') });
    assert.equal(res.status, status, JSON.stringify(res.body));
    assert.match(res.headers['x-request-id'], UUID_PATTERN);
    if (status === 204) {
      assert.equal(res.text, '');
    } else {
      assert.match(res.headers['content-type'], /^application\/json/);
      assert.equal(typeof res.body, 'object');
    }
  });

  test(`${name} answers 401 without a token`, async () => {
    const res = await send(app, op, { withBody: false });
    assertErrorBody(res, 401, 'UNAUTHORIZED');
  });

  test(`${name} requires the permission ${op.permission}`, async () => {
    const res = await send(restrictedApp, op, { headers: bearer('nopermission') });
    assertErrorBody(res, 403, 'FORBIDDEN');
    assert.deepEqual(res.body.details, { permission: op.permission });
  });

  test(`${name} is open to the admin role as well`, async () => {
    const res = await send(app, op, { headers: bearer('admin') });
    assert.equal(res.status, successStatus(op));
  });
}

test('there is one mock file per operation that returns a body', () => {
  const directory = fileURLToPath(new URL('../../src/modules/family/mocks/', import.meta.url));
  const expected = operations
    .filter((op) => successStatus(op) !== 204)
    .map((op) => `${op.operationId}.json`)
    .sort();
  assert.deepEqual(readdirSync(directory).sort(), expected);
});

test('GET /family-alerts returns the list envelope and reflects page and limit', async () => {
  const get = (query = '') => request(app).get(`/api/v1/family-alerts${query}`).set(bearer('user'));

  const first = await get();
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['items', 'limit', 'page', 'total']);
  assert.equal(first.body.page, 1);
  assert.equal(first.body.limit, 20);
  assert.equal(first.body.total, first.body.items.length);
  assert.ok(first.body.total >= 1);

  const single = await get('?page=1&limit=1');
  assert.equal(single.status, 200);
  assert.equal(single.body.limit, 1);
  assert.deepEqual(single.body.items, [first.body.items[0]]);

  const second = await get(`?page=2&limit=${first.body.total}`);
  assert.equal(second.status, 200);
  assert.equal(second.body.page, 2);
  assert.equal(second.body.total, first.body.total);
  assert.deepEqual(second.body.items, []);

  const past = await get('?page=99');
  assert.deepEqual(past.body.items, []);

  for (const query of ['?page=0', '?limit=101', '?limit=abc']) {
    assertErrorBody(await get(query), 400, 'VALIDATION_ERROR');
  }
});

test('family alerts carry the risk summary; the message text is null by default', async () => {
  const res = await request(app).get('/api/v1/family-alerts').set(bearer('user'));
  for (const alert of res.body.items) {
    assert.match(alert.messageId, /^[0-9a-f]{24}$/);
    assert.match(alert.protectedUser.userId, /^[0-9a-f]{24}$/);
    assert.ok(['low', 'medium', 'high'].includes(alert.riskLevel));
    assert.ok(['normal', 'advertisement', 'fraud'].includes(alert.label));
    // shareMessageText is off by default, so the guardian does not see the text.
    assert.equal(alert.messageText, null);
  }
});

test('POST /family-groups validates the body', async () => {
  const post = (body) => request(app).post('/api/v1/family-groups').set(bearer('user')).send(body);
  assert.equal((await post(GROUP)).status, 201);
  for (const body of [{}, { name: '' }, { name: 'x'.repeat(81) }, { ...GROUP, ownerId: MEMBER_ID }]) {
    assertErrorBody(await post(body), 400, 'VALIDATION_ERROR');
  }
});

test('POST /family-groups/{id}/invites validates the body', async () => {
  const post = (body) =>
    request(app).post(`/api/v1/family-groups/${GROUP_ID}/invites`).set(bearer('user')).send(body);
  const issuePaths = (res) => res.body.details.issues.map((issue) => issue.path).sort();

  const ok = await post(INVITE);
  assert.equal(ok.status, 201);
  assert.equal(ok.body.role, 'guardian');
  assert.ok(!('token' in ok.body), 'the single-use token only travels by email');

  for (const [body, paths] of [
    [{}, ['email']],
    [{ email: 'not-an-email' }, ['email']],
    [{ email: `${'a'.repeat(250)}@example.com` }, ['email']],
    [{ ...INVITE, role: 'protected' }, ['role']],
  ]) {
    const res = await post(body);
    assertErrorBody(res, 400, 'VALIDATION_ERROR');
    assert.deepEqual(issuePaths(res), paths);
  }
});

test('membership roles in the mocks are protected or guardian', async () => {
  const created = await request(app).post('/api/v1/family-groups').set(bearer('user')).send(GROUP);
  assert.deepEqual(created.body.members.map((member) => member.role), ['protected']);

  const mine = await request(app).get('/api/v1/family-groups/mine').set(bearer('user'));
  for (const group of mine.body.items) {
    assert.ok(['protected', 'guardian'].includes(group.myRole));
    for (const member of group.members) assert.ok(['protected', 'guardian'].includes(member.role));
  }

  const accepted = await request(app)
    .post(`/api/v1/family-invites/${INVITE_TOKEN}/accept`)
    .set(bearer('user'));
  assert.equal(accepted.body.role, 'guardian');
});

test('path parameters are validated: ObjectId for id and userId, 16-128 characters for the token', async () => {
  const cases = [
    request(app).post('/api/v1/family-groups/not-an-id/invites').send(INVITE),
    request(app).delete(`/api/v1/family-groups/${GROUP_ID}/members/not-an-id`),
    request(app).delete(`/api/v1/family-groups/not-an-id/members/${MEMBER_ID}`),
    request(app).post('/api/v1/family-invites/short/accept'),
  ];
  for (const pending of cases) {
    const res = await pending.set(bearer('user'));
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.code, 'VALIDATION_ERROR');
  }
});
