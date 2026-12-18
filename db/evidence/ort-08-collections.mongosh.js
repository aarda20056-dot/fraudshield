// ORT-08: 24 koleksiyonun her biri için belge sayısı ve bir örnek belge.
//
// Uçtan uca akış (npm run test:e2e) koştuktan sonra admin kullanıcısıyla çalıştırılır:
//   docker cp db/evidence/ort-08-collections.mongosh.js fraudshield-mongo:/tmp/ort-08.js
//   docker exec fraudshield-mongo sh -c 'mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" \
//     --authenticationDatabase admin --file /tmp/ort-08.js'
// Başka bir veritabanı için: docker exec -e FS_DB_NAME=<ad> ...
//
// Yalnız okur. Örnek belge bir izin listesiyle (SAFE) yazılır: çıktıya yalnız listedeki alanlar
// girer, listede olmayan her alan (yeni eklenenler dahil) kendiliğinden dışarıda kalır.
// Listede yalnız yaprak yollar var: bir üst nesne (preferences, meta, settings.value) bütün
// olarak alınmaz, böylece içine sonradan eklenen alan da gizli kalır. Yaprakta yalnız düz değer
// (sayı, metin, mantıksal, tarih, kimlik, null) ya da düz değerlerden oluşan dizi basılır; nesne
// çıkarsa yerine [gizli] yazılır. settings.value yalnız bilinen sayısal ayarlarda gösterilir.
// Listeye kimlik, enum, sayı ve tarih alanları alındı. Kişiyi tanıtabilecek ya da serbest metin
// taşıyan alanlar bilerek yok: e-posta, ad, telefon numarası, gönderen, mesaj metni, konu,
// bağlantı adresi, IP, tarayıcı bilgisi, davet e-postası ve token'ı, parola özeti, belirteç özeti,
// bildirim içeriği (payload/title/body), denetim ayrıntısı, ham SOAP zarfı, not ve hata metinleri.
// Sınama: db/evidence/ort-08-collections.selftest.sh, bu alanlara sahte değer yazıp çıktıda arar.

const DB_NAME = process.env.FS_DB_NAME || 'fraudshield';
const t = db.getSiblingDB(DB_NAME);

// koleksiyon → örnek belgede gösterilecek alanlar (MongoDB projeksiyonu, noktalı yol desteklenir)
const SAFE = {
  users: ['role', 'preferences.notifications.email', 'preferences.notifications.inApp', 'preferences.shareMessageText',
    'lastLoginAt', 'createdAt', 'updatedAt'],
  roles: ['name', 'permissions', 'createdAt'],
  devices: ['userId', 'lastSeenAt', 'createdAt'],
  sessions: ['userId', 'deviceId', 'expiresAt', 'createdAt'],
  family_groups: ['ownerId', 'members.userId', 'members.role', 'members.joinedAt', 'invites.role', 'invites.expiresAt', 'invites.acceptedAt', 'createdAt', 'updatedAt'],
  messages: ['userId', 'channel', 'senderKind', 'countryCode', 'analysis.label', 'analysis.riskScore',
    'analysis.riskLevel', 'analysis.modelVersion', 'links.verdict', 'links.source', 'createdAt'],
  analysis_results: ['messageId', 'userId', 'label', 'probabilities.normal', 'probabilities.advertisement',
    'probabilities.fraud', 'riskScore', 'riskLevel', 'modelVersion',
    'triggers.category', 'triggers.weight', 'triggers.patternCode', 'matchedPatternIds', 'familyNotified', 'steps.name', 'steps.durationMs', 'createdAt'],
  user_feedback: ['userId', 'messageId', 'isCorrect', 'suggestedLabel', 'status', 'reviewedBy', 'reviewedAt',
    'usedInModelVersion', 'createdAt', 'updatedAt'],
  link_checks: ['verdict', 'source', 'checkedAt', 'expiresAt'],
  blacklisted_domains: ['source', 'isActive', 'addedAt', 'expiresAt'],
  scam_categories: ['slug', 'name', 'parentId', 'ancestors', 'level'],
  scam_patterns: ['code', 'categorySlug', 'type', 'weight', 'isActive'],
  complaints: ['userId', 'messageId', 'category', 'complaintNo', 'status', 'statusHistory.status', 'statusHistory.at',
    'createdAt', 'updatedAt', 'lastSyncedAt'],
  institution_complaints: ['complaintNo', 'category', 'status', 'receivedAt', 'updatedAt'],
  reported_numbers: ['reportCount', 'firstReportedAt', 'lastReportedAt'],
  notifications: ['userId', 'eventType', 'channel', 'status', 'attempts', 'nextAttemptAt', 'readAt', 'sentAt', 'createdAt'],
  notification_templates: ['eventType', 'channel', 'variables', 'updatedAt'],
  training_samples: ['sampleId', 'label', 'source', 'split', 'datasetVersion', 'createdAt'],
  model_versions: ['version', 'algorithm', 'datasetVersion', 'classCounts.normal', 'classCounts.advertisement',
    'classCounts.fraud', 'metrics.macroF1', 'isActive', 'trainedAt'],
  daily_stats: ['totals.count', 'totals.riskScoreSum', 'totals.label.normal', 'totals.label.advertisement',
    'totals.label.fraud', 'totals.riskLevel.low', 'totals.riskLevel.medium', 'totals.riskLevel.high', 'totals.channel.sms',
    'totals.channel.whatsapp', 'totals.channel.email', 'updatedAt'],
  risk_events: ['ts', 'meta.label', 'meta.riskLevel', 'meta.channel', 'meta.category', 'riskScore'],
  audit_logs: ['actorId', 'actorRole', 'action', 'resource.type', 'requestId', 'at'],
  education_contents: ['slug', 'title', 'categorySlug', 'tags', 'publishedAt', 'updatedAt'],
  settings: ['value', 'updatedAt'],
};
const EXPECTED = Object.keys(SAFE);
// settings.value Mixed'tir: yalnız bu anahtarlarda ve sayıysa basılır, diğer her durumda [gizli].
const NUMERIC_SETTINGS = ['risk.mediumThreshold', 'risk.highThreshold'];
const HIDDEN = '[gizli]';

