// Gerçek MongoDB'ye karşı entegrasyon testleri. TEST_MONGO_URI yoksa atlanır.
// Adresteki veritabanının users, family_groups, notifications ve notification_templates
// koleksiyonları test başında ve sonunda boşaltılır: fraudshield'i VERMEYİN.
//
//   TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/fraudshield_k3_test?authSource=admin" npm test -w services/notification
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import pino from 'pino';
import { COLLECTIONS, connectDatabase } from '../src/db.js';
import { createDelivery } from '../src/delivery.js';
import { createNotifier } from '../src/notifier.js';
import { createRepository } from '../src/repository.js';
import { TEMPLATES } from './helpers/memory-repository.js';

const uri = process.env.TEST_MONGO_URI;
const skip = !uri && 'TEST_MONGO_URI tanımlı değil';
const config = { mailFrom: 'test <no-reply@fraudshield.local>', frontendBaseUrl: 'http://localhost:5173', retryIntervalMs: 30_000 };

const oid = (n) => new ObjectId(`6650a0000000000000000${String(n).padStart(3, '0')}`);
const PROTECTED = oid(1);
const GUARDIAN = oid(2);
const OTHER = oid(3);
const TOKEN = 'c'.repeat(64);

let client;
let db;
let repository;

async function clean() {
  await Promise.all(Object.values(COLLECTIONS).map((name) => db.collection(name).deleteMany({})));
}

before(async () => {
  if (skip) return;
  assert.doesNotMatch(new URL(uri).pathname, /^\/fraudshield$/, 'testler asıl veritabanında çalıştırılmaz');
  ({ client, db } = await connectDatabase(uri));
  repository = createRepository(db);
});

after(async () => {
  if (skip) return;
  await clean();
  await client.close();
});

beforeEach(async () => {
  if (skip) return;
  await clean();
  const now = new Date();
  // Kişi 4'ün users doğrulayıcısının zorunlu alanları (passwordHash bcrypt biçiminde, uydurma).
  const user = (_id, fullName, email, notifications) => ({
    _id, fullName, email, role: 'user', passwordHash: '$2b$10$' + 'a'.repeat(53),
    preferences: { notifications, shareMessageText: false }, createdAt: now,
  });
  await db.collection(COLLECTIONS.users).insertMany([
    user(PROTECTED, 'Ayşe Demir', 'ayse.demo@example.com', { email: true, inApp: true }),
    user(GUARDIAN, 'Mehmet Demir', 'mehmet.demo@example.com', { email: true, inApp: true }),
    user(OTHER, 'Zeynep Kaya', 'zeynep.demo@example.com', { email: false, inApp: true }),
  ]);
  await db.collection(COLLECTIONS.familyGroups).insertMany([
    {
      _id: oid(21), name: 'Demir Ailesi', ownerId: PROTECTED, createdAt: now,
      members: [{ userId: PROTECTED, role: 'protected', joinedAt: now }, { userId: GUARDIAN, role: 'guardian', joinedAt: now }],
      invites: [
        { email: 'baska@example.com', token: 'd'.repeat(64), role: 'guardian', expiresAt: new Date('2026-12-30T09:00:00Z'), acceptedAt: null },
        { email: 'zeynep.demo@example.com', token: TOKEN, role: 'guardian', expiresAt: new Date('2026-12-19T09:00:00Z'), acceptedAt: null },
      ],
    },
    // Aynı guardian ikinci grupta da: bir kez sayılır. OTHER burada protected değil, guardian.
    {
      _id: oid(22), name: 'Komşular', ownerId: PROTECTED, createdAt: now,
      members: [{ userId: PROTECTED, role: 'protected', joinedAt: now }, { userId: GUARDIAN, role: 'guardian', joinedAt: now }, { userId: OTHER, role: 'guardian', joinedAt: now }],
    },
  ]);
  await db.collection(COLLECTIONS.templates).insertMany(TEMPLATES.map((t) => ({ ...t, updatedAt: now })));
});

test('benzersiz dedupeKey ve kısmi nextAttemptAt indeksleri var', { skip }, async () => {
  const indexes = await db.collection(COLLECTIONS.notifications).indexes();
  assert.ok(indexes.find((i) => i.name === 'dedupeKey_1')?.unique);
  assert.deepEqual(indexes.find((i) => i.name === 'nextAttemptAt_1_queued')?.partialFilterExpression, { status: 'queued' });
});

test('findGuardiansOf iki gruptaki guardian\'ı bir kez döner; findInvite yalnız token\'ın davetini okur', { skip }, async () => {
  const guardians = await repository.findGuardiansOf(PROTECTED.toHexString());
  assert.deepEqual(guardians.map((g) => g.id), [GUARDIAN.toHexString(), OTHER.toHexString()]);
  assert.deepEqual(await repository.findGuardiansOf(GUARDIAN.toHexString()), []);
  assert.deepEqual(await repository.findInvite(oid(21).toHexString(), TOKEN), {
    groupName: 'Demir Ailesi', expiresAt: new Date('2026-12-19T09:00:00Z'),
  });
  assert.equal(await repository.findUserByEmail('ZEYNEP.demo@example.com').then((u) => u.id), OTHER.toHexString());
});

