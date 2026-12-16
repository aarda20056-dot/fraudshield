// notifications module (K3-09). Two parts:
//
//   1. The module against the contract, in isolation: only this module's
//      router is mounted; 401, permissions and request validation per
//      operation, on the seeded contract records.
//   2. The operations on real data: the in_app list read from the store, the
//      read marks forwarded to the notification service, and the preferences
//      written to users.preferences. The same suite runs on the in-memory
//      store and, when TEST_MONGO_URI is set (CI), on MongoDB with Kişi 4's
//      validators (test/mongo.js), so the records seeded here must pass them.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import { createMemoryStore } from '../../src/data/memoryStore.js';
import { createMongoStore } from '../../src/data/mongoStore.js';
import { NotificationNotFoundError } from '../../src/clients/notificationServiceClient.js';
import { listOperations } from '../../src/lib/openapi.js';
import { createRouter } from '../../src/modules/notifications/index.js';
import { seedStore } from '../fixtures.js';
import { ADMIN_ID, bearer, buildApp, loadContract, readPermissionTable, USER_ID, UUID_PATTERN } from '../helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from '../mongo.js';

const API = '/api/v1';
const modules = [{ name: 'notifications', createRouter }];
const operations = listOperations(loadContract()).filter((op) => op.tag === 'notifications');
const NOTIFICATION_ID = '6650a0000000000000000141';
const PREFERENCES = { email: false, inApp: true, shareMessageText: true };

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

/**
 * A notification service stand-in for the read marks: holds the in_app
 * records it owns and answers like §5 of the contract, or fails while
 * `fail` is set.
 */
function fakeReadService() {
  return {
    calls: [],
    fail: false,
    records: new Map(), // id -> { userId, readAt }
    async send() {
      return { notificationIds: [], recipientCount: 0 };
    },
    async markRead(id, userId, { requestId } = {}) {
      this.calls.push({ op: 'markRead', id, userId, requestId });
      if (this.fail) throw new Error('notification service: unreachable');
      const record = this.records.get(id);
      if (!record || record.userId !== userId) throw new NotificationNotFoundError();
      record.readAt ??= '2026-12-09T09:40:00.000Z';
      return { id, readAt: record.readAt };
    },
    async markAllRead(userId, { requestId } = {}) {
      this.calls.push({ op: 'markAllRead', userId, requestId });
      if (this.fail) throw new Error('notification service: unreachable');
      let updatedCount = 0;
      for (const record of this.records.values()) {
        if (record.userId === userId && record.readAt === null) {
          record.readAt = '2026-12-09T09:41:00.000Z';
          updatedCount += 1;
        }
      }
      return { updatedCount };
    },
  };
}

// ---------------------------------------------------------------- 1. contract

