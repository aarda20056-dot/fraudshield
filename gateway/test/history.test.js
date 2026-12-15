import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import { createHistory } from '../src/modules/messages/history.js';
import request from 'supertest';
import { bearer, buildApp, USER_ID } from './helpers.js';
import { openTestDatabase, TEST_MONGO_URI } from './mongo.js';

test('history filters, pagination and ownership against MongoDB', { skip: !TEST_MONGO_URI }, async () => {
  const { db, close } = await openTestDatabase();
  const owner = new ObjectId(USER_ID);
  const other = new ObjectId();
  const first = new ObjectId();
  const second = new ObjectId();
  const analysis = { label: 'fraud', riskScore: 75, riskLevel: 'high', modelVersion: 'v1' };
  try {
    await db.collection('messages').insertMany([
      { _id: first, userId: owner, text: 'Şifrenizi girin .+', sender: 'bank', channel: 'sms', analysis, links: [], createdAt: new Date('2026-12-01T20:59:59Z') },
      { _id: second, userId: owner, text: 'başka mesaj', sender: null, channel: 'sms', analysis, links: [], createdAt: new Date('2026-12-02T09:00:00Z') },
      { userId: other, text: 'Şifrenizi girin .+', sender: 'bank', channel: 'sms', analysis, links: [], createdAt: new Date('2026-12-01T20:59:59Z') },
    ]);
    await db.collection('analysis_results').insertOne({ messageId: first, userId: owner, ...analysis, probabilities: { normal: 0, advertisement: 0, fraud: 1 }, triggers: [], recommendations: [], familyNotified: false, steps: [], createdAt: new Date('2026-12-01T20:59:59Z') });
    const history = createHistory(db);
    const app = buildApp({ history });
    const filters = { page: 1, limit: 10, label: 'fraud', riskLevel: 'high', from: '2026-12-01', to: '2026-12-01', q: '.+' };
    const list = await history.list(owner.toHexString(), filters);
    assert.equal(list.total, 1);
    assert.equal(list.items[0].id, first.toHexString());
    assert.equal((await history.get(owner.toHexString(), first.toHexString())).id, first.toHexString());
    await assert.rejects(history.get(other.toHexString(), first.toHexString()), { status: 404 });
    const page = await history.list(owner.toHexString(), { page: 2, limit: 1 });
    assert.equal(page.total, 2);
    assert.equal(page.items[0].id, first.toHexString());
    const httpList = await request(app).get('/api/v1/messages?from=2026-12-01&to=2026-12-01').set(bearer('user'));
    assert.equal(httpList.status, 200);
    assert.equal(httpList.body.total, 1);
    const httpDetail = await request(app).get(`/api/v1/messages/${first}`).set(bearer('user'));
    assert.equal(httpDetail.status, 200);
    assert.equal(httpDetail.body.id, first.toHexString());
    const otherMessage = await db.collection('messages').findOne({ userId: other });
    assert.equal((await request(app).get(`/api/v1/messages/${otherMessage._id}`).set(bearer('user'))).status, 404);

    const submit = (messageId, body) => request(app)
      .post(`/api/v1/messages/${messageId}/feedback`).set(bearer('user')).send(body);
    assert.equal((await submit(otherMessage._id, { isCorrect: true })).status, 404);
    const responses = await Promise.all([
      submit(first, { isCorrect: false, suggestedLabel: 'normal' }),
      submit(first, { isCorrect: true }),
    ]);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
    assert.equal(responses[0].body.id, responses[1].body.id);
    assert.equal('messageText' in responses[0].body, false);
    const feedback = db.collection('user_feedback');
    assert.equal(await feedback.countDocuments({ messageId: first }), 1);
    const saved = await feedback.findOne({ messageId: first });
    assert.equal(saved.messageText, 'Şifrenizi girin .+');
    await feedback.updateOne({ _id: saved._id }, { $set: { status: 'approved' } });
    const conflict = await submit(first, { isCorrect: false, suggestedLabel: 'fraud' });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'FEEDBACK_ALREADY_REVIEWED');
    assert.equal((await feedback.findOne({ _id: saved._id })).suggestedLabel, saved.suggestedLabel);
  } finally {
    await close();
  }
});

test('history: from and to are Istanbul days, q also searches the sender', { skip: !TEST_MONGO_URI }, async () => {
  const { db, close } = await openTestDatabase();
  const owner = new ObjectId(USER_ID);
  const analysis = { label: 'normal', riskScore: 5, riskLevel: 'low', modelVersion: 'v1' };
  const message = (text, sender, createdAt) => ({
    userId: owner, text, sender, channel: 'sms', analysis, links: [], createdAt: new Date(createdAt),
  });
  try {
    await db.collection('messages').insertMany([
      message('önceki gün', 'BANKA', '2026-11-30T20:59:59.999Z'), // 30 November 23:59 in Istanbul
      message('gün başı', null, '2026-11-30T21:00:00Z'), // 1 December 00:00
      message('gün sonu', 'KARGO', '2026-12-01T20:59:59.999Z'), // 1 December 23:59
      message('sonraki gün', null, '2026-12-01T21:00:00Z'), // 2 December 00:00
    ]);
    const history = createHistory(db);
    const texts = async (filters) =>
      (await history.list(USER_ID, { page: 1, limit: 10, ...filters })).items.map(({ textPreview }) => textPreview);

    assert.deepEqual(await texts({ from: '2026-12-01', to: '2026-12-01' }), ['gün sonu', 'gün başı']);
    assert.deepEqual(await texts({ from: '2026-12-02' }), ['sonraki gün']);
    assert.deepEqual(await texts({ to: '2026-11-30' }), ['önceki gün']);
    assert.deepEqual(await texts({ q: 'kargo' }), ['gün sonu']);
    assert.deepEqual(await texts({ q: 'gün', from: '2026-12-02' }), ['sonraki gün']);
  } finally {
    await close();
  }
});
