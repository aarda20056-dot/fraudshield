import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as grpc from '@grpc/grpc-js';
import dbModels from '@fraudshield/db-models';
import request from 'supertest';
import { ClassifierService, createClassifierClient } from '../src/clients/classifierClient.js';
import { createLinkCheckClient } from '../src/clients/linkCheckClient.js';
import { createRiskNotifier } from '../src/clients/notificationClient.js';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { createMongoStore } from '../src/data/mongoStore.js';
import { createAnalyzer, extractUrls } from '../src/modules/messages/analysis.js';
import { bearer, buildApp, createMemoryLogger } from './helpers.js';
import { TEST_MONGO_URI, openTestDatabase } from './mongo.js';

const server = new grpc.Server();
const url = 'https://example.org/ödül';
let classifier;
before(async () => {
  server.addService(ClassifierService.service, {
    classifyMessage(call, callback) {
      if (call.request.text === 'offline') return callback({ code: grpc.status.UNAVAILABLE });
      callback(null, {
        label: 'LABEL_NORMAL', risk_score: 12, model_version: 'stub',
        probabilities: { normal: 0.9, fraud: 0.1, advertisement: 0 },
        triggers: [
          { term: 'a', category: 'first', weight: 0.1 },
          { term: 'b', category: 'second', weight: 0.9 },
        ],
      });
    },
  });
  const port = await new Promise((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, value) => {
      if (err) reject(err);
      else resolve(value);
    });
  });
  classifier = createClassifierClient({
    address: '127.0.0.1:' + port, logger: createMemoryLogger().logger, catalog: { patternId: () => null },
  });
});
after(() => {
  classifier?.close();
  server.forceShutdown();
});

async function run({ text = url, sender, high = 70, reported = false, recipients = 1, linksDown, verdict = 'malicious', database, statsFail, recordStats } = {}) {
  const writes = [];
  const requests = [];
  const stats = [];
  const store = database ? createMongoStore(database) : createMemoryStore();
  const db = database ?? {
    collection: () => ({
      findOne: async () => reported,
      insertOne: async (doc) => writes.push(doc),
      updateOne: async (_, patch) => writes.push(patch.$set),
    }),
  };
  const baseUrl = 'https://internal.example';
  const linkCheck = createLinkCheckClient({
    baseUrl,
    fetch: async (_, init) => {
      requests.push(init);
      if (linksDown) throw new Error('offline');
      const results = JSON.parse(init.body).urls.map((url) => ({ url, verdict, source: 'blacklist' }));
      return Response.json({ results });
    },
  });
  const notify = createRiskNotifier(baseUrl, async (_, init) => {
    requests.push(init);
    if (recipients === null) throw new Error('offline');
    return Response.json({ notificationIds: [], recipientCount: recipients });
  });
  const analyze = createAnalyzer({
    db, store, classifier, linkCheck, notify,
    catalog: { thresholds: async () => ({ medium: 40, high }) },
    recordAnalysisStats: recordStats ?? (async (entry) => {
      if (statsFail) throw new Error('statistics unavailable');
      stats.push(entry);
    }),
  });
  const response = await request(buildApp({ analyze, store })).post('/api/v1/messages/analyze')
    .set(bearer('user')).send({ text, sender, channel: 'sms' });
  return { response, body: response.body, requests, writes, stats, store };
}

test('analysis passes its computed category and risk to the real statistics recorder', async () => {
  const updates = [];
  const events = [];
  const db = { collection(name) {
    if (name === 'daily_stats') return { updateOne: async (...args) => updates.push(args) };
    assert.equal(name, 'risk_events');
    return { insertOne: async (doc) => events.push(doc) };
  } };
  const { response } = await run({ recordStats: dbModels.createStatsRecorder(db) });
  assert.equal(response.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(updates[0][1].$inc['totals.count'], 1);
  assert.equal(updates[0][1].$inc['totals.riskScoreSum'], 70);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].meta, { label: 'normal', riskLevel: 'high', channel: 'sms', category: 'second' });
  assert.equal(events[0].riskScore, 70);
});

test('statistics failure preserves the recorded analysis response', async () => {
  const { response, writes, store } = await run({ statsFail: true });
  assert.equal(response.status, 200);
  assert.equal(writes.length, 3);
  assert.equal((await store.auditLogs.list()).length, 1);
});

