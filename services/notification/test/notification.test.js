// İskelet testleri: gerçek HTTP; e-posta taşıyıcısı sahte (gönderilen iletiler dizide toplanır).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { createApp, STUB_NOTIFICATION_ID } from '../src/app.js';
import { validateNotificationRequest } from '../src/events.js';

const sent = [];
let failNextMail = false;
const transport = {
  async sendMail(mail) {
    if (failNextMail) {
      failNextMail = false;
      throw new Error('connect ECONNREFUSED mailpit:1025');
    }
    sent.push(mail);
    return { messageId: '<test@fraudshield.local>' };
  },
};

let server;
let baseUrl;

before(async () => {
  const { app } = createApp({ logger: pino({ level: 'silent' }), transport });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  sent.length = 0;
});

const post = (body, raw = false) =>
  fetch(`${baseUrl}/internal/notifications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c' },
    body: raw ? body : JSON.stringify(body),
  });

const highRisk = {
  eventType: 'HIGH_RISK_DETECTED',
  userId: '6650a0000000000000000001',
  payload: { messageId: '6650a0000000000000000051', riskScore: 92, riskLevel: 'high', label: 'fraud' },
};
const familyInvite = {
  eventType: 'FAMILY_INVITE',
  userId: '6650a0000000000000000001',
  payload: { groupId: '6650a0000000000000000021', email: 'mehmet.demo@example.com', token: 'a'.repeat(64) },
};
const complaintStatus = {
  eventType: 'COMPLAINT_STATUS_CHANGED',
  userId: '6650a0000000000000000001',
  payload: { complaintId: '6650a0000000000000000121', complaintNo: 'CMP-2026-7K2Q9XHB', status: 'in_review' },
};

test('GET /health servis adını döner', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', service: 'notification' });
});

test('geçerli HIGH_RISK_DETECTED 202 ve {notificationIds[], recipientCount} döner', async () => {
  const res = await post(highRisk);
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { notificationIds: [STUB_NOTIFICATION_ID], recipientCount: 1 });
});

test('üç olay türü de kabul edilir', async () => {
  for (const body of [highRisk, familyInvite, complaintStatus]) {
    const res = await post(body);
    assert.equal(res.status, 202, body.eventType);
  }
});

test('Türkçe karakterli konuyla deneme e-postası gönderilir', async () => {
  await post(highRisk);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /Dolandırıcılık Kalkanı/);
  assert.match(sent[0].subject, /şüpheli/);
  assert.ok(sent[0].text && sent[0].html, 'düz metin ve html gövde');
});

test('e-posta gönderilemese de yanıt 202 kalır', async () => {
  failNextMail = true;
  const res = await post(highRisk);
  assert.equal(res.status, 202);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 0);
});

test('geçersiz eventType 400 ve ortak hata gövdesi döner', async () => {
  const res = await post({ ...highRisk, eventType: 'SOMETHING_ELSE' });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.code, 'VALIDATION_ERROR');
  assert.equal(body.requestId, '2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c');
  assert.deepEqual(body.details.issues.map((i) => i.path), ['eventType']);
  assert.equal(sent.length, 0);
});

test('eksik userId, eksik payload alanı ve bilinmeyen alan 400 döner', async () => {
  const withoutUser = { ...highRisk };
  delete withoutUser.userId;
  assert.equal((await post(withoutUser)).status, 400);
  assert.equal((await post({ ...highRisk, payload: { messageId: highRisk.payload.messageId } })).status, 400);
  assert.equal((await post({ ...highRisk, extra: true })).status, 400);
});

test('payload mesaj metni gibi fazladan alan taşıyamaz', async () => {
  const res = await post({ ...highRisk, payload: { ...highRisk.payload, messageText: 'Şifrenizi giriniz' } });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.deepEqual(body.details.issues, [{ path: 'payload.messageText', message: 'bilinmeyen alan' }]);
});

test('bozuk JSON 400 VALIDATION_ERROR döner', async () => {
  const res = await post('{not json', true);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, 'VALIDATION_ERROR');
});

test('validateNotificationRequest geçerli gövdede boş dizi döner', () => {
  assert.deepEqual(validateNotificationRequest(highRisk), []);
  assert.deepEqual(validateNotificationRequest(familyInvite), []);
  assert.deepEqual(validateNotificationRequest(complaintStatus), []);
  assert.equal(validateNotificationRequest(null).length, 1);
});