describe('notifications module against the contract', () => {
  const store = createMemoryStore();
  const app = buildApp({ modules, store });
  beforeEach(async () => seedStore(store));

  const call = (target, op, headers = {}) => {
    const req = request(target)[op.method](`${API}${op.path.replace('{id}', NOTIFICATION_ID)}`).set(headers);
    return op.operation.requestBody ? req.send(PREFERENCES) : req;
  };

  test('the contract lists the five notifications operations, all x-role user', () => {
    assert.deepEqual(operations.map((op) => op.operationId).sort(), [
      'getNotificationPreferences',
      'listNotifications',
      'markAllNotificationsRead',
      'markNotificationRead',
      'updateNotificationPreferences',
    ]);
    for (const op of operations) assert.equal(op.role, 'user', `${op.operationId}: x-role`);
  });

  for (const op of operations) {
    const name = `${op.method.toUpperCase()} ${op.path} (${op.operationId})`;

    test(`${name} answers 401 without a token`, async () => {
      assertError(await call(app, op), 401, 'UNAUTHORIZED');
    });

    test(`${name} requires the permission ${op.permission}`, async () => {
      const all = readPermissionTable().user;
      assert.ok(all.includes(op.permission), 'the user role holds the permission');
      const without = buildApp({ modules, store, roles: { user: all.filter((p) => p !== op.permission) } });
      const res = await call(without, op, bearer('user'));
      assertError(res, 403, 'FORBIDDEN');
      assert.deepEqual(res.body.details, { permission: op.permission });
    });

    test(`${name} is open to the admin role as well`, async () => {
      const res = await call(app, op, bearer('admin'));
      assert.ok(res.status >= 200 && res.status < 300, JSON.stringify(res.body));
    });
  }

  test('GET /notifications validates page and limit', async () => {
    const get = (query) => request(app).get(`${API}/notifications${query}`).set(bearer('user'));
    assertValidationError(await get('?page=0'), ['page']);
    assertValidationError(await get('?limit=101'), ['limit']);
  });

  test('PATCH /notifications/:id/read validates the id; read-all is not captured by the :id route', async () => {
    const patch = (id) => request(app).patch(`${API}/notifications/${id}/read`).set(bearer('user'));
    assertValidationError(await patch('not-an-object-id'), ['id']);
    assertValidationError(await patch('6650A0000000000000000141'), ['id']);

    assert.equal((await request(app).post(`${API}/notifications/read-all`).set(bearer('user'))).status, 200);
    // The single-notification route is PATCH only.
    const wrongMethod = await request(app).post(`${API}/notifications/${NOTIFICATION_ID}/read`).set(bearer('user'));
    assertError(wrongMethod, 404, 'NOT_FOUND');
  });

  test('PUT /users/me/notification-preferences validates the body and writes nothing on a 400', async () => {
    const put = (body) => request(app).put(`${API}/users/me/notification-preferences`).set(bearer('user')).send(body);
    assertValidationError(await put({}), ['email', 'inApp', 'shareMessageText']);
    assertValidationError(await put({ email: true, inApp: true }), ['shareMessageText']);
    assertValidationError(await put({ ...PREFERENCES, email: 'yes' }), ['email']);
    assertValidationError(await put({ ...PREFERENCES, sms: true }), ['sms']);
    assertValidationError(await put({ notifications: { email: true, inApp: true }, shareMessageText: false }), [
      'email',
      'inApp',
      'notifications',
    ]);
    const user = await store.users.findById(USER_ID);
    assert.deepEqual(user.preferences, { notifications: { email: true, inApp: true }, shareMessageText: false });
  });

  test('a token whose user no longer exists is 401 on the preferences', async () => {
    const ghost = bearer('user', { sub: '6650a00000000000000000ee' });
    assertError(await request(app).get(`${API}/users/me/notification-preferences`).set(ghost), 401, 'UNAUTHORIZED');
    const put = request(app).put(`${API}/users/me/notification-preferences`).set(ghost).send(PREFERENCES);
    assertError(await put, 401, 'UNAUTHORIZED');
  });
});

// -------------------------------------------------------------- 2. real data

const TARGETS = [
  {
    name: 'in-memory store',
    async open() {
      return { store: createMemoryStore(), close: async () => {} };
    },
  },
  {
    name: 'MongoDB (Kişi 4 validators)',
    skip: TEST_MONGO_URI ? false : 'TEST_MONGO_URI is not set',
    async open() {
      const database = await openTestDatabase();
      const store = Object.assign(createMongoStore(database.db), { reset: database.clear });
      return { store, close: database.close };
    },
  },
];

const at = (iso) => new Date(iso);