test('high risk records ordered steps and forwards only the notification payload', async () => {
  const { body, requests, response, writes, stats, store } = await run({ sender: '+905551112233' });
  assert.equal(response.status, 200);
  assert.equal(body.riskScore, 70);
  assert.equal(body.label, 'normal');
  assert.equal(body.familyNotified, true);
  assert.deepEqual(body.steps.map((s) => s.name), ['classify', 'link_check', 'reported_number', 'persist', 'notify']);
  assert.equal(writes[0].countryCode, 'TR');
  assert.equal(writes[1].probabilities.normal, 0.9);
  assert.deepEqual(writes[2].steps, body.steps);
  assert.equal(stats[0].category, 'second');
  assert.equal((await store.auditLogs.list()).length, 1);
  for (const req of requests) assert.equal(req.headers['X-Request-Id'], response.headers['x-request-id']);
  assert.deepEqual(JSON.parse(requests[1].body).payload, {
    messageId: body.id, label: 'normal', riskScore: 70, riskLevel: 'high',
  });
});

test('unavailable ML stops before any writes or HTTP requests', async () => {
  const { response, body, writes, stats, store, requests } = await run({ text: 'offline' });
  assert.equal(response.status, 503);
  assert.equal(body.code, 'ML_UNAVAILABLE');
  assert.deepEqual([...writes, ...stats, ...requests, ...await store.auditLogs.list()], []);
});

test('missing link service gives unknown and preserves model score', async () => {
  const { body } = await run({ linksDown: true });
  assert.deepEqual(body.links, [{ url, verdict: 'unknown', source: null }]);
  assert.equal(body.riskScore, 12);
});

test('malicious link applies the configured high threshold', async () => {
  const { body } = await run({ high: 83 });
  assert.equal(body.riskScore, 83);
  assert.equal(body.riskLevel, 'high');
});

test('address rules raise the risk of an address that no list knows', async () => {
  const cases = [
    ['Buraya bak: https://guidebook.mostbet.com/tr/', 70, 'high', /Bahis/],
    ['Buraya bak: hxxp://ziraatbank-giris[.]example', 70, 'high', /Ziraat Bankası/],
    ['Buraya bak: http://garantibbva.com.tr@giris-onay.example/', 70, 'high', /giris-onay\.example/],
    ['Buraya bak: hxxp://a[.]example', 40, 'medium', /bozuk yazılmış/],
    ['Buraya bak: https://bit.ly/3abcXYZ', 40, 'medium', /Kısaltılmış/],
  ];
  for (const [text, riskScore, riskLevel, warning] of cases) {
    const { body, writes } = await run({ text, verdict: 'clean' });
    assert.equal(body.riskScore, riskScore, text);
    assert.equal(body.riskLevel, riskLevel, text);
    assert.equal(body.links[0].verdict, 'clean');
    assert.match(body.links[0].warning, warning);
    assert.deepEqual(writes[0].links, body.links);
  }
});

test('address rules still work when the link service is down, and never add a field to a plain address', async () => {
  const down = await run({ text: 'https://mostbet.example', linksDown: true });
  assert.equal(down.body.riskLevel, 'high');
  assert.equal(down.body.links[0].verdict, 'unknown');
  const plain = await run({ text: 'https://www.turkiye.gov.tr', verdict: 'clean' });
  assert.deepEqual(plain.body.links, [{ url: 'https://www.turkiye.gov.tr', verdict: 'clean', source: 'blacklist' }]);
  assert.equal(plain.body.riskScore, 12);
});

for (const recipients of [null, 0]) {
  test('notification failure or no recipients keeps the result: ' + recipients, async () => {
    const { body, writes } = await run({ recipients });
    assert.equal(body.familyNotified, false);
    assert.equal(writes[2].familyNotified, false);
  });
}

test('reported number only adds a recommendation', async () => {
  const { body } = await run({ text: 'Merhaba', sender: '+905551112233', reported: true });
  assert.equal(body.riskScore, 12);
  assert.equal(body.riskLevel, 'low');
  assert.match(body.recommendations.at(-1), /ihbar/);
  assert.deepEqual(body.steps.map((s) => s.name), ['classify', 'reported_number', 'persist']);
});

test('extracts ten distinct links and skips email addresses', () => {
  const urls = Array.from({ length: 11 }, (_, i) => 'https://example.org/' + i);
  assert.deepEqual(extractUrls(['a@example.org', urls[0], ...urls].join(' ')), urls.slice(0, 10));
});

