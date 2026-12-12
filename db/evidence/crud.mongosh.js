// K4-05 CRUD kanıtı (#41): seed'li fraudshield veritabanında Create, Read, Update ve Delete örnekleri.
// Çalıştırma (depo kökünden, mongo konteyneri healthy iken):
//   bash db/evidence/05-crud.sh                   → çıktı geçici klasöre
//   bash db/evidence/05-crud.sh docs/evidence/mongo/05-crud   → depodaki kanıtı yeniler
// ya da doğrudan: mongosh "<admin URI>/fraudshield?authSource=admin" --file db/evidence/crud.mongosh.js
//
// Her örneğin başında DECISIONS §3'teki karşılığı olan REST ucu yazılıdır. Bu aşamanın teslimi
// mongosh çıktısıdır; aynı işlemlerin API izi K4-09 ve K4-11'de alınır.
//
// Tekrar çalıştırılabilir: betiğin yazdığı her şey "crud." önekli e-posta, numara ve anahtarlarla
// işaretlidir; başta önceki koşunun kalıntısı, sonda kendi yazdıkları silinir. Seed verisine
// yalnız okuma yapılır. Hiçbir updateMany/deleteMany boş filtreyle çağrılmaz.

const target = db.getSiblingDB(globalThis.FS_TARGET_DB || 'fraudshield');
const C = (name) => target.getCollection(name);
let counter = 0;
const tally = { Create: 0, Read: 0, Update: 0, Delete: 0 };
const touched = { Create: new Set(), Read: new Set(), Update: new Set(), Delete: new Set() };
const show = (label, value) => print(`  ${label}: ${EJSON.stringify(value, { relaxed: true })}`);

/** Bir örnek: başlık, önce, işlem, sonra. */
function example(kind, collection, title, endpoint, { before, run, after }) {
  counter += 1;
  tally[kind] += 1;
  touched[kind].add(collection);
  print(`\n## ${String(counter).padStart(2, '0')}. [${kind}] ${collection}: ${title}`);
  print(`  uç: ${endpoint}`);
  if (before) show('önce', before());
  const result = run();
  show('sonuç', result);
  if (after) show('sonra', after());
}

// ---------- hazırlık ----------
const MARK = /^crud\./;
const BCRYPT = `$2b$10$${'x'.repeat(53)}`; // doğrulayıcının bcrypt biçimine uyan yer tutucu özet
function cleanup() {
  const users = C('users').find({ email: MARK }, { _id: 1 }).toArray().map((u) => u._id);
  const messages = C('messages').find({ userId: { $in: users } }, { _id: 1 }).toArray().map((m) => m._id);
  C('user_feedback').deleteMany({ messageId: { $in: messages } });
  C('complaints').deleteMany({ messageId: { $in: messages } });
  C('analysis_results').deleteMany({ messageId: { $in: messages } });
  C('messages').deleteMany({ _id: { $in: messages } });
  C('family_groups').deleteMany({ ownerId: { $in: users } });
  C('sessions').deleteMany({ userId: { $in: users } });
  C('devices').deleteMany({ userId: { $in: users } });
  C('users').deleteMany({ _id: { $in: users } });
  C('reported_numbers').deleteMany({ number: { $in: ['+905550099001', '+905550099002', '+905550099003', '+905550099004'] } });
  C('settings').deleteMany({ _id: MARK });
}
cleanup();
const now = new Date();
const seedUsers = C('users').countDocuments({ email: { $not: MARK } });
print(`# crud.mongosh.js → ${target.getName()} (seed: ${seedUsers} kullanıcı, ${C('messages').estimatedDocumentCount()} mesaj)`);

// =====================================================================================
// CREATE
// =====================================================================================
const ayseId = new ObjectId();
example('Create', 'users', 'insertOne: kayıt', 'POST /auth/register', {
  run: () => C('users').insertOne({
    _id: ayseId, email: 'crud.ayse@example.com', passwordHash: BCRYPT, fullName: 'Ayşe Crud', role: 'user',
    preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
    lastLoginAt: null, createdAt: now, updatedAt: now,
  }),
  after: () => C('users').findOne({ _id: ayseId }, { passwordHash: 0 }),
});

