// notifications module in isolation: only this module's router is mounted, so
// the test does not depend on which other modules are registered.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import request from 'supertest';
import { listOperations, resolveRef } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/notifications/index.js';
import { bearer, buildApp, loadContract, readPermissionTable, UUID_PATTERN } from '../helpers.js';

const MODULE = { name: 'notifications', createRouter };
const API = '/api/v1';
const NOTIFICATION_ID = '6650a0000000000000000141';
const PREFERENCES = { email: false, inApp: true, shareMessageText: true };

const app = buildApp({ modules: [MODULE] });
const contract = loadContract();
const operations = listOperations(contract).filter((op) => op.tag === 'notifications');

const expressPath = (path) => path.replace(/\{id\}/g, NOTIFICATION_ID);
const mockOf = (operationId) => {
  const file = fileURLToPath(
    new URL(`../../src/modules/notifications/mocks/${operationId}.json`, import.meta.url),
  );
  assert.ok(existsSync(file), `mocks/${operationId}.json exists`);
  return JSON.parse(readFileSync(file, 'utf8'));
};
const successOf = (op) => {
  const status = Object.keys(op.operation.responses).find((code) => /^2\d\d$/.test(code));
  const content = resolveRef(contract, op.operation.responses[status])?.content?.['application/json'];
  return { status: Number(status), example: content?.example };
};
const call = (op, headers = {}) => {
  const req = request(app)[op.method](`${API}${expressPath(op.path)}`).set(headers);
  return op.operation.requestBody ? req.send(PREFERENCES) : req;
};

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.match(res.body.requestId, UUID_PATTERN);
}

function assertValidationError(res, paths) {
  assertError(res, 400, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
}

test('the contract lists the five notifications operations', () => {
  assert.deepEqual(operations.map((op) => op.operationId).sort(), [
    'getNotificationPreferences',
    'listNotifications',
    'markAllNotificationsRead',
    'markNotificationRead',
    'updateNotificationPreferences',
  ]);
});

for (const op of operations) {
  describe(`${op.method.toUpperCase()} ${op.path} (${op.operationId})`, () => {
    test('answers with the success status of the contract', async () => {
      const res = await call(op, bearer('user'));
      assert.equal(res.status, successOf(op).status, JSON.stringify(res.body));
      assert.match(res.headers['x-request-id'], UUID_PATTERN);
      assert.match(res.headers['content-type'], /^application\/json/);
    });

    // The draft operations without a success example have nothing to compare with.
    if (successOf(op).example !== undefined) {
      test('its mock equals the contract example', () => {
        assert.deepEqual(mockOf(op.operationId), successOf(op).example);
      });
    }

    test('answers 401 UNAUTHORIZED without a token', async () => {
      assertError(await call(op), 401, 'UNAUTHORIZED');
    });

    test(`requires the permission ${op.permission}`, async () => {
      const all = readPermissionTable().user;
      assert.ok(all.includes(op.permission), 'the user role holds the permission');

      const without = buildApp({
        modules: [MODULE],
        roles: { user: all.filter((permission) => permission !== op.permission) },
      });
      const req = request(without)[op.method](`${API}${expressPath(op.path)}`).set(bearer('user'));
      assertError(await (op.operation.requestBody ? req.send(PREFERENCES) : req), 403, 'FORBIDDEN');
    });

    test('is open to the admin role as well', async () => {
      assert.equal((await call(op, bearer('admin'))).status, successOf(op).status);
    });
  });
}

test('GET /notifications returns the list envelope and reflects page and limit', async () => {
  const get = (query = '') => request(app).get(`${API}/notifications${query}`).set(bearer('user'));
  const mock = mockOf('listNotifications');

  const first = await get();
  assert.deepEqual(first.body, mock);
  assert.deepEqual(Object.keys(first.body).sort(), ['items', 'limit', 'page', 'total']);

  const second = await get('?page=2&limit=1');
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, { items: [mock.items[1]], page: 2, limit: 1, total: mock.items.length });

  const beyond = await get('?page=9&limit=5');
  assert.deepEqual(beyond.body, { items: [], page: 9, limit: 5, total: mock.items.length });

  assertValidationError(await get('?page=0'), ['page']);
  assertValidationError(await get('?limit=101'), ['limit']);
});

test('the notification mock carries template text but never the message text', () => {
  for (const item of mockOf('listNotifications').items) {
    assert.match(item.id, /^[0-9a-f]{24}$/);
    assert.ok(['HIGH_RISK_DETECTED', 'FAMILY_INVITE', 'COMPLAINT_STATUS_CHANGED'].includes(item.eventType));
    assert.equal(typeof item.title, 'string');
    assert.equal(typeof item.body, 'string');
    assert.ok('readAt' in item);
    assert.ok(!('text' in item.payload) && !('messageText' in item.payload));
  }
});

test('PATCH /notifications/:id/read validates the id', async () => {
  const patch = (id) => request(app).patch(`${API}/notifications/${id}/read`).set(bearer('user'));

  const ok = await patch('6650a00000000000000000ff');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, mockOf('markNotificationRead'));

  assertValidationError(await patch('not-an-object-id'), ['id']);
  assertValidationError(await patch('6650A0000000000000000141'), ['id']);
});

test('POST /notifications/read-all is not captured by the :id route', async () => {
  const res = await request(app).post(`${API}/notifications/read-all`).set(bearer('user'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, mockOf('markAllNotificationsRead'));

  // The single-notification route is PATCH only.
  const wrongMethod = await request(app).post(`${API}/notifications/${NOTIFICATION_ID}/read`).set(bearer('user'));
  assertError(wrongMethod, 404, 'NOT_FOUND');
});

test('PUT /users/me/notification-preferences validates the body', async () => {
  const put = (body) =>
    request(app).put(`${API}/users/me/notification-preferences`).set(bearer('user')).send(body);

  const ok = await put(PREFERENCES);
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body).sort(), ['email', 'inApp', 'shareMessageText']);

  assertValidationError(await put({}), ['email', 'inApp', 'shareMessageText']);
  assertValidationError(await put({ email: true, inApp: true }), ['shareMessageText']);
  assertValidationError(await put({ ...PREFERENCES, email: 'yes' }), ['email']);
  assertValidationError(await put({ ...PREFERENCES, sms: true }), ['sms']);
  assertValidationError(await put({ notifications: { email: true, inApp: true }, shareMessageText: false }), [
    'email',
    'inApp',
    'notifications',
  ]);
});

test('GET /users/me/notification-preferences returns the three flags', async () => {
  const res = await request(app).get(`${API}/users/me/notification-preferences`).set(bearer('user'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { email: true, inApp: true, shareMessageText: false });
});
