#!/usr/bin/env node
// K4-05 tutarlılık denetimi (#41 madde 4). Seed'den sonra: npm run seed:check
// Bağlantı seed.js ile aynı (SEED_MONGO_URI ya da .env). Bir uyumsuzluk bile varsa çıkış kodu 1.
//  1) yetim referans 0
//  2) daily_stats toplamları = analysis_results (ve kanal için messages) sayıları
//  3) her riskLevel kendi riskScore bandında (eşikler settings'ten)
//  4) her kategori değeri bir scam_categories.slug ('other' dahil)
//  5) notifications.payload mesaj metni ya da link taşımıyor
//  6) scam_patterns = Kişi 1'in dosyası, roles = api-conventions §4
//  7) koleksiyon başına belge sayısı (training_samples ve model_versions dahil)
'use strict';

const { MongoClient } = require('mongodb');
const { resolveUri, SEEDED, UNTOUCHED } = require('./seed.js');
const R = require('./lib/reference.js');

const TZ = 'Europe/Istanbul';
const PAYLOAD_KEYS = {
  HIGH_RISK_DETECTED: ['messageId', 'riskScore', 'riskLevel', 'label'],
  FAMILY_INVITE: ['groupId', 'email', 'token'],
  COMPLAINT_STATUS_CHANGED: ['complaintId', 'complaintNo', 'status'],
};

/** from koleksiyonundaki localField değerlerinden `to`da karşılığı olmayanların sayısı. */
async function orphans(db, from, localField, to, foreignField = '_id', match = {}) {
  // Dizi alanları (members[], matchedPatternIds[]) önce açılır: her eleman ayrı denetlenir.
  const arrayField = localField.includes('.') ? localField.split('.')[0] : localField;
  const pipeline = [{ $match: { ...match, [localField]: { $ne: null } } }, { $unwind: `$${arrayField}` }];
  pipeline.push(
    { $lookup: { from: to, localField, foreignField, as: 'hit', pipeline: [{ $project: { _id: 1 } }, { $limit: 1 }] } },
    { $match: { hit: { $size: 0 } } },
    { $count: 'n' },
  );
  const [row] = await db.collection(from).aggregate(pipeline, { allowDiskUse: true }).toArray();
  return row?.n ?? 0;
}