test('finds addresses written without a scheme', () => {
  const cases = {
    'Gonderiniz icin ptt-kargo.xyz/ode adresine girin': ['http://ptt-kargo.xyz/ode'],
    'Hemen kargo-takip.com adresine girin.': ['http://kargo-takip.com'],
    'www.turkiye.gov.tr': ['http://www.turkiye.gov.tr'],
    'Belge: bit.ly/3abcXYZ': ['http://bit.ly/3abcXYZ'],
    'KARGO-TAKIP.COM/ODEME': ['http://KARGO-TAKIP.COM/ODEME'],
    'http://a.example/x ve b.example/y': ['http://a.example/x', 'http://b.example/y'],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(extractUrls(text), expected, text);
});

test('drops a Turkish suffix after the apostrophe but keeps a real apostrophe', () => {
  const cases = {
    "http://a.example/odeme'den girin": 'http://a.example/odeme',
    'http://a.example/odeme’ye girin': 'http://a.example/odeme',
    "http://a.example'a girin": 'http://a.example',
    "a.example/odeme'den, hemen": 'http://a.example/odeme',
    "http://a.example/McDonald's": "http://a.example/McDonald's",
    "http://a.example/o'reilly/kitap": "http://a.example/o'reilly/kitap",
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(extractUrls(text), [expected], text);
});

test('keeps the real destination after an "@"', () => {
  const cases = {
    'Girin: http://garantibbva.com.tr@giris-onay.example/ hemen': 'http://garantibbva.com.tr@giris-onay.example/',
    "http://www.a.example%2fgiris@b.example/x'e girin.": 'http://www.a.example%2fgiris@b.example/x',
    'http://a.example:80@192.0.2.1/x': 'http://a.example:80@192.0.2.1/x',
    'http://a.example/yol@b.example': 'http://a.example/yol@b.example',
    'http://a.example @ali': 'http://a.example',
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(extractUrls(text), [expected], text);
});

test('ordinary text is not taken for an address', () => {
  for (const text of [
    'Tamam.Geliyorum', 'Eve geldim.Ne zaman ararsin', 'Is bitti.Ve sonra konustuk', 'Toplanti 12.30 da',
    '899,00 TL. Son odeme 31.12.2026', 'Tutar 1.250,00 TL', 'kisi@ornek.com adresine yazin', 'ftp://a.example/x',
    'belge.pdf ektedir', 'IP 192.168.1.1',
  ]) assert.deepEqual(extractUrls(text), [], text);
});

test('Mongo validators accept missing sender and completed steps', { skip: !TEST_MONGO_URI }, async () => {
  const database = await openTestDatabase();
  try {
    const { body, response } = await run({ database: database.db });
    assert.equal(response.status, 200);
    const message = await database.db.collection('messages').findOne({});
    assert.equal(message.sender, null);
    const result = await database.db.collection('analysis_results').findOne({ messageId: message._id });
    assert.deepEqual(result.steps, body.steps);
    assert.equal(result.familyNotified, true);
    assert.equal(await database.db.collection('audit_logs').countDocuments(), 1);
  } finally {
    await database.close();
  }
});


test('one analysis records its message, result, statistics and audit event in MongoDB', { skip: !TEST_MONGO_URI }, async () => {
  const database = await openTestDatabase();
  try {
    const db = database.db;
    const { response, body } = await run({ database: db, recordStats: dbModels.createStatsRecorder(db) });
    assert.equal(response.status, 200);
    const { ObjectId } = await import('mongodb');
    const messageId = new ObjectId(body.id);
    assert.equal(await db.collection('messages').countDocuments({ _id: messageId }), 1);
    assert.equal(await db.collection('analysis_results').countDocuments({ messageId }), 1);
    const stats = await db.collection('daily_stats').findOne({});
    assert.equal(stats?.totals?.count, 1);
    assert.equal(await db.collection('risk_events').countDocuments({}), 1);
    const audit = await db.collection('audit_logs').findOne({ action: 'messages.analyze', 'resource.id': body.id });
    assert.ok(audit, 'audit event identifies the analyzed message');
    assert.equal(audit.resource.type, 'message');
    assert.ok(audit.requestId, 'audit event includes the request ID');
    assert.equal(await db.collection('audit_logs').countDocuments({}), 1);
  } finally {
    await database.close();
  }
});