const aliId = new ObjectId();
const zeynepId = new ObjectId();
example('Create', 'users', 'insertMany: iki kayıt birden (ordered: false)', 'POST /auth/register (iki istek)', {
  before: () => C('users').countDocuments({ email: MARK }),
  run: () => C('users').insertMany([
    { _id: aliId, email: 'crud.ali@example.com', passwordHash: BCRYPT, fullName: 'Ali Crud', role: 'user',
      preferences: { notifications: { email: true, inApp: true }, shareMessageText: false }, lastLoginAt: null, createdAt: now, updatedAt: now },
    { _id: zeynepId, email: 'crud.zeynep@example.com', passwordHash: BCRYPT, fullName: 'Zeynep Crud', role: 'user',
      preferences: { notifications: { email: false, inApp: true }, shareMessageText: true }, lastLoginAt: null, createdAt: now, updatedAt: now },
  ], { ordered: false }),
  after: () => C('users').countDocuments({ email: MARK }),
});

// Ali'nin girişi: kullanıcı silme sırası örneği (Delete) bu cihaz ve oturumu da siler.
const deviceId = new ObjectId();
C('devices').insertOne({ _id: deviceId, userId: aliId, deviceKey: 'crud-device-1', userAgent: 'mongosh', lastSeenAt: now, createdAt: now });
C('sessions').insertOne({ userId: aliId, deviceId, refreshTokenHash: 'a'.repeat(64), expiresAt: new Date(now.getTime() + 7 * 864e5), createdAt: now });

const fraudId = new ObjectId();
example('Create', 'messages', 'insertOne: analiz edilen mesaj (gömülü analysis ve links[])', 'POST /messages/analyze', {
  run: () => C('messages').insertOne({
    _id: fraudId, userId: ayseId, channel: 'sms', sender: '+905550099001', senderKind: 'phone', countryCode: 'TR',
    text: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi http://guvenli-giris.example/dogrula adresinden giriniz.',
    analysis: { label: 'fraud', riskScore: 92, riskLevel: 'high', modelVersion: 'stub-0.1' },
    links: [{ url: 'http://guvenli-giris.example/dogrula', verdict: 'malicious', source: 'blacklist' }],
    createdAt: now,
  }),
  after: () => C('messages').findOne({ _id: fraudId }),
});

const adId = new ObjectId();
const normalId = new ObjectId();
example('Create', 'messages', 'insertMany: polimorfik iki mesaj (whatsapp, email)', 'POST /messages/analyze (iki istek)', {
  run: () => C('messages').insertMany([
    { _id: adId, userId: ayseId, channel: 'whatsapp', sender: '+905550099002', countryCode: 'TR',
      text: 'Hafta sonu tüm ürünlerde %40 indirim!', analysis: { label: 'advertisement', riskScore: 20, riskLevel: 'low', modelVersion: 'stub-0.1' },
      links: [], createdAt: new Date(now.getTime() - 60_000) },
    { _id: normalId, userId: ayseId, channel: 'email', sender: 'bilgi@okulum.example', senderDomain: 'okulum.example',
      text: 'Veli toplantısı cuma 18:00.', analysis: { label: 'normal', riskScore: 5, riskLevel: 'low', modelVersion: 'stub-0.1' },
      links: [], createdAt: new Date(now.getTime() - 120_000) },
  ], { ordered: false }),
  after: () => C('messages').find({ userId: ayseId }, { channel: 1, senderKind: 1, countryCode: 1, senderDomain: 1 }).toArray(),
});