/** A notifications document as the notification service writes it (notification-contract.md §4). */
function notificationDoc({ id, userId, channel = 'in_app', readAt = null, createdAt, eventType = 'HIGH_RISK_DETECTED' }) {
  return {
    id,
    userId,
    eventType,
    channel,
    payload: { messageId: '6650a0000000000000000051', riskScore: 92, riskLevel: 'high', label: 'fraud' },
    title: 'Ayşe Demo şüpheli bir mesaj aldı',
    body: 'Risk puanı 92/100. Kendisini arayın; mesajdaki bağlantılara tıklamamasını söyleyin.',
    dedupeKey: `${eventType}:${id}:${userId}:${channel}`,
    status: channel === 'in_app' ? 'sent' : 'queued',
    attempts: channel === 'in_app' ? 1 : 0,
    nextAttemptAt: null,
    lastError: null,
    readAt,
    sentAt: channel === 'in_app' ? createdAt : null,
    createdAt,
  };
}

for (const target of TARGETS) {
  describe(`notifications on the ${target.name}`, { skip: target.skip }, () => {
    let env;
    let store;
    let app;
    const service = fakeReadService();

    before(async () => {
      env = await target.open();
      store = env.store;
      app = buildApp({ modules, store, notificationClient: service });
    });
    after(async () => env?.close());
    beforeEach(async () => {
      await seedStore(store);
      service.calls.length = 0;
      service.records.clear();
      service.fail = false;
    });

    async function seedNotifications() {
      const docs = [
        notificationDoc({ id: '6650a0000000000000000141', userId: USER_ID, createdAt: at('2026-12-09T09:15:01Z') }),
        notificationDoc({
          id: '6650a0000000000000000143',
          userId: USER_ID,
          eventType: 'COMPLAINT_STATUS_CHANGED',
          readAt: at('2026-12-09T09:30:00Z'),
          createdAt: at('2026-12-09T09:21:05Z'),
        }),
        notificationDoc({ id: '6650a0000000000000000144', userId: USER_ID, createdAt: at('2026-12-08T08:00:00Z') }),
        // Not in the list: the e-mail copy, and someone else's record.
        notificationDoc({ id: '6650a0000000000000000145', userId: USER_ID, channel: 'email', createdAt: at('2026-12-09T09:15:01Z') }),
        notificationDoc({ id: '6650a0000000000000000146', userId: ADMIN_ID, createdAt: at('2026-12-09T10:00:00Z') }),
      ];
      for (const doc of docs) {
        await store.notifications.insert(doc);
        if (doc.channel === 'in_app') service.records.set(doc.id, { userId: doc.userId, readAt: doc.readAt?.toISOString() ?? null });
      }
    }

    const list = (query = '', role = 'user') => request(app).get(`${API}/notifications${query}`).set(bearer(role));

    test('GET /notifications lists my in_app records newest first in the list envelope', async () => {
      await seedNotifications();
      const res = await list();
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual(Object.keys(res.body).sort(), ['items', 'limit', 'page', 'total']);
      assert.equal(res.body.total, 3);
      assert.deepEqual(
        res.body.items.map((item) => item.id),
        ['6650a0000000000000000143', '6650a0000000000000000141', '6650a0000000000000000144'],
      );
      const [complaint, risk] = res.body.items;
      assert.deepEqual(Object.keys(risk).sort(), ['body', 'createdAt', 'eventType', 'id', 'payload', 'readAt', 'title']);
      assert.equal(risk.readAt, null);
      assert.equal(risk.createdAt, '2026-12-09T09:15:01.000Z');
      assert.equal(complaint.readAt, '2026-12-09T09:30:00.000Z');
      // The record carries template text only, never the message text.
      for (const item of res.body.items) assert.ok(!('text' in item.payload) && !('messageText' in item.payload));
    });

    test('GET /notifications pages through the list; a page past the end is empty', async () => {
      await seedNotifications();
      const second = await list('?page=2&limit=2');
      assert.deepEqual(
        { ids: second.body.items.map((i) => i.id), page: second.body.page, limit: second.body.limit, total: second.body.total },
        { ids: ['6650a0000000000000000144'], page: 2, limit: 2, total: 3 },
      );
      assert.deepEqual((await list('?page=9&limit=5')).body, { items: [], page: 9, limit: 5, total: 3 });
      // Another user sees only their own record.
      assert.deepEqual((await list('', 'admin')).body.items.map((i) => i.id), ['6650a0000000000000000146']);
    });

    test('PATCH /notifications/:id/read is forwarded with my id and X-Request-Id; repeating it keeps readAt', async () => {
      await seedNotifications();
      const patch = () => request(app).patch(`${API}/notifications/6650a0000000000000000141/read`).set(bearer('user'));
      const first = await patch();
      assert.equal(first.status, 200, JSON.stringify(first.body));
      assert.deepEqual(first.body, { id: '6650a0000000000000000141', readAt: '2026-12-09T09:40:00.000Z' });
      assert.deepEqual(service.calls[0], {
        op: 'markRead',
        id: '6650a0000000000000000141',
        userId: USER_ID,
        requestId: first.headers['x-request-id'],
      });
      assert.deepEqual((await patch()).body, first.body);
      // The gateway wrote nothing: the store still holds the unread record.
      const stored = (await store.notifications.listInApp(USER_ID, { page: 1, limit: 10 })).items;
      assert.equal(stored.find((n) => n.id === '6650a0000000000000000141').readAt, null);
    });

    test("PATCH /notifications/:id/read on someone else's or an unknown record is 404", async () => {
      await seedNotifications();
      const patch = (id) => request(app).patch(`${API}/notifications/${id}/read`).set(bearer('user'));
      assertError(await patch('6650a0000000000000000146'), 404, 'NOT_FOUND');
      assertError(await patch('6650a00000000000000000ff'), 404, 'NOT_FOUND');
    });

    test('POST /notifications/read-all marks my unread records only; a second call reports 0', async () => {
      await seedNotifications();
      const readAll = () => request(app).post(`${API}/notifications/read-all`).set(bearer('user'));
      const first = await readAll();
      assert.equal(first.status, 200, JSON.stringify(first.body));
      assert.deepEqual(first.body, { updatedCount: 2 });
      assert.deepEqual(service.calls[0], { op: 'markAllRead', userId: USER_ID, requestId: first.headers['x-request-id'] });
      assert.deepEqual((await readAll()).body, { updatedCount: 0 });
      assert.equal(service.records.get('6650a0000000000000000146').readAt, null);
    });

    test('both read marks are 502 NOTIFICATION_SERVICE_UNAVAILABLE when the service fails', async () => {
      await seedNotifications();
      service.fail = true;
      const patch = await request(app).patch(`${API}/notifications/6650a0000000000000000141/read`).set(bearer('user'));
      assertError(patch, 502, 'NOTIFICATION_SERVICE_UNAVAILABLE');
      assert.equal(patch.body.details, null);
      assertError(
        await request(app).post(`${API}/notifications/read-all`).set(bearer('user')),
        502,
        'NOTIFICATION_SERVICE_UNAVAILABLE',
      );
    });

    test('GET and PUT /users/me/notification-preferences read and write users.preferences', async () => {
      const get = () => request(app).get(`${API}/users/me/notification-preferences`).set(bearer('user'));
      assert.deepEqual((await get()).body, { email: true, inApp: true, shareMessageText: false });

      const put = await request(app).put(`${API}/users/me/notification-preferences`).set(bearer('user')).send(PREFERENCES);
      assert.equal(put.status, 200, JSON.stringify(put.body));
      assert.deepEqual(put.body, PREFERENCES);
      assert.deepEqual((await get()).body, PREFERENCES);

      const user = await store.users.findById(USER_ID);
      assert.deepEqual(user.preferences, { notifications: { email: false, inApp: true }, shareMessageText: true });
      // Only the signed-in user's document changed.
      const admin = await store.users.findById(ADMIN_ID);
      assert.deepEqual(admin.preferences, { notifications: { email: true, inApp: true }, shareMessageText: false });
    });
  });
}