test('aynı olay için eşzamanlı 10 istek tek kayıt bırakır', { skip }, async () => {
  const doc = {
    userId: GUARDIAN.toHexString(), eventType: 'HIGH_RISK_DETECTED', channel: 'in_app', payload: {},
    title: 't', body: 'b', dedupeKey: 'HIGH_RISK_DETECTED:x:y:in_app', status: 'sent', attempts: 0,
    nextAttemptAt: null, lastError: null, readAt: null, sentAt: new Date(), createdAt: new Date(),
  };
  const results = await Promise.all(Array.from({ length: 10 }, () => repository.insertNotificationOnce(doc)));
  assert.equal(new Set(results.map((r) => r.id)).size, 1);
  assert.equal(results.filter((r) => r.inserted).length, 1);
  assert.equal(await db.collection(COLLECTIONS.notifications).countDocuments(), 1);
  const stored = await db.collection(COLLECTIONS.notifications).findOne();
  assert.ok(stored.userId instanceof ObjectId, 'userId ObjectId olarak yazılır');
});

test('insertNotificationOnce saklanan kaydın durumunu döner: tekrar gelen olayda eski failed kalır', { skip }, async () => {
  const base = {
    userId: GUARDIAN.toHexString(), eventType: 'HIGH_RISK_DETECTED', channel: 'email', payload: {},
    dedupeKey: 'HIGH_RISK_DETECTED:m:g:email', attempts: 0, readAt: null, createdAt: new Date(),
  };
  const first = await repository.insertNotificationOnce({
    ...base, status: 'failed', sentAt: null, nextAttemptAt: null, lastError: 'şablon: şablon bulunamadı',
  });
  assert.deepEqual([first.inserted, first.status], [true, 'failed']);
  const again = await repository.insertNotificationOnce({
    ...base, title: 't', body: 'b', status: 'queued', sentAt: null, nextAttemptAt: new Date(), lastError: null,
  });
  assert.deepEqual([again.id, again.inserted, again.status], [first.id, false, 'failed']);
});

test('akış: kayıtlar, e-posta gönderimi, yeniden deneme kilidi ve okundu işareti gerçek veritabanında', { skip }, async () => {
  let clock = new Date('2026-12-12T10:00:00Z');
  const now = () => new Date(clock);
  const sent = [];
  let failures = 1;
  const transport = {
    async sendMail(message) {
      if (failures-- > 0) throw new Error('SMTP kapalı');
      sent.push(message);
      return { messageId: '<1@test>' };
    },
  };
  const logger = pino({ level: 'silent' });
  const delivery = createDelivery({ repository, transport, logger, config, now });
  const notifier = createNotifier({ repository, delivery, logger, config, now });

  const event = {
    eventType: 'HIGH_RISK_DETECTED', userId: PROTECTED.toHexString(),
    payload: { messageId: oid(51).toHexString(), riskScore: 88, riskLevel: 'high', label: 'fraud' },
  };
  const result = await notifier.handleEvent(event, { requestId: 'r-1' });
  assert.equal(result.recipientCount, 2);
  assert.equal(result.notificationIds.length, 3); // guardian: email + in_app; OTHER: yalnız in_app
  await result.deliver();

  const again = await notifier.handleEvent(event, { requestId: 'r-2' });
  assert.deepEqual(again.notificationIds, result.notificationIds);

  const notifications = db.collection(COLLECTIONS.notifications);
  const email = () => notifications.findOne({ channel: 'email' });
  assert.equal((await email()).status, 'queued');
  assert.equal((await email()).attempts, 1);

  clock = new Date('2026-12-12T10:01:00Z');
  const [a, b] = await Promise.all([delivery.runDueRetries(), delivery.runDueRetries()]);
  assert.equal(a + b, 1, 'kayıt bir kez alınır');
  assert.equal((await email()).status, 'sent');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'mehmet.demo@example.com');

  const inApp = await notifications.findOne({ channel: 'in_app', userId: GUARDIAN });
  const read = await repository.markRead(inApp._id.toHexString(), GUARDIAN.toHexString(), clock);
  assert.deepEqual(read.readAt, clock);
  assert.equal(await repository.markRead(inApp._id.toHexString(), OTHER.toHexString(), clock), null);
  assert.equal(await repository.markAllRead(OTHER.toHexString(), clock), 1);
});

test('sorgu girdileri işleç olamaz: kimlik yalnız 24 hex metin, metin alanları $eq ile', { skip }, async () => {
  for (const bad of [{ $ne: null }, { $gt: '' }, '6650a000000000000000000Z', 42]) {
    await assert.rejects(repository.findUserById(bad), TypeError);
    await assert.rejects(repository.markAllRead(bad, new Date()), TypeError);
  }
  assert.equal(await repository.findUserByEmail({ $ne: null }), null);
  assert.equal(await repository.findTemplate({ $ne: null }, 'email'), null);
  const invite = await repository.findInvite(oid(31).toHexString(), { $ne: null });
  assert.ok(invite === null || invite.expiresAt === null, 'token nesnesi hiçbir davetle eşleşmez');
});
