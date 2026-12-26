// K4-03: 24 koleksiyon = 23 doğrulayıcılı collection + 1 time-series (risk_events).
// Kaynaklar: docs/decisions.md §8 ve §13.3, docs/enums.md, docs/nosql/data-model.md.
//
// Bu betik iki yoldan çalışır:
//  1) mongo:7.0 entrypoint'i, veri klasörü boşken BİR KEZ (00-users.js'ten sonra) çalıştırır.
//  2) Var olan bir veritabanında elle: bash db/evidence/03-collections.sh
//     (koleksiyon yoksa createCollection, varsa collMod; tekrar çalıştırılabilir.)
//
// Hedef veritabanı: globalThis.FS_TARGET_DB > FS_DB_NAME ortam değişkeni > 'fraudshield'.
// Kanıt betikleri aynı şemaları deneme veritabanına kurmak için FS_TARGET_DB'yi verir.
//
// Şema kuralları (tuzaklar):
//  - Sayılar bsonType 'number' (int, long, double, decimal hepsi geçer).
//  - Tarihler 'date' tipindedir; metin tarih TTL'i ve hafta gruplamasını bozar.
//  - additionalProperties:false KULLANILMAZ: Mongoose '__v' ve alt belge '_id' ekler,
//    alanların yeni sürümleri de belgeyi kırmasın. Zorunlu alanlar 'required' ile korunur.
//  - Boş olabilen alanlar tipine 'null' eklenmiş hâlde yazılır.

const DB_NAME = globalThis.FS_TARGET_DB || process.env.FS_DB_NAME || 'fraudshield';

// ---------- Yardımcılar ----------
const OID = { bsonType: 'objectId' };
const DATE = { bsonType: 'date' };
const BOOL = { bsonType: 'bool' };
const STR = { bsonType: 'string' };
const NUM = { bsonType: 'number' };
const OBJ = { bsonType: 'object' };
const str = (extra) => ({ bsonType: 'string', ...extra });
const num = (minimum, maximum) => ({ bsonType: 'number', ...(minimum !== undefined && { minimum }), ...(maximum !== undefined && { maximum }) });
const en = (values) => ({ bsonType: 'string', enum: [...values] });
const nullable = (s) => {
  const out = { ...s, bsonType: [].concat(s.bsonType, 'null') };
  if (s.enum) out.enum = [...s.enum, null];
  return out;
};
const obj = (properties, required = []) => ({ bsonType: 'object', ...(required.length && { required }), properties });
const arr = (items, extra) => ({ bsonType: 'array', items, ...extra });
const doc = (properties, required) => ({ $jsonSchema: obj(properties, required) });

// ---------- Sözlük (docs/enums.md) ----------
// Tek kaynak packages/db-models/enums.js (K4-04): Mongoose modelleri de aynı dosyayı okur.
// Yol bu betiğin klasörüne göre çözülür; üç çalıştırma yolunda da dosya iki üst klasörün altındadır:
//  - compose entrypoint: /docker-entrypoint-initdb.d → /packages/db-models/enums.js
//    (db/docker-compose.mongo.yml dosyayı oraya salt okunur bağlar)
//  - kanıt betikleri (/repo bağlaması) ve depo kökünden elle: <depo>/packages/db-models/enums.js
// FS_ENUMS_PATH ile başka bir yol verilebilir.
const ENUMS_PATH = process.env.FS_ENUMS_PATH || `${__dirname}/../../packages/db-models/enums.js`;
const E = require(ENUMS_PATH);
const CHANNEL = E.CHANNELS;
const LABEL = E.LABELS;
const RISK_LEVEL = E.RISK_LEVELS;
const VERDICT = E.VERDICTS;
const LINK_SOURCE = E.LINK_SOURCES;
const APP_ROLE = E.ROLES;
const MEMBER_ROLE = E.MEMBER_ROLES;
const COMPLAINT_STATUS = E.COMPLAINT_STATUSES;
const INSTITUTION_STATUS = E.INSTITUTION_STATUSES;
const EVENT_TYPE = E.EVENT_TYPES;
const NOTIF_CHANNEL = E.NOTIFICATION_CHANNELS;
const NOTIF_STATUS = E.NOTIFICATION_STATUSES;
const FEEDBACK_STATUS = E.FEEDBACK_STATUSES;
const STEP_NAME = E.STEP_NAMES;
const SENDER_KIND = E.SENDER_KINDS;
const BLACKLIST_SOURCE = E.BLACKLIST_SOURCES;
const SAMPLE_SOURCE = E.SAMPLE_SOURCES;
const SPLIT = E.SPLITS;
const PATTERN_TYPE = E.PATTERN_TYPES;