const groupId = new ObjectId();
const inviteToken = 'c'.repeat(64);
example('Create', 'family_groups', 'insertOne: grup kur, kurucu protected, bekleyen davet', 'POST /family-groups, POST /family-groups/{id}/invites', {
  run: () => C('family_groups').insertOne({
    _id: groupId, name: 'Crud Ailesi', ownerId: ayseId,
    members: [{ userId: ayseId, role: 'protected', joinedAt: now }],
    invites: [{ email: 'crud.ali@example.com', token: inviteToken, role: 'guardian', expiresAt: new Date(now.getTime() + 7 * 864e5), acceptedAt: null }],
    createdAt: now, updatedAt: now,
  }),
  after: () => C('family_groups').findOne({ _id: groupId }),
});

const complaintId = new ObjectId();
example('Create', 'complaints', 'insertOne: ihbar (SOAP dönmeden önce pending, complaintNo null)', 'POST /complaints {messageId}', {
  run: () => C('complaints').insertOne({
    _id: complaintId, userId: ayseId, messageId: fraudId, reportedNumber: '+905550099001', category: 'credential-request',
    clientReferenceNo: fraudId.toHexString(), complaintNo: null, status: 'pending',
    statusHistory: [{ status: 'pending', at: now, note: null }], rawSoapEnvelope: null, createdAt: now, updatedAt: now,
  }),
  after: () => C('complaints').findOne({ _id: complaintId }, { rawSoapEnvelope: 0 }),
});

example('Create', 'complaints', 'insertOne tekrar: {userId, messageId} benzersiz → E11000 (API 409 döner)', 'POST /complaints (aynı mesaj, ikinci kez)', {
  run: () => {
    try {
      C('complaints').insertOne({ userId: ayseId, messageId: fraudId, category: 'other', clientReferenceNo: fraudId.toHexString(),
        status: 'pending', statusHistory: [{ status: 'pending', at: now, note: null }], createdAt: now });
      return 'beklenmedik: eklendi';
    } catch (e) { return { code: e.code, message: e.message.split(' collection')[0] }; }
  },
  after: () => C('complaints').countDocuments({ messageId: fraudId }),
});

example('Create', 'reported_numbers', 'insertOne: ilk kez ihbar edilen numara', 'POST /complaints (sayaç yan etkisi)', {
  run: () => C('reported_numbers').insertOne({ number: '+905550099001', reportCount: 1, firstReportedAt: now, lastReportedAt: now }),
  after: () => C('reported_numbers').findOne({ number: '+905550099001' }),
});

example('Create', 'settings', 'insertOne: yeni ayar anahtarı', 'yok (PUT /admin/settings yalnız iki risk anahtarını kabul eder; yeni anahtar mongosh ile)', {
  run: () => C('settings').insertOne({ _id: 'crud.exampleFlag', value: true, description: 'CRUD kanıtı', updatedBy: null, updatedAt: now }),
  after: () => C('settings').findOne({ _id: 'crud.exampleFlag' }),
});

const feedbackId = new ObjectId();
C('user_feedback').insertOne({
  _id: feedbackId, userId: ayseId, messageId: adId, messageText: 'Hafta sonu tüm ürünlerde %40 indirim!', isCorrect: false,
  suggestedLabel: 'normal', note: null, status: 'pending', reviewedBy: null, reviewedAt: null, usedInModelVersion: null, createdAt: now,
}); // POST /messages/{id}/feedback; Update bölümündeki findOneAndUpdate bunu onaylar.

// =====================================================================================
// READ (seed verisi üzerinde)
// =====================================================================================
const demo = C('users').findOne({ email: 'demo.korunan@example.com' }, { _id: 1 });
example('Read', 'users', 'findOne + projeksiyon: passwordHash dönmez', 'GET /users/me', {
  run: () => C('users').findOne({ email: 'demo.korunan@example.com' }, { passwordHash: 0, updatedAt: 0 }),
});

example('Read', 'users', 'countDocuments + distinct: rol dağılımı', 'yok (admin özeti, mongosh)', {
  run: () => ({ roles: C('users').distinct('role'), admin: C('users').countDocuments({ role: 'admin' }), user: C('users').countDocuments({ role: 'user' }) }),
});

