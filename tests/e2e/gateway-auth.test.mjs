import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

const gateway = new URL(process.env.E2E_GATEWAY_URL ?? 'http://127.0.0.1:8080');

function post(path, body) {
  return fetch(new URL(`/api/v1${path}`, gateway), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
}

test('a user can register, use a session and revoke it through Gateway', async () => {
  const health = await fetch(new URL('/health', gateway), { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.status, 200);
  assert.equal((await health.json()).services.mongo, 'up');

  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();
  const registration = await post('/auth/register', { email, password, fullName: 'E2E Test User' });
  assert.equal(registration.status, 201);
  const user = await registration.json();
  assert.equal(user.role, 'user');

  const login = await post('/auth/login', { email, password });
  assert.equal(login.status, 200);
  const { accessToken, refreshToken } = await login.json();

  const profile = await fetch(new URL('/api/v1/users/me', gateway), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5_000),
  });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).id, user.id);

  const logout = await post('/auth/logout', { refreshToken });
  assert.equal(logout.status, 204);
  const revoked = await post('/auth/refresh', { refreshToken });
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).code, 'INVALID_REFRESH_TOKEN');
});
