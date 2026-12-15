import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, before, test } from 'node:test';
import * as grpc from '@grpc/grpc-js';
import { ClassifierService, createClassifierClient } from '../src/clients/classifierClient.js';
import { computeRiskLevel, createClassifierCatalog } from '../src/lib/classifierCatalog.js';
import { createMemoryLogger } from './helpers.js';

const thresholds = { medium: 40, high: 70 };
for (const [score, expected] of [[39, 'low'], [40, 'medium'], [69, 'medium'], [70, 'high']]) {
  test('risk band at ' + score, () => assert.equal(computeRiskLevel(score, thresholds), expected));
}

test('settings changes apply at the 60 second boundary and missing keys use defaults', async () => {
  let time = 10;
  let rows = [];
  const db = { collection: () => ({ find: () => ({ toArray: async () => rows }) }) };
  const catalog = createClassifierCatalog({ db, now: () => time, logger: createMemoryLogger().logger });
  try {
    assert.deepEqual(await catalog.thresholds(), thresholds);
    rows = [{ _id: 'risk.highThreshold', value: 85 }];
    time += 59_999;
    assert.deepEqual(await catalog.thresholds(), thresholds);
    time++;
    assert.deepEqual(await catalog.thresholds(), { medium: 40, high: 85 });
  } finally { catalog.close(); }
});

const server = new grpc.Server();
let classifier;
let active = null;
const input = { messageId: 'sample', text: 'Türkçe örnek', sender: 'demo', channel: 'sms', requestId: 'req-demo' };
let received;
before(async () => {
  server.addService(ClassifierService.service, {
    classifyMessage(call, callback) {
      received = call.request;
      if (call.request.sender === 'silent') return; // never answers
      const code = grpc.status[call.request.sender];
      if (typeof code === 'number') return callback({ code, details: 'test' });
      callback(null, {
        label: call.request.sender === 'invalid' ? 'LABEL_UNSPECIFIED' : 'LABEL_NORMAL',
        model_version: 'stub-test',
        triggers: ['known', 'unknown'].map((pattern_code) => ({ pattern_code, term: 'örnek', weight: 1, category: 'other' })),
      });
    },
  });
  const port = await new Promise((resolve, reject) => server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, value) => err ? reject(err) : resolve(value)));
  classifier = createClassifierClient({
    address: '127.0.0.1:' + port, logger: createMemoryLogger().logger,
    catalog: { patternId: (code) => code === 'known' ? 'pattern-id' : null, activeVersion: () => active },
  });
});
after(() => { classifier?.close(); server.forceShutdown(); });

test('maps wire fields, zero score and pattern ids; prefers the active model version', async () => {
  const result = await classifier.classifyMessage(input);
  assert.deepEqual(received, { message_id: input.messageId, text: input.text, sender: input.sender, channel: input.channel });
  assert.equal(result.label, 'normal');
  assert.equal(result.riskScore, 0);
  assert.deepEqual(result.matchedPatternIds, ['pattern-id']);
  assert.deepEqual(result.triggers[0], { term: 'örnek', category: 'other', weight: 1 });
  assert.equal(await classifier.modelVersion(), 'stub-test');
  active = 'published';
  assert.equal(await classifier.modelVersion(), active);
});
for (const [sender, status, code] of [
  ['UNAVAILABLE', 503, 'ML_UNAVAILABLE'], ['DEADLINE_EXCEEDED', 504, 'ML_TIMEOUT'],
  ['INVALID_ARGUMENT', 400, 'VALIDATION_ERROR'], ['INTERNAL', 502, 'ML_BAD_RESPONSE'],
  ['invalid', 502, 'ML_BAD_RESPONSE'],
]) {
  test('maps classifier outcome ' + sender, async () => {
    await assert.rejects(classifier.classifyMessage({ ...input, sender }), { status, code });
  });
}

test('a connected service that stays silent until the deadline is a 504', async () => {
  await assert.rejects(classifier.classifyMessage({ ...input, sender: 'silent' }), { status: 504, code: 'ML_TIMEOUT' });
});

test('no connection by the deadline is a 503, as with a stopped container', async () => {
  // Accepts TCP but never speaks HTTP/2: the channel stays in CONNECTING.
  const sockets = new Set();
  const blackHole = net.createServer((socket) => { sockets.add(socket); socket.on('error', () => {}); });
  blackHole.listen(0, '127.0.0.1');
  await once(blackHole, 'listening');
  const unreachable = createClassifierClient({
    address: '127.0.0.1:' + blackHole.address().port, logger: createMemoryLogger().logger, catalog: {},
  });
  try {
    await assert.rejects(unreachable.classifyMessage(input), { status: 503, code: 'ML_UNAVAILABLE' });
  } finally {
    unreachable.close();
    for (const socket of sockets) socket.destroy();
    blackHole.close();
  }
});