example('Read', 'messages', '$in + sıralama + sayfalama (2. sayfa, 5 kayıt)', 'GET /messages?label=fraud,advertisement&page=2&limit=5', {
  run: () => C('messages').find(
    { userId: demo._id, 'analysis.label': { $in: ['fraud', 'advertisement'] } },
    { channel: 1, 'analysis.label': 1, 'analysis.riskScore': 1, createdAt: 1 },
  ).sort({ createdAt: -1 }).skip(5).limit(5).toArray(),
});

example('Read', 'messages', '$gte + countDocuments: yüksek riskli mesaj sayısı', 'GET /messages?riskLevel=high (total alanı)', {
  run: () => ({ riskScoreGte70: C('messages').countDocuments({ userId: demo._id, 'analysis.riskScore': { $gte: 70 } }) }),
});

example('Read', 'messages', '$regex: metinde arama (büyük/küçük harf duyarsız)', 'GET /messages?q=şifre', {
  run: () => C('messages').find({ userId: demo._id, text: { $regex: 'şifre', $options: 'i' } }, { text: 1, _id: 0 }).limit(3).toArray(),
});

example('Read', 'messages', "links: {$elemMatch: {verdict: 'malicious'}} (bire çok gömülü)", 'GET /stats/malicious-domains (girdi), mongosh', {
  run: () => ({
    count: C('messages').countDocuments({ links: { $elemMatch: { verdict: 'malicious' } } }),
    sample: C('messages').findOne({ links: { $elemMatch: { verdict: 'malicious', source: 'blacklist' } } }, { links: 1, _id: 0 }),
  }),
});

example('Read', 'messages', 'distinct: kanal değerleri', 'yok (polimorfik kanıt, mongosh)', {
  run: () => C('messages').distinct('channel'),
});

example('Read', 'family_groups', "'members.userId' ile üyesi olduğum grup (multikey indeks)", 'GET /family-groups/mine', {
  run: () => {
    const any = C('family_groups').findOne({ 'members.role': 'guardian' }, { members: 1 });
    const guardian = any.members.find((m) => m.role === 'guardian');
    return C('family_groups').findOne({ 'members.userId': guardian.userId }, { name: 1, members: 1, _id: 0 });
  },
});

example('Read', 'complaints', 'sahibin ihbarları, yeniden eskiye, projeksiyon', 'GET /complaints', {
  run: () => {
    const owner = C('complaints').findOne({ status: 'resolved' }, { userId: 1 }).userId;
    return C('complaints').find({ userId: owner }, { complaintNo: 1, status: 1, category: 1, createdAt: 1, _id: 0 }).sort({ createdAt: -1 }).limit(3).toArray();
  },
});

example('Read', 'complaints', 'distinct + countDocuments: kategori ve durum sayıları', 'yok (admin özeti, mongosh)', {
  run: () => ({ categories: C('complaints').distinct('category'), inReview: C('complaints').countDocuments({ status: 'in_review' }) }),
});

example('Read', 'reported_numbers', 'en çok ihbar edilen 5 numara (sıralama + limit)', 'GET /stats/top-reported-numbers (girdi)', {
  run: () => C('reported_numbers').find({ reportCount: { $gte: 2 } }, { number: 1, reportCount: 1, _id: 0 }).sort({ reportCount: -1, number: 1 }).limit(5).toArray(),
});

example('Read', 'settings', '_id $in: iki risk eşiği', 'GET /admin/settings', {
  run: () => C('settings').find({ _id: { $in: ['risk.mediumThreshold', 'risk.highThreshold'] } }).toArray(),
});

// =====================================================================================
// UPDATE
// =====================================================================================
example('Update', 'users', '$set: profil', 'PATCH /users/me', {
  before: () => C('users').findOne({ _id: ayseId }, { fullName: 1, updatedAt: 1 }),
  run: () => C('users').updateOne({ _id: ayseId }, { $set: { fullName: 'Ayşe Crud Yılmaz' }, $currentDate: { updatedAt: true } }),
  after: () => C('users').findOne({ _id: ayseId }, { fullName: 1, updatedAt: 1 }),
});

