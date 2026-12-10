import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createAuthenticate } from '../src/middleware/authenticate.js';
import { ADMIN_ID, buildApp, buildConfig, tokenFor, USER_ID } from './helpers.js';

const SECRET = buildConfig().jwtSecret;

const whoami = {
  name: 'whoami',
  createRouter: ({ authenticate }) =>
    Router().get('/whoami', authenticate, (req, res) => res.json(req.user)),
};
const app = buildApp({ modules: [whoami] });
const get = (authorization) => {
  const req = request(app).get('/api/v1/whoami');
  return authorization === undefined ? req : req.set('Authorization', authorization);
};

// A correctly signed HS256 token with any payload, including ones that
// jsonwebtoken refuses to sign.
function signRaw(payload) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
  return `${data}.${createHmac('sha256', SECRET).update(data).digest('base64url')}`;
}

function assertUnauthorized(res, code = 'UNAUTHORIZED') {
  assert.equal(res.status, 401);
  assert.equal(res.body.code, code);
  assert.equal(res.body.details, null);
  assert.equal(res.headers['www-authenticate'], 'Bearer');
}

test('a valid token sets req.user to { id, role }', async () => {
  const user = await get(`Bearer ${tokenFor('user')}`);
  assert.equal(user.status, 200);
  assert.deepEqual(user.body, { id: USER_ID, role: 'user' });

  const admin = await get(`Bearer ${tokenFor('admin')}`);
  assert.deepEqual(admin.body, { id: ADMIN_ID, role: 'admin' });
});

test('a missing or malformed Authorization header is 401 UNAUTHORIZED', async () => {
  const token = tokenFor('user');
  const headers = [
    undefined,
    'Bearer',
    token,
    `Basic ${token}`,
    `Token ${token}`,
    `Bearer ${token} extra`,
    'Bearer not-a-jwt',
    'Bearer a.b.c',
  ];
  for (const header of headers) {
    const res = await get(header);
    assertUnauthorized(res);
    assert.equal(res.body.message, 'Bu işlem için giriş yapmalısınız.');
  }
});

test('an expired token is 401 TOKEN_EXPIRED', async () => {
  const res = await get(`Bearer ${tokenFor('user', { expiresIn: -10 })}`);
  assertUnauthorized(res, 'TOKEN_EXPIRED');
  assert.equal(res.body.message, 'Oturum süresi doldu.');
});

test('a token signed with another secret is rejected', async () => {
  const forged = tokenFor('admin', { secret: 'another-secret-that-is-long-enough-000' });
  assertUnauthorized(await get(`Bearer ${forged}`));
});

test('only HS256 is accepted', async () => {
  const hs512 = jwt.sign({ role: 'admin' }, SECRET, { algorithm: 'HS512', subject: ADMIN_ID, expiresIn: 60 });
  assertUnauthorized(await get(`Bearer ${hs512}`));

  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: ADMIN_ID, role: 'admin' })}.`;
  assertUnauthorized(await get(`Bearer ${unsigned}`));
});

test('a tampered payload is rejected', async () => {
  const [header, , signature] = tokenFor('user').split('.');
  const payload = Buffer.from(JSON.stringify({ sub: USER_ID, role: 'admin' })).toString('base64url');
  assertUnauthorized(await get(`Bearer ${header}.${payload}.${signature}`));
});

test('a token without sub or role is rejected', async () => {
  const sign = (payload, options) => jwt.sign(payload, SECRET, { algorithm: 'HS256', expiresIn: 60, ...options });
  assertUnauthorized(await get(`Bearer ${sign({ role: 'user' })}`));
  assertUnauthorized(await get(`Bearer ${sign({}, { subject: USER_ID })}`));
  assertUnauthorized(await get(`Bearer ${sign({ role: ['admin'] }, { subject: USER_ID })}`));
  assertUnauthorized(await get(`Bearer ${sign({ role: '' }, { subject: USER_ID })}`));
});

test('a token that never expires is rejected', async () => {
  const eternal = jwt.sign({ role: 'admin' }, SECRET, { algorithm: 'HS256', subject: ADMIN_ID });
  assert.equal(jwt.verify(eternal, SECRET).exp, undefined);
  assertUnauthorized(await get(`Bearer ${eternal}`));

  assertUnauthorized(await get(`Bearer ${signRaw({ sub: ADMIN_ID, role: 'admin' })}`));
  assertUnauthorized(await get(`Bearer ${signRaw({ sub: ADMIN_ID, role: 'admin', exp: 'never' })}`));
  assertUnauthorized(await get(`Bearer ${signRaw({ sub: ADMIN_ID, role: 'admin', exp: null })}`));

  // The helper itself signs correctly: with a numeric exp the token passes.
  const valid = signRaw({ sub: ADMIN_ID, role: 'admin', exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal((await get(`Bearer ${valid}`)).status, 200);
});

test('sub must be a user id (24 lowercase hex characters)', async () => {
  const sign = (subject) => jwt.sign({ role: 'user' }, SECRET, { algorithm: 'HS256', subject, expiresIn: 60 });
  for (const subject of ['x', 'not-an-objectid\n', USER_ID.toUpperCase(), `${USER_ID}0`, `${USER_ID}\n`]) {
    assertUnauthorized(await get(`Bearer ${sign(subject)}`));
  }
  const exp = Math.floor(Date.now() / 1000) + 60;
  assertUnauthorized(await get(`Bearer ${signRaw({ sub: 42, role: 'user', exp })}`));
  assertUnauthorized(await get(`Bearer ${signRaw({ sub: [USER_ID], role: 'user', exp })}`));
});

test('createAuthenticate needs a secret', () => {
  assert.throws(() => createAuthenticate({}), /jwtSecret/);
});
