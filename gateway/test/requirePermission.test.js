import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../src/lib/errors.js';
import { createStaticRolesRepository } from '../src/lib/rolesRepository.js';
import { createRequirePermission } from '../src/middleware/requirePermission.js';

// Runs the middleware the way Express 5 does: a rejected promise or a throw
// is the error, a call to next() is success.
async function run(middleware, user) {
  let passed = false;
  try {
    await middleware({ user }, {}, () => {
      passed = true;
    });
  } catch (err) {
    return err;
  }
  return passed ? null : new Error('next() was not called');
}

function countingRepository(map) {
  const inner = createStaticRolesRepository(map);
  const repository = {
    calls: 0,
    fail: false,
    async getPermissions(role) {
      repository.calls += 1;
      if (repository.fail) throw new Error('mongo is down');
      return inner.getPermissions(role);
    },
  };
  return repository;
}

const ROLES = { user: ['messages:analyze'], admin: ['messages:analyze', 'stats:read'] };
const staticRepository = () => createStaticRolesRepository(ROLES);

function assertForbidden(err, permission) {
  assert.ok(err instanceof AppError);
  assert.equal(err.status, 403);
  assert.equal(err.code, 'FORBIDDEN');
  assert.deepEqual(err.details, { permission });
}

test('a role that holds the permission passes', async () => {
  const requirePermission = createRequirePermission({ rolesRepository: staticRepository() });
  assert.equal(await run(requirePermission('messages:analyze'), { id: '1', role: 'user' }), null);
  assert.equal(await run(requirePermission('stats:read'), { id: '2', role: 'admin' }), null);
});

test('a role without the permission gets 403 FORBIDDEN with the permission name', async () => {
  const requirePermission = createRequirePermission({ rolesRepository: staticRepository() });
  assertForbidden(await run(requirePermission('stats:read'), { id: '1', role: 'user' }), 'stats:read');
});

test('an unknown role gets 403', async () => {
  const requirePermission = createRequirePermission({ rolesRepository: staticRepository() });
  const check = requirePermission('messages:analyze');
  assertForbidden(await run(check, { id: '1', role: 'superuser' }), 'messages:analyze');
  assertForbidden(await run(check, { id: '1', role: '__proto__' }), 'messages:analyze');
  assertForbidden(await run(check, { id: '1', role: 'constructor' }), 'messages:analyze');
});

test('a request without req.user is 401, never allowed', async () => {
  const requirePermission = createRequirePermission({ rolesRepository: staticRepository() });
  const err = await run(requirePermission('messages:analyze'), undefined);
  assert.equal(err.status, 401);
  assert.equal(err.code, 'UNAUTHORIZED');
});

test('permission lists are cached per role for the TTL', async () => {
  const rolesRepository = countingRepository(ROLES);
  let clock = 1_000;
  const requirePermission = createRequirePermission({ rolesRepository, ttlMs: 5_000, now: () => clock });
  const analyze = requirePermission('messages:analyze');
  const stats = requirePermission('stats:read');

  await run(analyze, { role: 'user' });
  await run(stats, { role: 'user' });
  await run(analyze, { role: 'user' });
  assert.equal(rolesRepository.calls, 1, 'one lookup for the role, shared by every permission');

  await run(stats, { role: 'admin' });
  assert.equal(rolesRepository.calls, 2, 'another role is another lookup');

  clock += 4_999;
  await run(analyze, { role: 'user' });
  assert.equal(rolesRepository.calls, 2);

  clock += 1;
  await run(analyze, { role: 'user' });
  assert.equal(rolesRepository.calls, 3, 'the entry expires after the TTL');
});

test('a permission change is picked up after the TTL', async () => {
  const roles = { user: ['messages:analyze'] };
  let clock = 0;
  const requirePermission = createRequirePermission({
    rolesRepository: { getPermissions: async (role) => roles[role] ?? null },
    ttlMs: 1_000,
    now: () => clock,
  });
  const check = requirePermission('stats:read');
  assertForbidden(await run(check, { role: 'user' }), 'stats:read');
  roles.user = ['messages:analyze', 'stats:read'];
  assertForbidden(await run(check, { role: 'user' }), 'stats:read');
  clock = 1_000;
  assert.equal(await run(check, { role: 'user' }), null);
});

test('unknown roles are cached too and concurrent requests share one lookup', async () => {
  const rolesRepository = countingRepository(ROLES);
  const requirePermission = createRequirePermission({ rolesRepository });
  const check = requirePermission('messages:analyze');
  await Promise.all([
    run(check, { role: 'ghost' }),
    run(check, { role: 'ghost' }),
    run(check, { role: 'ghost' }),
  ]);
  await run(check, { role: 'ghost' });
  assert.equal(rolesRepository.calls, 1);
});

test('a failed lookup is 503 SERVICE_UNAVAILABLE (not a pass) and is not cached', async () => {
  const rolesRepository = countingRepository(ROLES);
  const requirePermission = createRequirePermission({ rolesRepository });
  const check = requirePermission('messages:analyze');

  rolesRepository.fail = true;
  const err = await run(check, { role: 'user' });
  assert.ok(err instanceof AppError);
  assert.equal(err.status, 503);
  assert.equal(err.code, 'SERVICE_UNAVAILABLE');
  assert.equal(err.details, null);
  assert.doesNotMatch(err.message, /mongo/i);

  rolesRepository.fail = false;
  assert.equal(await run(check, { role: 'user' }), null);
  assert.equal(rolesRepository.calls, 2);
});

test('a lookup that never settles is 503 after the timeout, for every waiting request', async () => {
  let calls = 0;
  let answer = () => new Promise(() => {});
  const rolesRepository = {
    getPermissions: () => {
      calls += 1;
      return answer();
    },
  };
  const requirePermission = createRequirePermission({ rolesRepository, lookupTimeoutMs: 40 });
  const check = requirePermission('messages:analyze');

  const started = Date.now();
  const errors = await Promise.all([run(check, { role: 'user' }), run(check, { role: 'user' })]);
  assert.ok(Date.now() - started < 2_000, 'the requests are answered, not left open');
  assert.equal(calls, 1, 'the waiting requests share one lookup');
  for (const err of errors) {
    assert.ok(err instanceof AppError);
    assert.equal(err.status, 503);
    assert.equal(err.code, 'SERVICE_UNAVAILABLE');
  }

  // The timed-out lookup is not cached: the next request reads again.
  answer = async () => ['messages:analyze'];
  assert.equal(await run(check, { role: 'user' }), null);
  assert.equal(calls, 2);
});

test('a lookup that answers in time is not affected by the timeout', async () => {
  const rolesRepository = {
    getPermissions: () => new Promise((resolve) => setTimeout(() => resolve(['messages:analyze']), 10)),
  };
  const requirePermission = createRequirePermission({ rolesRepository, lookupTimeoutMs: 1_000 });
  assert.equal(await run(requirePermission('messages:analyze'), { role: 'user' }), null);
});

test('invalid arguments are programming errors', () => {
  assert.throws(() => createRequirePermission({}), /rolesRepository/);
  const requirePermission = createRequirePermission({ rolesRepository: staticRepository() });
  for (const name of [undefined, '', 'stats', 'Stats:read', 'stats:', 'stats:read:all']) {
    assert.throws(() => requirePermission(name), /Invalid permission name/);
  }
});