example('Update', 'users', '$set gömülü alan: bildirim tercihi (bire bir gömülü)', 'PUT /users/me/notification-preferences', {
  before: () => C('users').findOne({ _id: ayseId }, { preferences: 1, _id: 0 }),
  run: () => C('users').updateOne({ _id: ayseId }, { $set: { 'preferences.notifications.email': false, 'preferences.shareMessageText': true } }),
  after: () => C('users').findOne({ _id: ayseId }, { preferences: 1, _id: 0 }),
});

example('Update', 'messages', "$set + arrayFilters: linkin verdict'i (link-check sonradan cevap verdi)", 'yok (POST /messages/analyze içindeki link adımının yeniden denenmesi, mongosh)', {
  before: () => C('messages').findOne({ _id: normalId }, { links: 1, _id: 0 }),
  run: () => {
    C('messages').updateOne({ _id: normalId }, { $push: { links: { url: 'https://okulum.example/duyuru', verdict: 'unknown', source: null } } });
    return C('messages').updateOne({ _id: normalId }, { $set: { 'links.$[l].verdict': 'clean', 'links.$[l].source': 'safe_browsing' } },
      { arrayFilters: [{ 'l.url': 'https://okulum.example/duyuru' }] });
  },
  after: () => C('messages').findOne({ _id: normalId }, { links: 1, _id: 0 }),
});

example('Update', 'family_groups', "arrayFilters 'invites.$[i].acceptedAt' + $push members (tek atomik güncelleme)", 'POST /family-invites/{token}/accept', {
  before: () => C('family_groups').findOne({ _id: groupId }, { members: 1, invites: 1, _id: 0 }),
  run: () => C('family_groups').updateOne(
    { _id: groupId, invites: { $elemMatch: { token: inviteToken, acceptedAt: null } } },
    { $set: { 'invites.$[i].acceptedAt': now, updatedAt: now }, $push: { members: { userId: aliId, role: 'guardian', joinedAt: now } } },
    { arrayFilters: [{ 'i.token': inviteToken }] },
  ),
  after: () => C('family_groups').findOne({ _id: groupId }, { members: 1, invites: 1, _id: 0 }),
});

example('Update', 'complaints', '$set status + $push statusHistory (SOAP yanıtı geldi)', 'POST /complaints (SOAP dönüşü) ve 60 sn eşitleme işi', {
  before: () => C('complaints').findOne({ _id: complaintId }, { status: 1, complaintNo: 1, statusHistory: 1, _id: 0 }),
  run: () => C('complaints').updateOne(
    { _id: complaintId, status: 'pending' },
    { $set: { status: 'received', complaintNo: 'CMP-2026-CRUD0001', updatedAt: now }, $push: { statusHistory: { status: 'received', at: now, note: 'CreateComplaint OK' } } },
  ),
  after: () => C('complaints').findOne({ _id: complaintId }, { status: 1, complaintNo: 1, statusHistory: 1, _id: 0 }),
});

example('Update', 'reported_numbers', 'upsert + $inc + $setOnInsert (aynı numaraya ikinci ihbar)', 'POST /complaints (sayaç yan etkisi)', {
  before: () => C('reported_numbers').findOne({ number: '+905550099001' }, { _id: 0 }),
  run: () => C('reported_numbers').updateOne(
    { number: '+905550099001' },
    { $inc: { reportCount: 1 }, $setOnInsert: { firstReportedAt: now }, $set: { lastReportedAt: new Date(now.getTime() + 1000) } },
    { upsert: true },
  ),
  after: () => C('reported_numbers').findOne({ number: '+905550099001' }, { _id: 0 }),
});

