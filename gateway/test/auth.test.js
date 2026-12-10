// auth module, phase 1: request validation and mock responses.
// Status codes, schemas, 401/403 and permissions of every operation are
// covered by contract.test.js; this file checks what is specific to auth.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { bearer, buildApp } from './helpers.js';

const app = buildApp();
const REFRESH_TOKEN = '9b1f6c2e4a8d47f0b3e5c7a91d2f4e6b8a0c2e4f6a8b0d2e4f6a8c0e2f4a6b8c';
const REGISTER = { email: 'ayse.demo@example.com', password: 'GucluParola123', fullName: 'Ayşe Demo' };

function assertValidationError(res, paths) {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.body.details.issues.map((issue) => issue.path).sort(), paths);
}

test('POST /auth/register validates the body', async () => {
  const post = (body) => request(app).post('/api/v1/auth/register').send(body);
  assert.equal((await post(REGISTER)).status, 201);

  assertValidationError(await post({}), ['email', 'fullName', 'password']);
  assertValidationError(await post({ ...REGISTER, email: 'not-an-email' }), ['email']);
  assertValidationError(await post({ ...REGISTER, password: 'short' }), ['password']);
  assertValidationError(await post({ ...REGISTER, password: 'x'.repeat(73) }), ['password']);
  assertValidationError(await post({ ...REGISTER, fullName: 'A' }), ['fullName']);
  assertValidationError(await post({ ...REGISTER, role: 'admin' }), ['role']);
});

test('the registration response never contains a password', async () => {
  const res = await request(app).post('/api/v1/auth/register').send(REGISTER);
  assert.ok(!/password/i.test(res.text));
  assert.ok(!res.text.includes(REGISTER.password));
});

test('POST /auth/login validates the body and accepts an optional deviceId', async () => {
  const post = (body) => request(app).post('/api/v1/auth/login').send(body);
  const credentials = { email: REGISTER.email, password: REGISTER.password };

  const ok = await post(credentials);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.tokenType, 'Bearer');
  assert.equal(ok.body.expiresIn, 900);
  assert.equal((await post({ ...credentials, deviceId: 'web-7f3c2a91' })).status, 200);

  assertValidationError(await post({ email: REGISTER.email }), ['password']);
  assertValidationError(await post({ ...credentials, password: '' }), ['password']);
  assertValidationError(await post({ ...credentials, deviceId: '' }), ['deviceId']);
  assertValidationError(await post({ ...credentials, remember: true }), ['remember']);
});

test('POST /auth/refresh and /auth/logout take the refresh token in the body', async () => {
  for (const path of ['/api/v1/auth/refresh', '/api/v1/auth/logout']) {
    assertValidationError(await request(app).post(path).send({}), ['refreshToken']);
    assertValidationError(await request(app).post(path).send({ refreshToken: 'too-short' }), ['refreshToken']);
    assertValidationError(
      await request(app).post(path).send({ refreshToken: REFRESH_TOKEN, accessToken: 'x' }),
      ['accessToken'],
    );
  }
  const refreshed = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: REFRESH_TOKEN });
  assert.equal(refreshed.status, 200);
  assert.deepEqual(Object.keys(refreshed.body).sort(), ['accessToken', 'expiresIn', 'refreshToken', 'tokenType']);

  const logout = await request(app).post('/api/v1/auth/logout').send({ refreshToken: REFRESH_TOKEN });
  assert.equal(logout.status, 204);
  assert.equal(logout.text, '');
});

test('PATCH /users/me accepts only fullName', async () => {
  const patch = (body) => request(app).patch('/api/v1/users/me').set(bearer('user')).send(body);
  assert.equal((await patch({ fullName: 'Ayşe Yılmaz' })).status, 200);

  assertValidationError(await patch({}), ['fullName']);
  assertValidationError(await patch({ fullName: 'A' }), ['fullName']);
  for (const field of ['role', 'email', 'password', 'preferences']) {
    assertValidationError(await patch({ fullName: 'Ayşe Yılmaz', [field]: 'admin' }), [field]);
  }
});

test('authentication is checked before the body: a bad body without a token is 401', async () => {
  const res = await request(app).patch('/api/v1/users/me').send({ role: 'admin' });
  assert.equal(res.status, 401);
});

test('profile operations are open to both roles', async () => {
  for (const role of ['user', 'admin']) {
    assert.equal((await request(app).get('/api/v1/users/me').set(bearer(role))).status, 200);
    assert.equal((await request(app).get('/api/v1/users/me/devices').set(bearer(role))).status, 200);
  }
});

test('GET /users/me/devices paginates and validates page and limit', async () => {
  const get = (query) => request(app).get(`/api/v1/users/me/devices${query}`).set(bearer('user'));

  const first = await get('');
  assert.equal(first.body.page, 1);
  assert.equal(first.body.limit, 20);
  assert.equal(first.body.total, 1);
  assert.equal(first.body.items.length, 1);

  const beyond = await get('?page=5&limit=10');
  assert.equal(beyond.status, 200);
  assert.deepEqual(beyond.body, { items: [], page: 5, limit: 10, total: 1 });

  assertValidationError(await get('?page=0'), ['page']);
  assertValidationError(await get('?limit=101'), ['limit']);
  assertValidationError(await get('?page=abc&limit=-1'), ['limit', 'page']);
});