async function main() {
  const client = new MongoClient(resolveUri(), { appName: 'fraudshield-seed-check' });
  await client.connect();
  const db = client.db();
  const problems = [];
  const report = (title, value, ok = value === 0) => {
    console.log(`${ok ? 'OK ' : 'HATA'}  ${title.padEnd(70)} ${value}`);
    if (!ok) problems.push(title);
  };

  try {
    console.log('# 1) Yetim referans (0 olmalı)');
    const refs = [
      ['messages', 'userId', 'users'],
      ['analysis_results', 'messageId', 'messages'],
      ['analysis_results', 'userId', 'users'],
      ['analysis_results', 'matchedPatternIds', 'scam_patterns'],
      ['devices', 'userId', 'users'],
      ['sessions', 'userId', 'users'],
      ['sessions', 'deviceId', 'devices'],
      ['family_groups', 'ownerId', 'users'],
      ['family_groups', 'members.userId', 'users'],
      ['complaints', 'userId', 'users'],
      ['complaints', 'messageId', 'messages'],
      ['complaints', 'reportedNumber', 'reported_numbers', 'number'],
      ['complaints', 'complaintNo', 'institution_complaints', 'complaintNo'],
      ['institution_complaints', 'complaintNo', 'complaints', 'complaintNo'],
      ['reported_numbers', 'number', 'complaints', 'reportedNumber'],
      ['notifications', 'userId', 'users'],
      ['user_feedback', 'userId', 'users'],
      ['user_feedback', 'messageId', 'messages'],
      ['user_feedback', 'reviewedBy', 'users'],
      ['audit_logs', 'actorId', 'users'],
      ['scam_categories', 'parentId', 'scam_categories'],
      ['users', 'role', 'roles', 'name'],
    ];
    for (const [from, field, to, foreign] of refs) {
      report(`${from}.${field} → ${to}.${foreign ?? '_id'}`, await orphans(db, from, field, to, foreign));
    }
    // payload içindeki kimlikler metin olarak durur: ObjectId'ye çevirip bak.
    for (const [eventType, key, to] of [
      ['HIGH_RISK_DETECTED', 'messageId', 'messages'], ['FAMILY_INVITE', 'groupId', 'family_groups'],
      ['COMPLAINT_STATUS_CHANGED', 'complaintId', 'complaints'],
    ]) {
      const [row] = await db.collection('notifications').aggregate([
        { $match: { eventType } },
        { $lookup: { from: to, let: { id: { $toObjectId: `$payload.${key}` } }, pipeline: [{ $match: { $expr: { $eq: ['$_id', '$$id'] } } }, { $project: { _id: 1 } }], as: 'hit' } },
        { $match: { hit: { $size: 0 } } }, { $count: 'n' },
      ]).toArray();
      report(`notifications.payload.${key} (${eventType}) → ${to}._id`, row?.n ?? 0);
    }
    const [mismatchUser] = await db.collection('analysis_results').aggregate([
      { $lookup: { from: 'messages', localField: 'messageId', foreignField: '_id', as: 'm', pipeline: [{ $project: { userId: 1, analysis: 1 } }] } },
      { $unwind: '$m' },
      { $match: { $expr: { $or: [{ $ne: ['$userId', '$m.userId'] }, { $ne: ['$riskScore', '$m.analysis.riskScore'] }, { $ne: ['$label', '$m.analysis.label'] }] } } },
      { $count: 'n' },
    ]).toArray();
    report('analysis_results ile messages.analysis/userId farklı', mismatchUser?.n ?? 0);
    // messages ↔ analysis_results bire bir: ileri yön yukarıda 0; sayılar ve tekil messageId eşitse geri yön de tamdır.
    const messageCount = await db.collection('messages').countDocuments({});
    const distinctAnalysed = (await db.collection('analysis_results').aggregate([{ $group: { _id: '$messageId' } }, { $count: 'n' }], { allowDiskUse: true }).toArray())[0]?.n ?? 0;
    report('analysis_results kaydı olmayan mesaj', messageCount - distinctAnalysed);
    const [badCount] = await db.collection('reported_numbers').aggregate([
      { $lookup: { from: 'complaints', localField: 'number', foreignField: 'reportedNumber', as: 'c', pipeline: [{ $project: { _id: 1 } }] } },
      { $match: { $expr: { $ne: ['$reportCount', { $size: '$c' }] } } }, { $count: 'n' },
    ]).toArray();
    report('reported_numbers.reportCount ≠ complaints sayısı', badCount?.n ?? 0);

    console.log('\n# 2) daily_stats = analysis_results (gün sınırı Europe/Istanbul)');
    const fromResults = await db.collection('analysis_results').aggregate([
      { $group: {
        _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: TZ } },
        count: { $sum: 1 }, riskScoreSum: { $sum: '$riskScore' },
        normal: { $sum: { $cond: [{ $eq: ['$label', 'normal'] }, 1, 0] } },
        advertisement: { $sum: { $cond: [{ $eq: ['$label', 'advertisement'] }, 1, 0] } },
        fraud: { $sum: { $cond: [{ $eq: ['$label', 'fraud'] }, 1, 0] } },
        low: { $sum: { $cond: [{ $eq: ['$riskLevel', 'low'] }, 1, 0] } },
        medium: { $sum: { $cond: [{ $eq: ['$riskLevel', 'medium'] }, 1, 0] } },
        high: { $sum: { $cond: [{ $eq: ['$riskLevel', 'high'] }, 1, 0] } },
      } },
    ], { allowDiskUse: true }).toArray();
    const fromMessages = new Map((await db.collection('messages').aggregate([
      { $group: { _id: { d: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: TZ } }, c: '$channel' }, n: { $sum: 1 } } },
    ], { allowDiskUse: true }).toArray()).map((r) => [`${r._id.d}:${r._id.c}`, r.n]));
    const stats = new Map((await db.collection('daily_stats').find({}).toArray()).map((d) => [d._id, d]));
    let dayMismatches = 0;
    for (const r of fromResults) {
      const t = stats.get(r._id)?.totals;
      const same = t && t.count === r.count && t.riskScoreSum === r.riskScoreSum
        && ['normal', 'advertisement', 'fraud'].every((k) => (t.label?.[k] ?? 0) === r[k])
        && ['low', 'medium', 'high'].every((k) => (t.riskLevel?.[k] ?? 0) === r[k])
        && ['sms', 'whatsapp', 'email'].every((k) => (t.channel?.[k] ?? 0) === (fromMessages.get(`${r._id}:${k}`) ?? 0));
      if (!same) dayMismatches += 1;
    }
    dayMismatches += [...stats.keys()].filter((day) => !fromResults.some((r) => r._id === day)).length;
    report(`daily_stats günleri (${stats.size}) içinde analysis_results ile uyuşmayan`, dayMismatches);
    const hourlyBad = [...stats.values()].filter((d) => Object.values(d.hourly ?? {}).reduce((s, h) => s + h.count, 0) !== d.totals.count).length;
    report('hourly toplamı totals.count ile uyuşmayan gün', hourlyBad);
    const events = await db.collection('risk_events').countDocuments({});
    const results = await db.collection('analysis_results').countDocuments({});
    report(`risk_events (${events}) - analysis_results (${results})`, events - results);

    console.log('\n# 3) riskLevel bandı (settings eşikleri)');
    const medium = (await db.collection('settings').findOne({ _id: 'risk.mediumThreshold' }))?.value;
    const high = (await db.collection('settings').findOne({ _id: 'risk.highThreshold' }))?.value;
    const outOfBand = (scoreField, levelField) => ({ $or: [
      { [levelField]: 'low', [scoreField]: { $gte: medium } },
      { [levelField]: 'medium', $or: [{ [scoreField]: { $lt: medium } }, { [scoreField]: { $gte: high } }] },
      { [levelField]: 'high', [scoreField]: { $lt: high } },
    ] });
    report(`analysis_results bandı dışında (eşikler ${medium}/${high})`, await db.collection('analysis_results').countDocuments(outOfBand('riskScore', 'riskLevel')));
    report('messages.analysis bandı dışında', await db.collection('messages').countDocuments(outOfBand('analysis.riskScore', 'analysis.riskLevel')));
    report('risk_events bandı dışında', await db.collection('risk_events').countDocuments(outOfBand('riskScore', 'meta.riskLevel')));
    report('malicious linkli olup riskScore < high', await db.collection('messages').countDocuments({ links: { $elemMatch: { verdict: 'malicious' } }, 'analysis.riskScore': { $lt: high } }));

    console.log("\n# 4) Kategori değerleri scam_categories.slug içinde ('other' dahil)");
    const slugs = await db.collection('scam_categories').distinct('slug');
    report("scam_categories içinde 'other' yok", slugs.includes('other') ? 0 : 1);
    for (const [collection, field] of [
      ['scam_patterns', 'categorySlug'], ['risk_events', 'meta.category'], ['complaints', 'category'],
      ['institution_complaints', 'category'], ['education_contents', 'categorySlug'], ['analysis_results', 'triggers.category'],
    ]) {
      const values = await db.collection(collection).distinct(field);
      const unknown = values.filter((v) => !slugs.includes(v));
      report(`${collection}.${field} (${values.length} farklı değer) ağaçta olmayan`, unknown.length);
    }

    console.log('\n# 5) notifications.payload mesaj metni taşımıyor');
    let payloadBad = 0;
    for (const [eventType, keys] of Object.entries(PAYLOAD_KEYS)) {
      payloadBad += await db.collection('notifications').countDocuments({
        eventType, $expr: { $not: { $setIsSubset: [{ $map: { input: { $objectToArray: '$payload' }, in: '$$this.k' } }, keys] } },
      });
    }
    report('izin verilen anahtarların dışında alan taşıyan payload', payloadBad);
    report("title/body içinde 'http' geçen bildirim (şablon dışı link)", await db.collection('notifications').countDocuments({
      $or: [{ title: /https?:\/\/(?!localhost)/ }, { body: /https?:\/\/(?!localhost)/ }],
    }));

    console.log('\n# 6) Tek kaynakla eşitlik');
    const file = R.readPatternFile();
    const stored = await db.collection('scam_patterns').find({}, { projection: { _id: 0 } }).toArray();
    const byCode = new Map(stored.map((p) => [p.code, p]));
    const patternDiff = file.filter((p) => JSON.stringify(byCode.get(p.code)) !== JSON.stringify(p)).length + Math.abs(stored.length - file.length);
    report(`scam_patterns (${stored.length}) ile kalıp dosyası (${file.length}) farkı`, patternDiff);
    const table = R.readPermissionTable();
    let roleDiff = 0;
    for (const name of ['user', 'admin']) {
      const doc = await db.collection('roles').findOne({ name });
      if (!doc || [...doc.permissions].sort().join() !== [...table[name]].sort().join()) roleDiff += 1;
    }
    report('roles ile api-conventions §4 farkı', roleDiff);

    console.log('\n# 7) Belge sayıları');
    for (const name of [...SEEDED, ...UNTOUCHED].sort()) {
      const n = await db.collection(name).countDocuments({});
      console.log(`${name.padEnd(26)} ${String(n).padStart(6)}${UNTOUCHED.includes(name) ? '  (seed dokunmaz, yalnız Kişi 1)' : ''}`);
    }
    const empty = [];
    for (const name of SEEDED) if ((await db.collection(name).estimatedDocumentCount()) === 0) empty.push(name);
    report(`boş seed koleksiyonu (${SEEDED.length} koleksiyondan)`, empty.length);

    console.log(problems.length ? `\nSONUÇ: ${problems.length} uyumsuzluk` : '\nSONUÇ: 0 yetim, 0 uyumsuzluk');
  } finally {
    await client.close();
  }
  if (problems.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`denetim başarısız: ${error.message}`);
  process.exit(1);
});
