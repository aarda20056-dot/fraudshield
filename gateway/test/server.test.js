// The process entry point (src/server.js), started as a child process the
// way `npm start` and the container do. No MONGO_URI is passed, so nothing
// here connects to a database: the roles come from the contract.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { signAccessToken } from '../src/lib/tokens.js';
import { ADMIN_ID, USER_ID, UUID_PATTERN } from './helpers.js';

const SERVER = fileURLToPath(new URL('../src/server.js', import.meta.url));
const SECRET = 'server-test-secret-with-at-least-32-chars';
const START_TIMEOUT_MS = 20_000;

// Only what the child needs: the parent's environment (a developer's .env
// values, MONGO_URI among them) is not inherited.
function start(env) {
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { stdout: '', stderr: '' };
  child.stdout.setEncoding('utf8').on('data', (chunk) => (output.stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk) => (output.stderr += chunk));
  const exited = once(child, 'exit').then(([code]) => code);
  const logLines = () =>
    output.stdout
      .split('\n')
      .filter((line) => line.trim().startsWith('{'))
      .map((line) => JSON.parse(line));
  return { child, output, exited, logLines };
}

async function waitFor(condition, what) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`timed out waiting for ${what}`);
}

// Listens the way the gateway does (no host), so the port is really taken.
async function occupyPort() {
  const blocker = createServer();
  blocker.listen(0);
  await once(blocker, 'listening');
  return { port: blocker.address().port, release: () => new Promise((resolve) => blocker.close(resolve)) };
}

async function freePort() {
  const { port, release } = await occupyPort();
  await release();
  return port;
}

test('the gateway does not start without JWT_SECRET, in any NODE_ENV', { timeout: 60_000 }, async () => {
  for (const NODE_ENV of ['development', 'test', 'production']) {
    const port = await freePort();
    const { exited, output } = start({ NODE_ENV, PORT: String(port), MONGO_URI: '' });
    assert.equal(await exited, 1, NODE_ENV);
    assert.match(output.stderr, /JWT_SECRET: is required/, NODE_ENV);
    assert.doesNotMatch(output.stdout, /gateway listening/, NODE_ENV);
  }
});

test('a port that is already in use is reported as a failed start, never as listening', { timeout: 60_000 }, async () => {
  const { port, release } = await occupyPort();
  try {
    const { exited, logLines } = start({ NODE_ENV: 'development', PORT: String(port), JWT_SECRET: SECRET });
    assert.equal(await exited, 1);
    const messages = logLines().map((line) => line.msg);
    assert.ok(messages.includes('gateway could not start'), messages.join(' | '));
    assert.ok(!messages.includes('gateway listening'), messages.join(' | '));
    const fatal = logLines().find((line) => line.msg === 'gateway could not start');
    assert.equal(fatal.level, 60);
    assert.equal(fatal.err.code, 'EADDRINUSE');
  } finally {
    await release();
  }
});

test('the gateway listens on PORT and serves /health, Swagger UI and the API', { timeout: 60_000 }, async () => {
  const port = await freePort();
  const { child, exited, logLines, output } = start({
    NODE_ENV: 'development',
    PORT: String(port),
    JWT_SECRET: SECRET,
    MODEL_BACKEND: 'real',
    ML_SERVICE_ADDRESS: '127.0.0.1:1',
    LINK_CHECK_URL: 'http://127.0.0.1:1',
    NOTIFICATION_URL: 'http://127.0.0.1:1',
  });
  const base = `http://127.0.0.1:${port}`;
  const bearer = (role) => ({
    Authorization: `Bearer ${signAccessToken({ sub: role === 'admin' ? ADMIN_ID : USER_ID, role }, SECRET)}`,
  });
  try {
    await waitFor(
      () => logLines().some((line) => line.msg === 'gateway listening') || child.exitCode !== null,
      'the gateway to listen',
    );
    assert.equal(child.exitCode, null, output.stderr || output.stdout);
    assert.equal(logLines().find((line) => line.msg === 'gateway listening').port, port);

    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.match(health.headers.get('x-request-id'), UUID_PATTERN);
    assert.deepEqual(await health.json(), {
      status: 'degraded',
      modes: { modelBackend: 'real', safeBrowsingMode: null },
      modelVersion: null,
      services: { mongo: null, mlService: 'down', linkCheck: 'down', notification: 'down', complaintSoap: null },
    });

    const docs = await fetch(`${base}/api/v1/docs/`);
    assert.equal(docs.status, 200);
    assert.match(docs.headers.get('content-type'), /^text\/html/);
    assert.match(await docs.text(), /swagger-ui/);

    const anonymous = await fetch(`${base}/api/v1/stats/summary`);
    assert.equal(anonymous.status, 401);
    const asUser = await fetch(`${base}/api/v1/stats/summary`, { headers: bearer('user') });
    assert.equal(asUser.status, 403);
    const body = await asUser.json();
    assert.deepEqual(Object.keys(body), ['code', 'message', 'details', 'requestId']);
    assert.equal(body.requestId, asUser.headers.get('x-request-id'));
    // The admin passes authentication and the permission check. Without
    // MONGO_URI the stats module has no database (K4-08) and answers 503,
    // never a mock body.
    const asAdmin = await fetch(`${base}/api/v1/stats/summary`, { headers: bearer('admin') });
    assert.equal(asAdmin.status, 503);
    assert.equal((await asAdmin.json()).code, 'SERVICE_UNAVAILABLE');

    // A real process without MongoDB must not return the phase-1 mock as a
    // successful complaint, even though contract tests can use mocks.
    const complaint = await fetch(`${base}/api/v1/complaints`, {
      method: 'POST',
      headers: { ...bearer('user'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: '507f1f77bcf86cd799439011' }),
    });
    assert.equal(complaint.status, 503);
    assert.equal((await complaint.json()).code, 'SERVICE_UNAVAILABLE');
  } finally {
    child.kill();
    await exited;
  }
});

// The first connection attempt fails here (nothing listens on the port yet),
// then MongoDB becomes reachable through a local TCP proxy.
test('a service started before MongoDB connects once it is up', { skip: !process.env.TEST_MONGO_URI && 'TEST_MONGO_URI is not set', timeout: 60_000 }, async () => {
  const target = new URL(process.env.TEST_MONGO_URI);
  const mongoPort = await freePort();
  const uri = new URL(target);
  uri.host = `127.0.0.1:${mongoPort}`;
  const port = await freePort();
  const { child, exited } = start({ JWT_SECRET: SECRET, PORT: String(port), MONGO_URI: uri.href });
  const proxy = createServer((socket) => {
    const upstream = connect(Number(target.port || 27017), target.hostname);
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  });
  const mongoState = async () => {
    const response = await fetch(`http://127.0.0.1:${port}/health`).catch(() => null);
    return (await response?.json())?.services.mongo;
  };
  const until = async (expected) => {
    for (let i = 0; i < 60; i++) {
      if (await mongoState() === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.fail(`mongo never became ${expected}`);
  };
  try {
    await until('down');
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    proxy.listen(mongoPort, '127.0.0.1');
    await until('up');
  } finally {
    child.kill();
    await exited;
    proxy.close();
  }
});