// ---------- Biçimler ----------
const HEX64 = str({ pattern: '^[a-f0-9]{64}$' });
const HEX24 = str({ pattern: '^[a-f0-9]{24}$' });
const EMAIL = str({ pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' });
const PHONE = str({ pattern: '^\\+[1-9][0-9]{6,14}$' }); // E.164
const SLUG = str({ pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' });
const COMPLAINT_NO = str({ pattern: '^CMP-[0-9]{4}-[A-Z0-9]{8}$' });
const UUID = str({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const SCORE = num(0, 100);
const PROB = num(0, 1);

// ---------- 23 şema ----------
const SCHEMAS = {
  users: doc({
    email: EMAIL,
    passwordHash: str({ pattern: '^\\$2[aby]\\$[0-9]{2}\\$.{53}$' }), // bcrypt
    fullName: str({ minLength: 1 }),
    role: en(APP_ROLE),
    preferences: obj({ // bire bir gömülü
      notifications: obj({ email: BOOL, inApp: BOOL }, ['email', 'inApp']),
      shareMessageText: BOOL,
    }, ['notifications', 'shareMessageText']),
    lastLoginAt: nullable(DATE), createdAt: DATE, updatedAt: DATE,
  }, ['email', 'passwordHash', 'fullName', 'role', 'preferences', 'createdAt']),

  roles: doc({
    name: en(APP_ROLE),
    permissions: arr(str({ pattern: '^[a-z][a-z-]*:[a-z][a-z-]*$' }), { uniqueItems: true }), // <module>:<action>
    createdAt: DATE,
  }, ['name', 'permissions']),

  family_groups: doc({
    name: str({ minLength: 1 }), ownerId: OID,
    members: arr(obj({ userId: OID, role: en(MEMBER_ROLE), joinedAt: DATE }, ['userId', 'role', 'joinedAt']), { minItems: 1 }),
    invites: arr(obj({ email: EMAIL, token: str({ minLength: 16 }), role: en(MEMBER_ROLE), expiresAt: DATE, acceptedAt: nullable(DATE) },
      ['email', 'token', 'role', 'expiresAt'])),
    createdAt: DATE, updatedAt: DATE,
  }, ['name', 'ownerId', 'members', 'createdAt']),

  devices: doc({
    userId: OID,
    deviceKey: str({ minLength: 1, maxLength: 200 }), // istemci deviceId'si ya da 'ua-sha256:' + 64 hex
    userAgent: STR, lastSeenAt: DATE, createdAt: DATE,
  }, ['userId', 'deviceKey', 'createdAt']),

  sessions: doc({
    userId: OID, deviceId: nullable(OID), refreshTokenHash: HEX64, expiresAt: DATE, createdAt: DATE,
  }, ['userId', 'refreshTokenHash', 'expiresAt', 'createdAt']),

  messages: doc({ // polimorfik: kanala göre senderKind/countryCode (sms) ya da senderDomain/subject (email)
    userId: OID, channel: en(CHANNEL), sender: nullable(str({ minLength: 1 })), text: str({ minLength: 1 }),
    senderKind: en(SENDER_KIND), countryCode: str({ pattern: '^[A-Z]{2}$' }), senderDomain: STR, subject: STR,
    analysis: obj({ label: en(LABEL), riskScore: SCORE, riskLevel: en(RISK_LEVEL), modelVersion: STR },
      ['label', 'riskScore', 'riskLevel', 'modelVersion']),
    links: arr(obj({ url: str({ minLength: 1 }), verdict: en(VERDICT), source: nullable(en(LINK_SOURCE)), warning: str() }, ['url', 'verdict', 'source'])),
    createdAt: DATE,
  }, ['userId', 'channel', 'sender', 'text', 'createdAt']),

  analysis_results: doc({
    messageId: OID, userId: OID, label: en(LABEL),
    probabilities: obj({ normal: PROB, advertisement: PROB, fraud: PROB }, ['normal', 'advertisement', 'fraud']),
    riskScore: SCORE, riskLevel: en(RISK_LEVEL), modelVersion: str({ minLength: 1 }),
    triggers: arr(obj({ term: STR, category: SLUG, weight: PROB, patternCode: STR }, ['term', 'category', 'weight'])),
    matchedPatternIds: arr(OID), // çoka çok → scam_patterns
    recommendations: arr(STR), familyNotified: BOOL,
    steps: arr(obj({ name: en(STEP_NAME), durationMs: num(0) }, ['name', 'durationMs'])),
    createdAt: DATE,
  }, ['messageId', 'userId', 'label', 'probabilities', 'riskScore', 'riskLevel', 'modelVersion', 'steps', 'createdAt']),

  link_checks: doc({
    urlHash: HEX64, url: str({ minLength: 1 }), domain: STR, verdict: en(VERDICT), source: en(LINK_SOURCE),
    rawResponse: nullable(OBJ), checkedAt: DATE, expiresAt: DATE,
  }, ['urlHash', 'url', 'verdict', 'source', 'checkedAt', 'expiresAt']),

  scam_categories: doc({ // ağaç: parentId + ancestors[]
    slug: SLUG, name: str({ minLength: 1 }), parentId: nullable(OID), ancestors: arr(SLUG), level: num(0, 10),
  }, ['slug', 'name', 'parentId', 'ancestors', 'level']),

  scam_patterns: doc({
    code: str({ pattern: '^[A-Z]+-[0-9]{3}$' }), categorySlug: SLUG, type: en(PATTERN_TYPE),
    pattern: str({ minLength: 1 }), weight: PROB, isActive: BOOL,
  }, ['code', 'categorySlug', 'type', 'pattern', 'weight', 'isActive']),

  reported_numbers: doc({
    number: PHONE, reportCount: num(1), firstReportedAt: DATE, lastReportedAt: DATE,
  }, ['number', 'reportCount', 'firstReportedAt', 'lastReportedAt']),

  blacklisted_domains: doc({
    domain: str({ pattern: '^[a-z0-9.-]+\\.[a-z]{2,}$' }), source: en(BLACKLIST_SOURCE), isActive: BOOL, note: STR, addedAt: DATE,
    // Yalnız source 'safe_browsing': Google kuralı gereği kayıt eşleşen URL'ye ve cacheDuration süresine bağlıdır (#105).
    urlHash: HEX64, expiresAt: DATE,
  }, ['domain', 'source', 'isActive', 'addedAt']),

  complaints: doc({
    userId: OID, messageId: OID, reportedNumber: STR, category: { ...SLUG, maxLength: 64 }, // WSDL Category ile aynı (#96)
    clientReferenceNo: HEX24, complaintNo: nullable(COMPLAINT_NO), // SOAP dönmeden önce null
    status: en(COMPLAINT_STATUS),
    statusHistory: arr(obj({ status: en(COMPLAINT_STATUS), at: DATE, note: nullable(STR) }, ['status', 'at']), { minItems: 1 }),
    rawSoapEnvelope: nullable(obj({ request: nullable(STR), response: nullable(STR) })),
    createdAt: DATE, updatedAt: DATE,
    lastSyncedAt: DATE, // durum eşitleme işinin kurumu en son sorduğu an (#120); hiç sorulmadıysa alan yok
  }, ['userId', 'messageId', 'category', 'clientReferenceNo', 'status', 'statusHistory', 'createdAt']),

  institution_complaints: doc({
    complaintNo: COMPLAINT_NO, clientReferenceNo: HEX24, reportedNumber: STR, messageText: STR, category: { ...SLUG, maxLength: 64 },
    reporterId: STR, status: en(INSTITUTION_STATUS), receivedAt: DATE, updatedAt: DATE,
  }, ['complaintNo', 'clientReferenceNo', 'reportedNumber', 'messageText', 'category', 'reporterId', 'status', 'receivedAt', 'updatedAt']),

  notifications: doc({ // alanlar: docs/notification-contract.md §4
    userId: nullable(OID), // FAMILY_INVITE'ta hesabı olmayan davetli için null (adres payload.email)
    eventType: en(EVENT_TYPE), channel: en(NOTIF_CHANNEL), payload: OBJ,
    title: STR, body: STR, dedupeKey: str({ minLength: 1 }), // <eventType>:<olay anahtarı>:<alıcı>:<channel>
    status: en(NOTIF_STATUS),
    attempts: num(0), nextAttemptAt: nullable(DATE), lastError: nullable(STR), readAt: nullable(DATE), sentAt: nullable(DATE),
    createdAt: DATE,
  }, ['userId', 'eventType', 'channel', 'payload', 'dedupeKey', 'status', 'attempts', 'createdAt']),

  notification_templates: doc({
    eventType: en(EVENT_TYPE), channel: en(NOTIF_CHANNEL), subject: nullable(STR), body: str({ minLength: 1 }),
    variables: arr(STR), updatedAt: DATE,
  }, ['eventType', 'channel', 'body', 'variables']),

  user_feedback: doc({
    userId: OID, messageId: OID, messageText: STR, isCorrect: BOOL, suggestedLabel: nullable(en(LABEL)), note: nullable(STR),
    status: en(FEEDBACK_STATUS), reviewedBy: nullable(OID), reviewedAt: nullable(DATE), usedInModelVersion: nullable(STR),
    createdAt: DATE, updatedAt: DATE,
  }, ['userId', 'messageId', 'messageText', 'isCorrect', 'status', 'createdAt']),

  training_samples: doc({
    sampleId: STR, text: str({ minLength: 1 }), label: en(LABEL), source: en(SAMPLE_SOURCE), sourceUrl: nullable(STR),
    templateId: nullable(STR), split: en(SPLIT), datasetVersion: STR, textHash: HEX64, createdAt: DATE,
  }, ['text', 'label', 'source', 'split', 'datasetVersion', 'textHash']),

  model_versions: doc({
    version: str({ minLength: 1 }), algorithm: STR, hyperparams: OBJ, datasetVersion: STR, datasetHash: STR,
    classCounts: obj({ normal: num(0), advertisement: num(0), fraud: num(0) }),
    metrics: obj({ macroF1: PROB, perClass: arr(OBJ), confusionMatrix: arr(arr(num(0))) }, ['macroF1']),
    isActive: BOOL, trainedAt: DATE,
  }, ['version', 'algorithm', 'datasetVersion', 'metrics', 'isActive', 'trainedAt']),

  daily_stats: doc({ // bucket: günde bir belge, _id 'YYYY-MM-DD'
    _id: str({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }), date: DATE,
    totals: obj({ count: num(0), riskScoreSum: num(0), label: OBJ, riskLevel: OBJ, channel: OBJ }),
    hourly: { bsonType: 'object', patternProperties: { '^([01][0-9]|2[0-3])$': OBJ }, additionalProperties: false },
    updatedAt: DATE,
  }, ['_id', 'date', 'totals']),

  audit_logs: doc({
    actorId: nullable(OID), actorRole: nullable(en(APP_ROLE)), action: str({ pattern: '^[a-z]+(\\.[a-z-]+)+$' }), // <module>.<işlem>
    resource: obj({ type: STR, id: nullable(STR) }), details: OBJ, requestId: UUID, ip: STR, at: DATE,
  }, ['action', 'at']),

  education_contents: doc({
    slug: SLUG, title: str({ minLength: 1 }), summary: STR, body: str({ minLength: 1 }), categorySlug: SLUG,
    tags: arr(STR), publishedAt: nullable(DATE), updatedAt: DATE,
  }, ['slug', 'title', 'body', 'categorySlug']),

  settings: doc({ // anahtar-değer: _id = anahtar (risk.mediumThreshold, risk.highThreshold)
    _id: str({ pattern: '^[a-z]+(\\.[a-zA-Z]+)+$' }), value: {}, description: STR, updatedBy: nullable(OID), updatedAt: DATE,
  }, ['_id', 'value', 'updatedAt']),
};

// ---------- Indeksler (upsert'lerin dayandığı benzersizler ve TTL) ----------
const INDEXES = {
  users: [[{ email: 1 }, { unique: true }]],
  devices: [[{ userId: 1, deviceKey: 1 }, { unique: true }]],
  sessions: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]], // 7 günlük yenileme belirteci
  link_checks: [[{ urlHash: 1 }, { unique: true }], [{ expiresAt: 1 }, { expireAfterSeconds: 0 }]],
  reported_numbers: [[{ number: 1 }, { unique: true }]],
  scam_patterns: [[{ code: 1 }, { unique: true }]],
  scam_categories: [[{ slug: 1 }, { unique: true }]],
  complaints: [[{ userId: 1, messageId: 1 }, { unique: true }]],
  user_feedback: [[{ userId: 1, messageId: 1 }, { unique: true }]],
  institution_complaints: [[{ complaintNo: 1 }, { unique: true }], [{ clientReferenceNo: 1 }, { unique: true }]],
  notifications: [[{ dedupeKey: 1 }, { unique: true }]], // K3-06 upsert'ü buna dayanır: aynı olay iki kayıt açmaz
  training_samples: [[{ textHash: 1 }, { unique: true }], [{ label: 1, split: 1 }, {}]],
  model_versions: [[{ version: 1 }, { unique: true }]],
};

// K4-04 ile eklenenler: servislerin bugün dayandığı indeksler. Ölçümleri K4-10'da (performance.md).
const SERVICE_INDEXES = {
  // link-check (#105): upsert anahtarı {domain, source}; aynı alan adı hem seed hem safe_browsing olabilir.
  // {domain, isActive} kapsayan sorgu içindir (K4-10). TTL yalnız expiresAt'i olan safe_browsing kayıtlarını
  // siler; seed kayıtlarında expiresAt yoktur, onlara dokunmaz.
  blacklisted_domains: [
    [{ domain: 1, source: 1 }, { unique: true }],
    [{ domain: 1, isActive: 1 }, {}],
    [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ],
  // notification (#117) yeniden deneme turu. Ad ve süzgeç servisin kendi createIndexes'iyle birebir aynı
  // olmalı, yoksa sunucu "Index already exists with a different name" hatası verir.
  notifications: [[{ nextAttemptAt: 1 }, { name: 'nextAttemptAt_1_queued', partialFilterExpression: { status: 'queued' } }]],
  // family (#118): "üyesi olduğum grup" ve davet kabulü (token ile arama), multikey.
  // notification_templates (#117 load-templates, K4-05 seed): {eventType, channel} upsert anahtarı, 3 olay × 2 kanal.
  notification_templates: [[{ eventType: 1, channel: 1 }, { unique: true }]],
  // ownerId benzersiz: grup kurma ownerId üzerinde upsert; eşzamanlı iki ilk istek iki grup açamaz.
  // complaints (#120) durum eşitleme turu: {status: {$in: [received, in_review]}} süzüp
  // {lastSyncedAt: 1, _id: 1} sıralar. Sıralama alanları indekste olunca her status değeri için sıralı
  // tarama birleştirilir (SORT_MERGE); bellekte SORT aşaması olmaz. _id, sıralamadaki eşitlik bozucudur.
  complaints: [[{ status: 1, lastSyncedAt: 1, _id: 1 }, {}]],
  family_groups: [[{ 'members.userId': 1 }, {}], [{ 'invites.token': 1 }, {}], [{ ownerId: 1 }, { unique: true }]],
};

// risk_events: time-series; ilk insert'ten ÖNCE açılmalı, sonradan dönüştürülemez.
// MongoDB 7.0 time-series koleksiyonuna $jsonSchema doğrulayıcı vermeye izin vermez
// ("'timeseries' is not allowed with 'validator'", collMod'da da "Option not supported").
// Sunucu yine de timeField'i zorunlu tutar: 'ts' tarihi olmayan belge reddedilir.
// meta alanlarının sözlük denetimi yazan tarafta (gateway, packages/db-models) yapılır.
// Kanıt: docs/evidence/mongo/03-collections/validator-test.txt
const TIMESERIES = { risk_events: { timeField: 'ts', metaField: 'meta', granularity: 'hours' } };

// ---------- Uygulama ----------
function apply(target) {
  const existing = new Set(target.getCollectionNames());

  function ensureCollection(name, validator) {
    const opts = { validator, validationLevel: 'strict', validationAction: 'error' };
    if (existing.has(name)) {
      target.runCommand({ collMod: name, ...opts });
      return 'güncellendi';
    }
    target.createCollection(name, opts);
    return 'oluşturuldu';
  }

  const report = [];
  for (const [name, validator] of Object.entries(SCHEMAS)) {
    report.push(`${name.padEnd(24)} ${ensureCollection(name, validator)}`);
  }

  for (const [name, timeseries] of Object.entries(TIMESERIES)) {
    if (existing.has(name)) {
      report.push(`${name.padEnd(24)} zaten var (timeseries)`);
    } else {
      target.createCollection(name, { timeseries });
      report.push(`${name.padEnd(24)} oluşturuldu (timeseries)`);
    }
  }

  for (const group of [INDEXES, SERVICE_INDEXES]) {
    for (const [name, list] of Object.entries(group)) {
      for (const [keys, options] of list) target.getCollection(name).createIndex(keys, options);
    }
  }

  print(`# 01-collections.js → ${DB_NAME}`);
  print(report.join('\n'));
  print(`toplam: ${Object.keys(SCHEMAS).length} collection + 1 timeseries`);
}

// mongosh'ta (entrypoint, --file, load) `db` vardır: şemalar uygulanır.
// Node'dan require edilince (packages/db-models fark betiği ve testleri) `db` yoktur: yalnız tanımlar
// dışa verilir. Böylece şemaların ikinci bir kopyası tutulmaz.
if (typeof db === 'undefined') {
  module.exports = { DB_NAME, SCHEMAS, TIMESERIES, INDEXES, SERVICE_INDEXES };
} else {
  apply(db.getSiblingDB(DB_NAME));
}