example('Update', 'reported_numbers', 'bulkWrite: üç numara tek istekte (ikisi yeni → upsert, biri var → $inc)', 'yok (toplu aktarım, mongosh)', {
  before: () => C('reported_numbers').find({ number: { $in: ['+905550099001', '+905550099003', '+905550099004'] } }, { _id: 0 }).toArray(),
  run: () => C('reported_numbers').bulkWrite(['+905550099001', '+905550099003', '+905550099004'].map((number) => ({
    updateOne: { filter: { number }, update: { $inc: { reportCount: 1 }, $setOnInsert: { firstReportedAt: now }, $set: { lastReportedAt: now } }, upsert: true },
  })), { ordered: false }),
  after: () => C('reported_numbers').find({ number: { $in: ['+905550099001', '+905550099003', '+905550099004'] } }, { _id: 0, number: 1, reportCount: 1 }).toArray(),
});

example('Update', 'settings', 'upsert + $setOnInsert: anahtar yoksa açılır (1. çağrı insert, 2. çağrı update)', 'PUT /admin/settings', {
  before: () => C('settings').findOne({ _id: 'crud.secondFlag' }),
  run: () => [1, 2].map((round) => C('settings').updateOne(
    { _id: 'crud.secondFlag' },
    { $set: { value: round, updatedAt: now, updatedBy: ayseId }, $setOnInsert: { description: 'CRUD kanıtı, ilk yazımda' } },
    { upsert: true },
  )).map((r) => ({ matched: r.matchedCount, upserted: r.upsertedCount })),
  after: () => C('settings').findOne({ _id: 'crud.secondFlag' }),
});

example('Update', 'settings', '$inc: sayısal ayar', 'yok (mongosh)', {
  before: () => C('settings').findOne({ _id: 'crud.secondFlag' }, { value: 1 }),
  run: () => C('settings').updateOne({ _id: 'crud.secondFlag' }, { $inc: { value: 10 } }),
  after: () => C('settings').findOne({ _id: 'crud.secondFlag' }, { value: 1 }),
});

example('Update', 'user_feedback', "findOneAndUpdate: pending → approved (koşullu; ikinci karar null döner → API 409)", 'PATCH /admin/feedback/{id}', {
  before: () => C('user_feedback').findOne({ _id: feedbackId }, { status: 1, reviewedBy: 1, reviewedAt: 1 }),
  run: () => {
    const admin = C('users').findOne({ email: 'demo.admin@example.com' }, { _id: 1 });
    const first = C('user_feedback').findOneAndUpdate({ _id: feedbackId, status: 'pending' },
      { $set: { status: 'approved', reviewedBy: admin._id, reviewedAt: now } }, { returnDocument: 'after', projection: { status: 1 } });
    const second = C('user_feedback').findOneAndUpdate({ _id: feedbackId, status: 'pending' }, { $set: { status: 'rejected' } });
    return { first, second };
  },
  after: () => C('user_feedback').findOne({ _id: feedbackId }, { status: 1, reviewedBy: 1, reviewedAt: 1 }),
});

// =====================================================================================
// DELETE
// =====================================================================================
example('Delete', 'family_groups', '$pull: üye çıkarma', 'DELETE /family-groups/{id}/members/{userId}', {
  before: () => C('family_groups').findOne({ _id: groupId }, { members: 1, _id: 0 }),
  run: () => C('family_groups').updateOne({ _id: groupId, 'members.userId': aliId }, { $pull: { members: { userId: aliId, role: 'guardian' } }, $set: { updatedAt: now } }),
  after: () => C('family_groups').findOne({ _id: groupId }, { members: 1, _id: 0 }),
});

example('Delete', 'complaints', 'deleteOne: tek ihbar', 'yok (API ihbar silmez; KVKK silme isteği, mongosh)', {
  before: () => C('complaints').countDocuments({ _id: complaintId }),
  run: () => C('complaints').deleteOne({ _id: complaintId }),
  after: () => C('complaints').countDocuments({ _id: complaintId }),
});

