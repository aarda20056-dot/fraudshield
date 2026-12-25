// Optional rate limit (K2-10): 429 RATE_LIMITED with Retry-After on
// POST /auth/login and POST /messages/analyze (gateway.yaml TooManyRequests,
// docs/api-conventions.md §5). Other tests run with the limits off
// (test/helpers.js); here they are turned on.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import express from 'express';
import request from 'supertest';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { createRateLimit, loginKey, RATE_LIMITED_MESSAGE } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { requestId } from '../src/middleware/requestId.js';
import { CONTRACT_USER, seedStore } from './fixtures.js';
import { bearer, buildApp } from './helpers.js';

const API = '/api/v1';
const OTHER_USER_ID = '6650a0000000000000000009';

function assertRateLimited(res, retryAfterSeconds) {
  assert.equal(res.status, 429);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, 'RATE_LIMITED');
  assert.equal(res.body.message, RATE_LIMITED_MESSAGE);
  assert.equal(res.headers['retry-after'], String(res.body.details.retryAfterSeconds));
  if (retryAfterSeconds !== undefined) assert.equal(res.body.details.retryAfterSeconds, retryAfterSeconds);
  assert.ok(res.body.details.retryAfterSeconds >= 1);
}

describe('createRateLimit', () => {
  // A small app with a clock the test moves forward.
  function limited({ max, windowMs = 60_000, key = (req) => req.get('x-key') ?? 'one' }) {
    const clock = { now: 1_000_000 };
    const app = express();
    app.use(requestId());
    app.get('/', createRateLimit({ max, windowMs, key, now: () => clock.now }), (req, res) => res.status(204).end());
    app.use(errorHandler({}));
    return { app, clock };
  }

  test('lets max requests through in a window, answers 429 after that and again in the next window', async () => {
    const { app, clock } = limited({ max: 3 });
    for (let i = 0; i < 3; i += 1) assert.equal((await request(app).get('/')).status, 204);
    assertRateLimited(await request(app).get('/'), 60);

    clock.now += 45_500;
    assertRateLimited(await request(app).get('/'), 15); // 14.5 s left, rounded up

    clock.now += 14_500;
    assert.equal((await request(app).get('/')).status, 204);
  });

  test('counts each key on its own', async () => {
    const { app } = limited({ max: 1 });
    assert.equal((await request(app).get('/').set('x-key', 'a')).status, 204);
    assertRateLimited(await request(app).get('/').set('x-key', 'a'));
    assert.equal((await request(app).get('/').set('x-key', 'b')).status, 204);
  });

  test('max 0 turns the limit off', async () => {
    const { app } = limited({ max: 0 });
    for (let i = 0; i < 20; i += 1) assert.equal((await request(app).get('/')).status, 204);
  });

  test('the login key joins the client address and the e-mail, case-insensitively', () => {
    const at = (ip, email) => loginKey({ ip, validated: { body: { email } } });
    assert.equal(at('10.0.0.1', 'Ayse.Demo@Example.com'), at('10.0.0.1', 'ayse.demo@example.com'));
    assert.notEqual(at('10.0.0.1', 'ayse.demo@example.com'), at('10.0.0.2', 'ayse.demo@example.com'));
    assert.notEqual(at('10.0.0.1', 'ayse.demo@example.com'), at('10.0.0.1', 'mehmet.demo@example.com'));
  });
});

describe('POST /auth/login', () => {
  async function appWithLoginLimit(max) {
    const store = createMemoryStore();
    await seedStore(store);
    return buildApp({ store, env: { LOGIN_RATE_LIMIT: String(max) } });
  }
  const login = (app, body) => request(app).post(`${API}/auth/login`).send(body);

  test('the attempt after LOGIN_RATE_LIMIT is a 429, even with the right password', async () => {
    const app = await appWithLoginLimit(3);
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await login(app, { email: CONTRACT_USER.email, password: 'yanlis-parola' })).status, 401);
    }
    assertRateLimited(await login(app, { email: CONTRACT_USER.email, password: CONTRACT_USER.password }), 900);
  });

  test('another account from the same address can still sign in', async () => {
    const app = await appWithLoginLimit(1);
    assert.equal((await login(app, { email: 'someone.else@example.com', password: 'yanlis-parola' })).status, 401);
    assertRateLimited(await login(app, { email: 'Someone.Else@example.com', password: 'yanlis-parola' }));
    assert.equal((await login(app, { email: CONTRACT_USER.email, password: CONTRACT_USER.password })).status, 200);
  });

  test('an invalid body is a 400 and is not counted', async () => {
    const app = await appWithLoginLimit(1);
    for (let i = 0; i < 3; i += 1) assert.equal((await login(app, { email: 'not-an-email', password: 'x' })).status, 400);
    assert.equal((await login(app, { email: CONTRACT_USER.email, password: CONTRACT_USER.password })).status, 200);
  });
});

describe('POST /messages/analyze', () => {
  const body = { text: 'Toplantı yarın saat 10da.', channel: 'sms' };

  test('the analysis after ANALYZE_RATE_LIMIT in a minute is a 429; other users are not affected', async () => {
    let analyses = 0;
    const app = buildApp({
      env: { ANALYZE_RATE_LIMIT: '2' },
      analyze: async () => {
        analyses += 1;
        return { id: String(analyses) };
      },
    });
    const analyze = (headers) => request(app).post(`${API}/messages/analyze`).set(headers).send(body);

    assert.equal((await analyze(bearer('user'))).status, 200);
    assert.equal((await analyze(bearer('user'))).status, 200);
    assertRateLimited(await analyze(bearer('user')), 60);
    assert.equal(analyses, 2, 'a limited request never reaches the analysis');

    assert.equal((await analyze(bearer('user', { sub: OTHER_USER_ID }))).status, 200);
  });

  test('without a token the answer stays 401: the limit runs after authentication', async () => {
    const app = buildApp({ env: { ANALYZE_RATE_LIMIT: '1' } });
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await request(app).post(`${API}/messages/analyze`).send(body)).status, 401);
    }
  });
});
