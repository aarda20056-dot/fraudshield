// auth module (K2-05) on real data. The same suite runs on the in-memory
// store and, when TEST_MONGO_URI is set (CI), on MongoDB with Kişi 4's
// validators (test/mongo.js), so the documents written must pass them.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { createMongoStore } from '../src/data/mongoStore.js';
import { sha256Hex } from '../src/lib/tokens.js';
import { CONTRACT_REFRESH_TOKEN, CONTRACT_USER, seedStore } from './fixtures.js';
import { bearer, buildApp, buildConfig, tokenFor, TEST_JWT_SECRET, USER_ID, ADMIN_ID } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

const API = '/api/v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0';
const NEW_USER = { email: 'Mehmet.Demo@Example.com', password: 'BaskaParola456', fullName: 'Mehmet Demo' };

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
      // reset() empties the four auth collections of the test database only.
      const store = Object.assign(createMongoStore(database.db), { reset: database.clear });
      return { store, db: database.db, close: database.close };
    },
  },
];

function assertErrorBody(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
}

for (const target of TARGETS) {
  describe(`auth on the ${target.name}`, { skip: target.skip }, () => {
    let env;
    let app;
    let store;

    before(async () => {
      env = await target.open();
      store = env.store;
      app = buildApp({ store });
    });
    after(async () => env?.close());
    beforeEach(async () => seedStore(store));

    const register = (body = NEW_USER) => request(app).post(`${API}/auth/register`).send(body);
    const login = ({ email = CONTRACT_USER.email, password = CONTRACT_USER.password, deviceId, ua = UA_DESKTOP } = {}) =>
      request(app)
        .post(`${API}/auth/login`)
        .set('User-Agent', ua)
        .send({ email, password, ...(deviceId && { deviceId }) });
    const refresh = (refreshToken) => request(app).post(`${API}/auth/refresh`).send({ refreshToken });
    const logout = (refreshToken) => request(app).post(`${API}/auth/logout`).send({ refreshToken });
    const me = (token) => request(app).get(`${API}/users/me`).set('Authorization', `Bearer ${token}`);

    test('register creates a user with a bcrypt hash, lower-case e-mail and default preferences', async () => {
      const res = await register();
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.deepEqual(Object.keys(res.body).sort(), ['createdAt', 'email', 'fullName', 'id', 'lastLoginAt', 'preferences', 'role']);
      assert.equal(res.body.email, 'mehmet.demo@example.com');
      assert.equal(res.body.role, 'user');
      assert.equal(res.body.lastLoginAt, null);
      assert.deepEqual(res.body.preferences, { notifications: { email: true, inApp: true }, shareMessageText: false });

      const stored = await store.users.findByEmail('mehmet.demo@example.com');
      assert.match(stored.passwordHash, /^\$2[aby]\$10\$.{53}$/);
      assert.ok(!JSON.stringify(stored).includes(NEW_USER.password), 'the password is not stored in clear');
    });

    test('a second registration with the same e-mail, in any case, is 409', async () => {
      assert.equal((await register()).status, 201);
      const again = await register({ ...NEW_USER, email: NEW_USER.email.toUpperCase() });
      assertErrorBody(again, 409, 'EMAIL_ALREADY_REGISTERED');
    });

    test('register validates the body and never accepts a role', async () => {
      for (const body of [
        { ...NEW_USER, email: 'not-an-email' },
        { ...NEW_USER, password: 'short' },
        { ...NEW_USER, fullName: 'A' },
        { ...NEW_USER, role: 'admin' },
      ]) {
        assertErrorBody(await register(body), 400, 'VALIDATION_ERROR');
      }
    });

    test('login returns a 15-minute access token, a refresh token and the user', async () => {
      const before = Date.now();
      const res = await login({ deviceId: 'web-7f3c2a91' });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.tokenType, 'Bearer');
      assert.equal(res.body.expiresIn, 900);
      assert.match(res.body.refreshToken, /^[0-9a-f]{64}$/);
      assert.equal(res.body.user.id, USER_ID);
      assert.ok(new Date(res.body.user.lastLoginAt).getTime() >= before - 1000);
      assert.ok(!('passwordHash' in res.body.user));

      const claims = jwt.verify(res.body.accessToken, TEST_JWT_SECRET, { algorithms: ['HS256'] });
      assert.equal(claims.sub, USER_ID);
      assert.equal(claims.role, 'user');
      assert.equal(claims.exp - claims.iat, 900);
      assert.equal((await me(res.body.accessToken)).body.email, CONTRACT_USER.email);
    });

    test('the session keeps only the SHA-256 of the refresh token, valid for 7 days', async () => {
      const { body } = await login({ deviceId: 'web-7f3c2a91' });
      assert.equal(await store.sessions.findByHash(body.refreshToken), null, 'the token itself is not a key');
      const session = await store.sessions.findByHash(sha256Hex(body.refreshToken));
      assert.equal(session.userId, USER_ID);
      assert.ok(session.deviceId, 'the session records the device');
      const days = (session.expiresAt - session.createdAt) / DAY_MS;
      assert.equal(days, 7);
      if (env.db) {
        const raw = await env.db.collection('sessions').findOne({ refreshTokenHash: sha256Hex(body.refreshToken) });
        assert.ok(!JSON.stringify(raw).includes(body.refreshToken));
      }
    });

    test('a wrong password and an unknown e-mail get the same 401', async () => {
      const wrongPassword = await login({ password: 'YanlisParola999' });
      const unknownEmail = await login({ email: 'kimse@example.com' });
      assertErrorBody(wrongPassword, 401, 'INVALID_CREDENTIALS');
      assertErrorBody(unknownEmail, 401, 'INVALID_CREDENTIALS');
      assert.equal(wrongPassword.body.message, unknownEmail.body.message);
    });

    test('refresh rotates the pair: the old refresh token stops working, the new one works', async () => {
      const first = (await login()).body;
      const rotated = await refresh(first.refreshToken);
      assert.equal(rotated.status, 200, JSON.stringify(rotated.body));
      assert.deepEqual(Object.keys(rotated.body).sort(), ['accessToken', 'expiresIn', 'refreshToken', 'tokenType']);
      assert.notEqual(rotated.body.refreshToken, first.refreshToken);
      assertErrorBody(await refresh(first.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
      assert.equal((await refresh(rotated.body.refreshToken)).status, 200);
    });

    test('after logout the refresh token is rejected; logging out again is still 204', async () => {
      const { refreshToken } = (await login()).body;
      assert.equal((await logout(refreshToken)).status, 204);
      assertErrorBody(await refresh(refreshToken), 401, 'INVALID_REFRESH_TOKEN');
      assert.equal((await logout(refreshToken)).status, 204);
      assert.equal((await logout('f'.repeat(64))).status, 204);
    });

    test('an expired refresh token is rejected even before the TTL monitor deletes it', async () => {
      const expired = 'e'.repeat(64);
      await store.sessions.create({
        userId: USER_ID,
        deviceId: null,
        refreshTokenHash: sha256Hex(expired),
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - 8 * DAY_MS),
      });
      assertErrorBody(await refresh(expired), 401, 'INVALID_REFRESH_TOKEN');
      // The seeded, still valid token of the contract example works.
      assert.equal((await refresh(CONTRACT_REFRESH_TOKEN)).status, 200);
    });

    test('two logins from the same device leave one device record', async () => {
      const { accessToken } = (await login({ deviceId: 'tablet-9a1b' })).body;
      await login({ deviceId: 'tablet-9a1b' });
      // Without a deviceId the User-Agent decides: same UA, same record; another UA, a new one.
      await login({ ua: UA_PHONE });
      await login({ ua: UA_PHONE });
      await login({ ua: 'Mozilla/5.0 (Macintosh) Safari/605.1' });

      const res = await request(app).get(`${API}/users/me/devices`).set('Authorization', `Bearer ${accessToken}`);
      assert.equal(res.status, 200);
      // 2 seeded devices + tablet + the phone UA's key + the Mac.
      assert.equal(res.body.total, 5);
      const userAgents = res.body.items.map((device) => device.userAgent);
      assert.equal(userAgents.filter((ua) => ua === UA_PHONE).length, 2, 'seeded phone (deviceId) and phone by UA');
      const times = res.body.items.map((device) => new Date(device.lastSeenAt).getTime());
      assert.deepEqual(times, [...times].sort((a, b) => b - a), 'newest first');
      for (const device of res.body.items) {
        assert.deepEqual(Object.keys(device).sort(), ['createdAt', 'id', 'lastSeenAt', 'userAgent']);
      }
    });

    test('a user sees only their own devices', async () => {
      await register();
      const other = (await login({ email: NEW_USER.email, password: NEW_USER.password, deviceId: 'other-1' })).body;
      const res = await request(app).get(`${API}/users/me/devices`).set('Authorization', `Bearer ${other.accessToken}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.total, 1);
      assert.equal(res.body.items.length, 1);
    });

    test('the auth module lists a page of devices belonging to the caller', async () => {
      const store = createMemoryStore();
      const older = new Date('2026-12-01T00:00:00Z');
      const newer = new Date('2026-12-02T00:00:00Z');
      const { id } = await store.devices.upsert({ userId: USER_ID, deviceKey: 'older', at: older });
      await store.devices.upsert({ userId: USER_ID, deviceKey: 'newer', at: newer });
      await store.devices.upsert({ userId: ADMIN_ID, deviceKey: 'other', at: newer });
    
      const response = await request(buildApp({ store }))
        .get('/api/v1/users/me/devices?page=2&limit=1')
        .set(bearer('user'))
        .expect(200);
    
      assert.deepEqual(response.body, {
        items: [{ id, userAgent: null, lastSeenAt: older.toISOString(), createdAt: older.toISOString() }],
        page: 2,
        limit: 1,
        total: 2,
      });
    });

    test('profile: GET /users/me reads it, PATCH changes only fullName', async () => {
      const token = tokenFor('user');
      const read = await me(token);
      assert.equal(read.status, 200);
      assert.equal(read.body.id, USER_ID);
      assert.ok(!('passwordHash' in read.body));

      const patch = (body) => request(app).patch(`${API}/users/me`).set(bearer('user')).send(body);
      const updated = await patch({ fullName: 'Ayşe Yılmaz' });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.fullName, 'Ayşe Yılmaz');
      assert.equal((await me(token)).body.fullName, 'Ayşe Yılmaz');
      for (const body of [{ fullName: 'Ayşe', role: 'admin' }, { email: 'x@example.com' }, { password: 'YeniParola123' }]) {
        assertErrorBody(await patch(body), 400, 'VALIDATION_ERROR');
      }
    });

    test('401 and 403 stay apart: no token, expired token, user token on an admin operation', async () => {
      assertErrorBody(await request(app).get(`${API}/users/me`), 401, 'UNAUTHORIZED');
      assertErrorBody(await me(tokenFor('user', { expiresIn: -10 })), 401, 'TOKEN_EXPIRED');
      const { accessToken } = (await login()).body;
      const stats = await request(app).get(`${API}/stats/summary`).set('Authorization', `Bearer ${accessToken}`);
      assertErrorBody(stats, 403, 'FORBIDDEN');
    });

    test('a token of a user that no longer exists is 401', async () => {
      const ghost = tokenFor('user', { sub: '6650a00000000000000000ff' });
      assertErrorBody(await me(ghost), 401, 'UNAUTHORIZED');
    });

    test('logins are audited without passwords or tokens', async () => {
      const { body } = await login({ deviceId: 'web-7f3c2a91' });
      await login({ password: 'YanlisParola999' });
      await login({ email: 'kimse@example.com' });

      const entries = await store.auditLogs.list();
      assert.deepEqual(
        entries.map((entry) => [entry.action, entry.details.reason ?? null]),
        [
          ['auth.login.success', null],
          ['auth.login.failure', 'wrong_password'],
          ['auth.login.failure', 'unknown_email'],
        ],
      );
      assert.equal(entries[0].actorId, USER_ID);
      assert.equal(entries[0].actorRole, 'user');
      assert.match(entries[0].requestId, /^[0-9a-f-]{36}$/);
      assert.equal(entries[2].actorId, null);
      const text = JSON.stringify(entries);
      for (const secret of [CONTRACT_USER.password, 'YanlisParola999', body.refreshToken, body.accessToken]) {
        assert.ok(!text.includes(secret));
      }
    });

    test('REFRESH_TOKEN_TTL_DAYS sets the session lifetime', async () => {
      const shortApp = buildApp({ store, config: buildConfig({ REFRESH_TOKEN_TTL_DAYS: '3' }) });
      const { body } = await request(shortApp)
        .post(`${API}/auth/login`)
        .send({ email: CONTRACT_USER.email, password: CONTRACT_USER.password });
      const session = await store.sessions.findByHash(sha256Hex(body.refreshToken));
      assert.equal((session.expiresAt - session.createdAt) / DAY_MS, 3);
    });

    if (target.skip === false) {
      test('the database validators are active on the test database', async () => {
        await assert.rejects(
          env.db.collection('users').insertOne({ email: 'x@example.com', fullName: 'X', role: 'user', createdAt: new Date() }),
          /Document failed validation/,
        );
      });
    }
  });
}
