// Gerçek MongoDB ile testler. TEST_MONGO_URI yoksa atlanır (diğer servislerle aynı kural).
//   TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w packages/db-models
// Her koşu geçici bir veritabanı açar (fs_dbmodels_test_<rastgele>), init betiğinin koleksiyon,
// doğrulayıcı ve indekslerini kurar ve sonunda veritabanını siler. Asıl fraudshield veritabanına dokunmaz.
// EVIDENCE_DIR verilirse gömülü yapıların findOne() çıktıları oraya JSON olarak yazılır.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { connect, disconnect, models, mongoose, recordAnalysisStats, createStatsRecorder } = require('../index.js');
const { applyInitScript } = require('../scripts/init-schema.js');

const URI = process.env.TEST_MONGO_URI;
const DB_NAME = `fs_dbmodels_test_${crypto.randomBytes(4).toString('hex')}`;
const quiet = { info() {}, warn() {}, error() {} };
const hex = (n) => crypto.randomBytes(n / 2).toString('hex');

let db;
const evidence = {};

/** Koleksiyonların adı, türü, seçenekleri ve indeksleri: modellerin bir şey açıp açmadığını görmek için. */
async function snapshot() {
  const infos = await db.listCollections({}, { nameOnly: false }).toArray();
  const out = {};
  for (const info of infos.sort((a, b) => a.name.localeCompare(b.name))) {
    if (info.name.startsWith('system.')) { out[info.name] = info.type; continue; }
    const indexes = await db.collection(info.name).indexes();
    out[info.name] = { type: info.type, options: info.options, indexes: indexes.map((i) => i.name).sort() };
  }
  return JSON.parse(JSON.stringify(out));
}

const raw = (collection, filter) => db.collection(collection).findOne(filter);