function projection(fields) {
  return Object.fromEntries(fields.map((f) => [f, 1]));
}

function isScalar(v) {
  return v === null || ['string', 'number', 'boolean'].includes(typeof v) || v instanceof Date || Boolean(v && v._bsontype);
}

// Belgeden yalnız listedeki yaprak yolları kopyalar. Dizi içindeki yollar öğe öğe izlenir.
// Yaprakta nesne (ya da nesne içeren dizi) varsa değer yerine [gizli] yazılır.
function pickPath(src, parts, dst) {
  if (src === undefined || src === null || typeof src !== 'object') return;
  const [head, ...rest] = parts;
  if (Array.isArray(src)) return; // yolun ortasında beklenmeyen dizi: hiçbir şey alınmaz
  if (!(head in src)) return;
  const v = src[head];
  if (!rest.length) {
    if (isScalar(v)) dst[head] = v;
    else if (Array.isArray(v) && v.every(isScalar)) dst[head] = v;
    else dst[head] = HIDDEN;
    return;
  }
  if (Array.isArray(v)) {
    const out = Array.isArray(dst[head]) ? dst[head] : v.map(() => ({}));
    v.forEach((item, i) => {
      if (item && typeof item === 'object' && !Array.isArray(item) && !item._bsontype) pickPath(item, rest, out[i]);
    });
    dst[head] = out;
    return;
  }
  if (v === null || typeof v !== 'object' || v._bsontype || v instanceof Date) return;
  dst[head] = dst[head] && typeof dst[head] === 'object' ? dst[head] : {};
  pickPath(v, rest, dst[head]);
}

function pick(doc, fields, name) {
  const out = { _id: isScalar(doc._id) ? doc._id : HIDDEN };
  for (const f of fields) pickPath(doc, f.split('.'), out);
  if (name === 'settings' && 'value' in out) {
    if (!(NUMERIC_SETTINGS.includes(doc._id) && typeof doc.value === 'number')) out.value = HIDDEN;
  }
  return out;
}

// Dizilerin yalnız ilk iki öğesi; derinlik sınırı.
function shorten(value, depth = 0) {
  if (Array.isArray(value)) {
    const head = value.slice(0, 2).map((v) => shorten(v, depth + 1));
    return value.length > 2 ? [...head, `… (+${value.length - 2})`] : head;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    if (depth > 3) return '…';
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v, depth + 1)]));
  }
  return value;
}

const present = t.getCollectionInfos({ name: { $not: /^system\./ } }, { nameOnly: false });
const byName = new Map(present.map((c) => [c.name, c.type]));

print(`# ${DB_NAME}: 24 koleksiyon, belge sayısı ve örnek (${new Date().toISOString()})`);
print(`# mongo ${db.version()}`);
print('');
let missing = 0;
let empty = 0;
for (const name of EXPECTED) {
  if (!byName.has(name)) { print(`${name.padEnd(24)} YOK`); missing += 1; continue; }
  const n = t.getCollection(name).countDocuments({});
  if (n === 0) empty += 1;
  print(`${name.padEnd(24)} ${byName.get(name).padEnd(10)} countDocuments=${n}`);
}
const extra = [...byName.keys()].filter((n) => !EXPECTED.includes(n) && byName.get(n) !== 'view');
print('');
print(`beklenen: ${EXPECTED.length}, eksik: ${missing}, boş: ${empty}, beklenmeyen: ${extra.length ? extra.join(', ') : '-'}`);

print('');
print('## Örnek belgeler (en son yazılan; yalnız SAFE listesindeki alanlar)');
for (const name of EXPECTED) {
  if (!byName.has(name)) continue;
  const sort = byName.get(name) === 'timeseries' ? { ts: -1 } : { _id: -1 };
  const doc = t.getCollection(name).find({}, projection(SAFE[name])).sort(sort).limit(1).toArray()[0];
  print('');
  print(`### ${name}`);
  print(doc ? EJSON.stringify(shorten(pick(doc, SAFE[name], name)), null, 2, { relaxed: true }) : '(boş)');
}
