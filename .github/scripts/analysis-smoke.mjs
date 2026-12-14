// Run inside the gateway container of a disposable Compose stack.
import assert from 'node:assert/strict';
import { MongoClient, ObjectId } from 'mongodb';
import { signAccessToken } from './src/lib/tokens.js';

// Test hazırlığı (roles) ve doğrulama (audit_logs) admin bağlantısıyla yapılır: gateway_rw roles'a
// yazamaz ve audit_logs'u okuyamaz (K4-11, docs/nosql/authz.md). Gateway'in kendisi yine dar yetkiyle çalışır.
const mongo = new MongoClient(process.env.SMOKE_MONGO_URI ?? process.env.MONGO_URI);
const userId = new ObjectId();
const url = 'https://guvenli-giris.example/dogrula';

try {
  const db = mongo.db();
  await db.collection('roles').updateOne(
    { name: 'user' },
    { $addToSet: { permissions: 'messages:analyze' }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  const token = signAccessToken({ sub: userId.toHexString(), role: 'user' }, process.env.JWT_SECRET);
  const response = await fetch('http://127.0.0.1:8080/api/v1/messages/analyze', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Bağlantıyı kontrol edin: ' + url, channel: 'sms' }),
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, result.code ?? 'analysis failed');
  assert.equal(result.modelVersion, 'stub-0.1');
  assert.equal(result.riskLevel, 'high');
  assert.deepEqual(result.links, [{ url, verdict: 'malicious', source: 'safe_browsing' }]);
  assert.deepEqual(result.steps.map(({ name }) => name), ['classify', 'link_check', 'persist', 'notify']);

  const messageId = new ObjectId(result.id);
  const [message, analysis, audit] = await Promise.all([
    db.collection('messages').findOne({ _id: messageId, userId }),
    db.collection('analysis_results').findOne({ messageId, userId }),
    db.collection('audit_logs').findOne({ actorId: userId, action: 'messages.analyze', requestId: response.headers.get('x-request-id') }),
  ]);
  assert.equal(message?.sender, null);
  assert.deepEqual(message?.links, result.links);
  assert.deepEqual(analysis?.steps, result.steps);
  assert.equal(analysis?.familyNotified, result.familyNotified);
  assert.equal(audit?.resource?.id, result.id);
  console.log('Compose analysis: gRPC, mock link verdict, and three MongoDB writes verified.');
} finally {
  await mongo.close();
}
