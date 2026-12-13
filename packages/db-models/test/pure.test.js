// Veritabanı gerektirmeyen testler: enum tek kaynağı, fark betiği, örnek belgeler, yardımcılar.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { models, enums, mongoose, deriveSenderFields, istanbulDay, recordAnalysisStats } = require('../index.js');
const { readInitScript } = require('../scripts/init-schema.js');
const diff = require('../scripts/schema-diff.js');

const SAMPLES = path.resolve(__dirname, '../../../docs/nosql/samples/collections');
const { EJSON } = mongoose.mongo.BSON;

test('init betiğinin enumları enums.js ile aynı (tek kaynak)', () => {
  // vm içinde üretilen diziler başka bir "realm"dan gelir; düz JSON'a çevirip karşılaştırılır.
  const validators = JSON.parse(JSON.stringify(readInitScript().validators));
  assert.deepEqual(validators.messages.properties.channel.enum, [...enums.CHANNELS]);
  assert.deepEqual(validators.analysis_results.properties.steps.items.properties.name.enum, [...enums.STEP_NAMES]);
  assert.deepEqual(validators.notifications.properties.eventType.enum, [...enums.EVENT_TYPES]);
  assert.deepEqual(validators.user_feedback.properties.status.enum, [...enums.FEEDBACK_STATUSES]);
  assert.deepEqual(validators.complaints.properties.status.enum, [...enums.COMPLAINT_STATUSES]);
});

test('fark betiği: 24 model ↔ $jsonSchema 0 fark', () => {
  const { total, text } = diff.run();
  assert.equal(total, 0, text);
  assert.match(text, /koleksiyon: 24 · model: 24 · fark: 0/);
});

test('fark betiği bir enum farkını yakalıyor', () => {
  const { validators } = readInitScript();
  const changed = structuredClone(validators.user_feedback);
  changed.properties.status.enum = ['pending', 'approved'];
  const json = diff.flattenJson(changed, '', false, new Map());
  const mongo = diff.flattenMongoose(models.UserFeedback.schema, '', new Map());
  const found = diff.compare('user_feedback', json, mongo);
  assert.equal(found.length, 1);
  assert.match(found[0], /user_feedback\.status: enum farklı/);
});

test('24 koleksiyonun örnek belgeleri (K4-02) Mongoose doğrulamasından geçiyor', async () => {
  const byCollection = Object.fromEntries(
    Object.entries(models).filter(([name]) => !/^(Sms|Whatsapp|Email)Message$/.test(name))
      .map(([, model]) => [model.collection.collectionName, model]),
  );
  const files = fs.readdirSync(SAMPLES).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 24);
  for (const file of files) {
    const collection = path.basename(file, '.json');
    const docs = EJSON.parse(fs.readFileSync(path.join(SAMPLES, file), 'utf8'), { relaxed: false });
    for (const raw of docs) {
      let Model = byCollection[collection];
      if (collection === 'messages') Model = models.Message.discriminators[{ sms: 'SmsMessage', whatsapp: 'WhatsappMessage', email: 'EmailMessage' }[raw.channel]];
      await assert.doesNotReject(new Model(raw).validate(), `${collection} ${raw._id}`);
    }
  }
});

test('deriveSenderFields: sms phone/alphanumeric, whatsapp ülke, email alan adı', () => {
  assert.deepEqual(deriveSenderFields('sms', '+90 555 000 0123'), { senderKind: 'phone', countryCode: 'TR' });
  assert.deepEqual(deriveSenderFields('sms', 'BANKAMIZ'), { senderKind: 'alphanumeric' });
  assert.deepEqual(deriveSenderFields('sms', '05550000123'), { senderKind: 'phone' }); // yerel yazım: ülke belirsiz
  assert.deepEqual(deriveSenderFields('whatsapp', '+994501234567'), { countryCode: 'AZ' });
  assert.deepEqual(deriveSenderFields('email', 'Kargo@Hizli-Teslimat.TEST'), { senderDomain: 'hizli-teslimat.test' });
  assert.deepEqual(deriveSenderFields('sms', null), {});
});

test('User.toSafeJSON() ve JSON.stringify passwordHash içermiyor', () => {
  const user = new models.User({ email: 'Ayse@Example.com', passwordHash: `$2b$10$${'a'.repeat(53)}`, fullName: 'Ayşe' });
  const safe = user.toSafeJSON();
  assert.equal(safe.passwordHash, undefined);
  assert.equal(safe.email, 'ayse@example.com');
  assert.deepEqual(safe.preferences, { notifications: { email: true, inApp: true }, shareMessageText: false });
  assert.equal(JSON.parse(JSON.stringify(user)).passwordHash, undefined);
});

test('istanbulDay: gün sınırı Europe/Istanbul', () => {
  assert.deepEqual(istanbulDay(new Date('2026-12-09T20:59:59Z')).day, '2026-12-09');
  const next = istanbulDay(new Date('2026-12-09T21:00:00Z'));
  assert.equal(next.day, '2026-12-10');
  assert.equal(next.hour, '00');
  assert.equal(next.dayStart.toISOString(), '2026-12-09T21:00:00.000Z');
});

test('recordAnalysisStats geçersiz girdiyi veritabanına gitmeden reddediyor', async () => {
  const ok = { label: 'fraud', riskLevel: 'high', riskScore: 92, channel: 'sms', category: 'urgency' };
  await assert.rejects(recordAnalysisStats({ ...ok, label: 'spam' }), /label/);
  await assert.rejects(recordAnalysisStats({ ...ok, riskScore: 120 }), /riskScore/);
  await assert.rejects(recordAnalysisStats({ ...ok, channel: 'telegram' }), /channel/);
  await assert.rejects(recordAnalysisStats({ ...ok, category: 'Acil İş' }), /category/);
  await assert.rejects(recordAnalysisStats(ok), /bağlantısı yok/);
});

test('gönderensiz mesaj (sender null) geçerli, kanala özel alan türetilmez (#110)', async () => {
  const msg = new models.SmsMessage({ userId: new mongoose.Types.ObjectId(), sender: null, text: 'Merhaba' });
  await msg.validate();
  assert.equal(msg.sender, null);
  assert.equal(msg.senderKind, undefined);
});