test('MongoDB ile', { skip: !URI && 'TEST_MONGO_URI verilmedi' }, async (t) => {
  await connect(URI, { logger: quiet, appName: 'db-models-test', mongooseOptions: { dbName: DB_NAME } });
  db = mongoose.connection.db;
  await applyInitScript(db);
  t.after(async () => {
    await db.dropDatabase();
    await disconnect();
  });

  await t.test('modeller bağlanınca yeni koleksiyon ya da indeks açılmıyor', async () => {
    const before = await snapshot();
    assert.equal(Object.keys(before).filter((n) => !n.startsWith('system.')).length, 24);
    await Promise.all(Object.values(models).map((m) => m.init()));
    await models.User.find({ email: 'yok@example.com' }).lean();
    await models.RiskEvent.countDocuments();
    const after = await snapshot();
    assert.deepEqual(after, before);
    assert.equal(after.risk_events.type, 'timeseries');
  });

  const owner = await models.User.create({ email: 'ayse.demo@example.com', passwordHash: `$2b$10$${'a'.repeat(53)}`, fullName: 'Ayşe Demir' });
  const guardian = await models.User.create({ email: 'mehmet.demo@example.com', passwordHash: `$2b$10$${'b'.repeat(53)}`, fullName: 'Mehmet Demir' });

  await t.test('discriminator: üç kanal tek koleksiyonda, kanala özel alanlar sender\'dan', async () => {
    const analysis = { label: 'fraud', riskScore: 92, riskLevel: 'high', modelVersion: 'v1.0' };
    const sms = await models.SmsMessage.create({ userId: owner._id, sender: '+905550000123', text: 'Hesabınız askıya alındı', analysis });
    const alpha = await models.SmsMessage.create({ userId: owner._id, sender: 'BANKAMIZ', text: 'Kampanya', analysis: { ...analysis, label: 'advertisement', riskScore: 30, riskLevel: 'low' } });
    await models.WhatsappMessage.create({ userId: owner._id, sender: '+905550000456', text: '%40 indirim' });
    await models.EmailMessage.create({ userId: owner._id, sender: 'kargo@hizli-teslimat.test', text: 'Gönderiniz teslim edilemedi', subject: 'Teslimat' });

    const smsRaw = await raw('messages', { _id: sms._id });
    assert.equal(smsRaw.channel, 'sms');
    assert.equal(smsRaw.senderKind, 'phone');
    assert.equal(smsRaw.countryCode, 'TR');
    assert.equal((await raw('messages', { _id: alpha._id })).senderKind, 'alphanumeric');
    assert.equal((await raw('messages', { channel: 'whatsapp' })).countryCode, 'TR');
    assert.equal((await raw('messages', { channel: 'email' })).senderDomain, 'hizli-teslimat.test');

    const all = await models.Message.find({ userId: owner._id }).sort({ _id: 1 });
    assert.deepEqual(all.map((m) => m.constructor.modelName), ['SmsMessage', 'SmsMessage', 'WhatsappMessage', 'EmailMessage']);
    assert.equal(await models.SmsMessage.countDocuments(), 2); // discriminator süzgeci kendiliğinden
    assert.equal(await models.EmailMessage.countDocuments(), 1);
  });

  await t.test('mesaja link ekleme ($push links)', async () => {
    const message = await models.SmsMessage.findOne({ sender: '+905550000123' });
    await models.Message.updateOne({ _id: message._id }, {
      $push: { links: { url: 'http://guvenli-giris.example/dogrula', verdict: 'malicious', source: 'safe_browsing' } },
    });
    await models.Message.updateOne({ _id: message._id }, {
      $push: { links: { url: 'https://hizli-teslimat.test/ode', verdict: 'unknown', source: null } },
    });
    const doc = await raw('messages', { _id: message._id });
    assert.equal(doc.links.length, 2);
    assert.equal(doc.links[1].source, null);
    assert.equal(doc.links[0]._id, undefined); // alt şema _id: false
    evidence.messages = doc;
  });

  let groupId;
  await t.test('aile: üye ekle ve çıkar', async () => {
    const group = await models.FamilyGroup.create({
      name: 'Demir Ailesi', ownerId: owner._id, members: [{ userId: owner._id, role: 'protected' }],
    });
    groupId = group._id;
    await models.FamilyGroup.updateOne({ _id: groupId }, { $push: { members: { userId: guardian._id, role: 'guardian', joinedAt: new Date() } } });
    assert.equal((await raw('family_groups', { _id: groupId })).members.length, 2);
    await models.FamilyGroup.updateOne({ _id: groupId }, { $pull: { members: { userId: guardian._id } } });
    const doc = await raw('family_groups', { _id: groupId });
    assert.deepEqual(doc.members.map((m) => String(m.userId)), [String(owner._id)]);
    // members boş kalamaz: doğrulayıcı (minItems 1) ve model (atLeastOne) ikisi de reddeder.
    await assert.rejects(models.FamilyGroup.create({ name: 'Boş', ownerId: guardian._id, members: [] }), /members/);
  });

  await t.test('aile: davet ekle, token ile kabul et (acceptedAt + üye, arrayFilters)', async () => {
    const token = hex(64);
    await models.FamilyGroup.updateOne({ _id: groupId }, {
      $push: { invites: { email: 'Mehmet.Demo@Example.com', token, role: 'guardian', expiresAt: new Date(Date.now() + 7 * 864e5) } },
    });
    const now = new Date();
    const accepted = await models.FamilyGroup.findOneAndUpdate(
      { 'invites.token': token, 'invites.acceptedAt': null, 'members.userId': { $ne: guardian._id } },
      { $set: { 'invites.$[i].acceptedAt': now }, $push: { members: { userId: guardian._id, role: 'guardian', joinedAt: now } } },
      { arrayFilters: [{ 'i.token': token }], returnDocument: 'after' },
    );
    assert.ok(accepted);
    const doc = await raw('family_groups', { _id: groupId });
    assert.equal(doc.invites[0].acceptedAt.toISOString(), now.toISOString());
    assert.equal(doc.members.length, 2);
    evidence.family_groups = doc;
  });

  await t.test('ihbar: statusHistory kaydı ekleme', async () => {
    const message = await models.SmsMessage.findOne({ sender: '+905550000123' });
    const complaint = await models.Complaint.create({
      userId: owner._id, messageId: message._id, reportedNumber: '+905550000123', category: 'credential-request',
      clientReferenceNo: hex(24), statusHistory: [{ status: 'pending' }],
    });
    await models.Complaint.updateOne({ _id: complaint._id }, {
      $set: { status: 'received', complaintNo: 'CMP-2026-AB12CD34' },
      $push: { statusHistory: { status: 'received', at: new Date(), note: 'CreateComplaint başarılı' } },
    });
    const doc = await raw('complaints', { _id: complaint._id });
    assert.deepEqual(doc.statusHistory.map((s) => s.status), ['pending', 'received']);
    assert.equal(doc.rawSoapEnvelope, null);
    evidence.complaints = doc;
  });

  await t.test('ihbar koleksiyonları: category en çok 64 karakter, veritabanında ve modelde (#96)', async () => {
    const at = new Date();
    const samples = [
      [models.Complaint, () => ({
        userId: owner._id, messageId: new mongoose.Types.ObjectId(), clientReferenceNo: hex(24),
        status: 'pending', statusHistory: [{ status: 'pending', at }], createdAt: at,
      })],
      [models.InstitutionComplaint, () => ({
        complaintNo: `CMP-2026-${hex(8).toUpperCase()}`, clientReferenceNo: hex(24), reportedNumber: '+905550000123',
        messageText: 'Deneme', reporterId: 'u-1', status: 'RECEIVED', receivedAt: at, updatedAt: at,
      })],
    ];
    for (const [Model, base] of samples) {
      const collection = Model.collection.collectionName;
      const allowed = { ...base(), category: 'a'.repeat(64) };
      const tooLong = { ...base(), category: 'a'.repeat(65) };
      // Sürücüyle doğrudan yazılır: kararı Mongoose değil sunucudaki doğrulayıcı verir.
      const { insertedId } = await db.collection(collection).insertOne({ ...allowed });
      await assert.rejects(db.collection(collection).insertOne({ ...tooLong }), (err) => err.code === 121, collection);
      await db.collection(collection).deleteOne({ _id: insertedId });
      await assert.doesNotReject(new Model(allowed).validate(), collection);
      await assert.rejects(new Model(tooLong).validate(), /category/, collection);
    }
  });

  await t.test('user_feedback: aynı kullanıcı + mesaj için ikinci kayıt reddediliyor (#137)', async () => {
    const message = await models.SmsMessage.findOne({ sender: '+905550000123' });
    const base = { userId: owner._id, messageId: message._id, messageText: message.text, isCorrect: false, suggestedLabel: 'fraud' };
    await models.UserFeedback.create(base);
    await assert.rejects(models.UserFeedback.create(base), (err) => err.code === 11000);
  });

  await t.test('recordAnalysisStats: iki çağrıda sayaç 2, risk_events iki olay', async () => {
    const at = new Date('2026-12-09T06:15:00Z'); // İstanbul 09:15
    await recordAnalysisStats({ label: 'fraud', riskLevel: 'high', riskScore: 92, channel: 'sms', category: 'credential-request', at });
    // Resmî sürücüyle bağlanan servisin yolu: kendi Db nesnesi.
    const record = createStatsRecorder(db);
    const result = await record({ label: 'normal', riskLevel: 'low', riskScore: 8, channel: 'email', at: new Date('2026-12-09T06:40:00Z') });
    assert.deepEqual(result, { day: '2026-12-09', hour: '09' });

    const day = await raw('daily_stats', { _id: '2026-12-09' });
    assert.equal(day.totals.count, 2);
    assert.equal(day.totals.riskScoreSum, 100);
    assert.deepEqual(day.totals.label, { fraud: 1, normal: 1 });
    assert.deepEqual(day.totals.channel, { sms: 1, email: 1 });
    assert.deepEqual(day.hourly['09'], { count: 2, fraud: 1 });
    assert.equal(day.date.toISOString(), '2026-12-08T21:00:00.000Z');

    const events = await db.collection('risk_events').find({}, { projection: { _id: 0 } }).sort({ ts: 1 }).toArray();
    assert.equal(events.length, 2);
    assert.deepEqual(events[1].meta, { label: 'normal', riskLevel: 'low', channel: 'email', category: 'other' });
    // Model de okuyabiliyor (Mongoose ile .lean()).
    assert.equal((await models.DailyStat.findById('2026-12-09').lean()).totals.count, 2);
    evidence.daily_stats = day;
    evidence.risk_events = events;
  });

  await t.test('6 gömülü yapı findOne() çıktısında: preferences, analysis, links[], members[], invites[], statusHistory[]', async () => {
    const user = await raw('users', { _id: owner._id });
    const message = evidence.messages;
    assert.deepEqual(user.preferences, { notifications: { email: true, inApp: true }, shareMessageText: false });
    assert.equal(message.analysis.riskLevel, 'high');
    assert.ok(message.links.length > 0);
    assert.ok(evidence.family_groups.members.length > 0);
    assert.ok(evidence.family_groups.invites.length > 0);
    assert.ok(evidence.complaints.statusHistory.length > 0);
    evidence.users = { ...user, passwordHash: '<gizlendi>' };
    if (process.env.EVIDENCE_DIR) {
      fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
      const { EJSON } = mongoose.mongo.BSON;
      for (const [name, value] of Object.entries(evidence)) {
        fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, `findOne-${name}.json`), `${EJSON.stringify(value, null, 2, { relaxed: true })}\n`);
      }
    }
  });
});