example('Delete', 'reported_numbers', 'deleteMany: süzgeçli (yalnız crud numaraları)', 'yok (mongosh)', {
  before: () => C('reported_numbers').countDocuments({ number: /^\+90555009900/ }),
  run: () => C('reported_numbers').deleteMany({ number: /^\+90555009900/ }),
  after: () => C('reported_numbers').countDocuments({ number: /^\+90555009900/ }),
});

example('Delete', 'settings', 'deleteMany: önekli anahtarlar (risk.* eşiklerine dokunmaz)', 'yok (mongosh)', {
  before: () => C('settings').find({}, { _id: 1 }).toArray(),
  run: () => C('settings').deleteMany({ _id: { $in: ['crud.exampleFlag', 'crud.secondFlag'] } }),
  after: () => C('settings').find({}, { _id: 1 }).toArray(),
});

example('Delete', 'users', 'kullanıcı silme sırası: sessions → devices → messages → users (sıralı, tekrar çalıştırılabilir)', 'yok (hesap silme, mongosh)', {
  before: () => ({ sessions: C('sessions').countDocuments({ userId: aliId }), devices: C('devices').countDocuments({ userId: aliId }), users: C('users').countDocuments({ _id: aliId }) }),
  run: () => [1, 2].map(() => ({
    sessions: C('sessions').deleteMany({ userId: aliId }).deletedCount,
    devices: C('devices').deleteMany({ userId: aliId }).deletedCount,
    messages: C('messages').deleteMany({ userId: aliId }).deletedCount,
    users: C('users').deleteOne({ _id: aliId }).deletedCount,
  })),
  after: () => ({ sessions: C('sessions').countDocuments({ userId: aliId }), devices: C('devices').countDocuments({ userId: aliId }), users: C('users').countDocuments({ _id: aliId }) }),
});

example('Delete', 'messages', 'deleteMany: bir kullanıcının mesajları (önce bağlı geri bildirimler)', 'yok (hesap silme, mongosh)', {
  before: () => C('messages').countDocuments({ userId: ayseId }),
  run: () => {
    const ids = C('messages').find({ userId: ayseId }, { _id: 1 }).toArray().map((m) => m._id);
    return {
      user_feedback: C('user_feedback').deleteMany({ messageId: { $in: ids } }).deletedCount,
      messages: C('messages').deleteMany({ _id: { $in: ids } }).deletedCount,
    };
  },
  after: () => C('messages').countDocuments({ userId: ayseId }),
});

example('Delete', 'family_groups', 'deleteOne: grubu kaldır', 'yok (mongosh)', {
  before: () => C('family_groups').countDocuments({ _id: groupId }),
  run: () => C('family_groups').deleteOne({ _id: groupId }),
  after: () => C('family_groups').countDocuments({ _id: groupId }),
});

example('Delete', 'users', 'deleteMany: kalan crud kullanıcıları (e-posta önekiyle)', 'yok (mongosh)', {
  before: () => C('users').countDocuments({ email: MARK }),
  run: () => C('users').deleteMany({ _id: { $in: [ayseId, zeynepId] } }),
  after: () => C('users').countDocuments({ email: MARK }),
});

// ---------- özet ----------
cleanup();
const six = ['users', 'messages', 'family_groups', 'complaints', 'reported_numbers', 'settings'];
print('\n# Özet');
print(`örnek: ${counter} (Create ${tally.Create}, Read ${tally.Read}, Update ${tally.Update}, Delete ${tally.Delete})`);
for (const kind of Object.keys(tally)) {
  const missing = six.filter((name) => !touched[kind].has(name));
  print(`${kind.padEnd(6)} koleksiyonlar: ${[...touched[kind]].sort((a, b) => a.localeCompare(b)).join(', ')}${missing.length ? `  EKSİK: ${missing.join(', ')}` : ''}`);
}
print(`seed kullanıcı sayısı değişmedi: ${C('users').countDocuments({ email: { $not: MARK } }) === seedUsers}`);
