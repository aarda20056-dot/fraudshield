import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { seedStore } from './fixtures.js';
import { ADMIN_ID, buildApp, USER_ID } from './helpers.js';

const SCRIPT = fileURLToPath(new URL('../scripts/dev-token.js', import.meta.url));
const SECRET = 'dev-token-test-secret-with-32-characters';

function run(args = [], env = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, JWT_SECRET: SECRET, ...env },
  });
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
}

test('prints a user token by default: HS256, sub, role, 15 minutes', () => {
  const { status, stdout, stderr } = run();
  assert.equal(status, 0, stderr);
  const { header, payload } = jwt.verify(stdout, SECRET, { algorithms: ['HS256'], complete: true });
  assert.equal(header.alg, 'HS256');
  assert.equal(payload.sub, USER_ID);
  assert.equal(payload.role, 'user');
  assert.equal(payload.exp - payload.iat, 900);
  assert.deepEqual(Object.keys(payload).sort(), ['exp', 'iat', 'role', 'sub']);
});

test('--role admin, --sub and --expires-in are honoured', () => {
  const admin = jwt.verify(run(['--role', 'admin']).stdout, SECRET, { algorithms: ['HS256'] });
  assert.equal(admin.role, 'admin');
  assert.equal(admin.sub, ADMIN_ID);

  const custom = run(['--role=user', '--sub', '6650a00000000000000000ff', '--expires-in', '60']);
  const payload = jwt.verify(custom.stdout, SECRET, { algorithms: ['HS256'] });
  assert.equal(payload.sub, '6650a00000000000000000ff');
  assert.equal(payload.exp - payload.iat, 60);
});

test('the printed token is accepted by the gateway', async () => {
  // GET /users/me reads the user, so the store holds the dev token's user.
  const store = createMemoryStore();
  await seedStore(store);
  const app = buildApp({ env: { JWT_SECRET: SECRET }, store });
  const user = run().stdout;
  const res = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${user}`);
  assert.equal(res.status, 200);
});

test('it refuses to run when NODE_ENV=production', () => {
  const { status, stdout, stderr } = run(['--role', 'admin'], { NODE_ENV: 'production' });
  assert.equal(status, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /production/);
});

test('it rejects bad input without printing a token', () => {
  const cases = [
    [['--role', 'root'], {}, /--role/],
    [['--sub', 'not-an-id'], {}, /--sub/],
    [['--expires-in', '0'], {}, /--expires-in/],
    [['--expires-in', 'soon'], {}, /--expires-in/],
    [['--unknown'], {}, /unknown/i],
    [[], { JWT_SECRET: '' }, /JWT_SECRET/],
    [[], { JWT_SECRET: 'short' }, /JWT_SECRET/],
  ];
  for (const [args, env, message] of cases) {
    const { status, stdout, stderr } = run(args, env);
    assert.equal(status, 1, args.join(' '));
    assert.equal(stdout, '');
    assert.match(stderr, message);
    assert.ok(!stderr.includes(SECRET));
  }
});
