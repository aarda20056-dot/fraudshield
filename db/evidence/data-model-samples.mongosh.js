// K4-02 kanıtı: docs/nosql/samples/collections/*.json örnek belgelerini ayrı bir deneme
// veritabanına (fraudshield_k4_samples) yükler ve "5 farklı veri modeli = belge modelleme
// biçimleri" tablosunun dokuz satırını birer sorguyla gösterir.
// Asıl fraudshield veritabanına dokunmaz. APPLY_SCHEMA=1 verilirse koleksiyonlar önce
// db/init/01-collections.js ile doğrulayıcılarıyla açılır (K4-03 kanıtı).
//
// Çalıştırma (depo kökünden, mongo konteyneri ayaktayken):
//   bash db/evidence/data-model-samples.sh
// Betik SAMPLES_DIR ortam değişkenindeki klasörü okur (varsayılan /repo/docs/nosql/samples/collections).

const SAMPLES_DIR = process.env.SAMPLES_DIR || '/repo/docs/nosql/samples/collections';
const fs = require('fs');
const path = require('path');

const sdb = db.getSiblingDB('fraudshield_k4_samples');
sdb.dropDatabase();

if (process.env.APPLY_SCHEMA === '1') {
  globalThis.FS_TARGET_DB = 'fraudshield_k4_samples';
  load('/repo/db/init/01-collections.js');
  print('');
} else {
  // risk_events time-series koleksiyonudur ve ilk insert'ten önce açılmalıdır.
  sdb.createCollection('risk_events', { timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'hours' } });
}

const files = fs.readdirSync(SAMPLES_DIR).filter((f) => f.endsWith('.json')).sort();
print(`# Örnek belge yükleme (${files.length} dosya)\n`);
let total = 0;
for (const f of files) {
  const name = path.basename(f, '.json');
  const docs = EJSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, f), 'utf8'));
  const r = sdb.getCollection(name).insertMany(docs);
  total += Object.keys(r.insertedIds).length;
  print(`${name.padEnd(24)} ${Object.keys(r.insertedIds).length}`);
}
const infos = sdb.getCollectionInfos({}, { nameOnly: false }).filter((c) => !c.name.startsWith('system.'));
const normal = infos.filter((c) => c.type === 'collection').length;
const ts = infos.filter((c) => c.type === 'timeseries').map((c) => c.name);
print(`\ntoplam belge: ${total}`);
print(`koleksiyon: ${normal} collection + ${ts.length} timeseries (${ts.join(', ')}) = ${normal + ts.length}`);

const show = (title, value) => {
  print(`\n## ${title}`);
  print(EJSON.stringify(value, null, 2, { relaxed: true }));
};

print('\n# Dokuz modelleme biçimi, birer kanıt sorgusu');

show('1) Bire bir gömülü — users.preferences',
  sdb.users.find({ 'preferences.notifications.inApp': true }, { _id: 0, email: 1, preferences: 1 }).toArray());

show('2a) Bire çok gömülü — messages.links[] ($elemMatch)',
  sdb.messages.find({ links: { $elemMatch: { verdict: 'malicious' } } }, { _id: 0, channel: 1, links: 1 }).toArray());
show('2b) Bire çok gömülü — family_groups.members[] (guardian üyeler)',
  sdb.family_groups.aggregate([
    { $unwind: '$members' }, { $match: { 'members.role': 'guardian' } },
    { $project: { _id: 0, name: 1, guardian: '$members.userId', joinedAt: '$members.joinedAt' } },
  ]).toArray());

show('3) Bire çok referanslı — messages → users ($lookup)',
  sdb.messages.aggregate([
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
    { $group: { _id: { $first: '$user.email' }, messageCount: { $sum: 1 } } },
  ]).toArray());

show('4) Çoka çok — analysis_results.matchedPatternIds ↔ scam_patterns',
  sdb.analysis_results.aggregate([
    { $lookup: { from: 'scam_patterns', localField: 'matchedPatternIds', foreignField: '_id', as: 'patterns' } },
    { $project: { _id: 0, label: 1, patterns: { code: 1, categorySlug: 1, weight: 1 } } },
  ]).toArray());

show('5a) Ağaç — scam_categories, ata dizisiyle alt ağaç (ancestors)',
  sdb.scam_categories.find({ ancestors: 'phishing' }, { _id: 0, slug: 1, level: 1, ancestors: 1 }).toArray());
show('5b) Ağaç — $graphLookup ile kökten aşağı',
  sdb.scam_categories.aggregate([
    { $match: { slug: 'phishing' } },
    { $graphLookup: { from: 'scam_categories', startWith: '$_id', connectFromField: '_id',
      connectToField: 'parentId', as: 'descendants', depthField: 'depth' } },
    { $project: { _id: 0, slug: 1, descendants: { slug: 1, depth: 1 } } },
  ]).toArray());

const before = sdb.daily_stats.findOne({ _id: '2026-12-09' }).totals.count;
sdb.daily_stats.updateOne(
  { _id: '2026-12-09' },
  { $inc: { 'totals.count': 1, 'totals.label.fraud': 1, 'totals.riskLevel.high': 1, 'totals.channel.sms': 1, 'hourly.11.count': 1 },
    $set: { updatedAt: new Date() }, $setOnInsert: { date: ISODate('2026-12-08T21:00:00Z') } },
  { upsert: true });
show('6) Bucket — daily_stats günlük kova, $inc upsert (önce → sonra)',
  { before, after: sdb.daily_stats.findOne({ _id: '2026-12-09' }).totals.count });

show('7) Polimorfik — messages, kanala göre değişen alanlar',
  sdb.messages.aggregate([
    { $project: { _id: 0, channel: 1, fields: { $map: { input: { $objectToArray: '$$ROOT' }, in: '$$this.k' } } } },
    { $project: { channel: 1, channelSpecific: { $setDifference: ['$fields',
      ['_id', 'userId', 'channel', 'sender', 'text', 'analysis', 'links', 'createdAt']] } } },
    { $sort: { channel: 1 } },
  ]).toArray());

sdb.risk_events.insertOne({ ts: new Date(), meta: { label: 'normal', riskLevel: 'low', channel: 'whatsapp', category: 'other' }, riskScore: 8 });
show('8) Zaman serisi — risk_events (koleksiyon türü ve saatlik gruplama)', {
  type: sdb.getCollectionInfos({ name: 'risk_events' })[0].type,
  options: sdb.getCollectionInfos({ name: 'risk_events' })[0].options.timeseries,
  byCategory: sdb.risk_events.aggregate([{ $group: { _id: '$meta.category', n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
});

show('9) Anahtar-değer — settings',
  sdb.settings.find({ _id: { $in: ['risk.mediumThreshold', 'risk.highThreshold'] } }, { value: 1 }).toArray());

sdb.dropDatabase();
print('\n(deneme veritabanı fraudshield_k4_samples silindi)');
