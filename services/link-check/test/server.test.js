import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../src/server.js', import.meta.url));

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function start(env) {
  return spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, LOG_LEVEL: 'silent', ...env },
    stdio: 'ignore',
  });
}

test('the server listens and answers /health in mock mode', async () => {
  const port = await freePort();
  const child = start({ PORT: String(port), SAFE_BROWSING_MODE: 'mock' });
  try {
    let body;
    for (let i = 0; i < 50 && !body; i++) {
      try {
        body = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.deepEqual(body, { status: 'ok', safeBrowsingMode: 'mock', mongo: null });
  } finally {
    child.kill();
  }
});

test('the server rejects an unsupported lookup mode', async () => {
  const child = start({ PORT: String(await freePort()), SAFE_BROWSING_MODE: 'invalid' });
  const [code] = await once(child, 'exit');
  assert.equal(code, 1);
});

test('the server refuses an invalid configuration', async () => {
  const child = start({ SAFE_BROWSING_MODE: 'off' });
  const [code] = await once(child, 'exit');
  assert.equal(code, 1);
});

// The first connection attempt fails here (nothing listens on the port yet),
// then MongoDB becomes reachable through a local TCP proxy.
test('a service started before MongoDB connects once it is up', { skip: !process.env.TEST_MONGO_URI && 'TEST_MONGO_URI is not set', timeout: 60_000 }, async () => {
  const target = new URL(process.env.TEST_MONGO_URI);
  const mongoPort = await freePort();
  const uri = new URL(target);
  uri.host = `127.0.0.1:${mongoPort}`;
  const port = await freePort();
  const child = start({ PORT: String(port), SAFE_BROWSING_MODE: 'mock', MONGO_URI: uri.href });
  const proxy = createServer((socket) => {
    const upstream = connect(Number(target.port || 27017), target.hostname);
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  });
  const mongoState = async () => {
    const response = await fetch(`http://127.0.0.1:${port}/health`).catch(() => null);
    return (await response?.json())?.mongo;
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
    await once(child, 'exit');
    proxy.close();
  }
});
