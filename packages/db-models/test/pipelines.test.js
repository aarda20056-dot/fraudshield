// K4-06 stats pipeline üreticileri. İlk bölüm veritabanı istemez; ikinci bölüm TEST_MONGO_URI verilirse
// geçici bir veritabanında (fs_pipelines_test_<rastgele>) küçük bir veri kümesiyle dört pipeline'ı çalıştırır
// ve sonunda veritabanını siler.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const P = require('../pipelines/index.js');
const { mongoose } = require('../index.js');

const NOW = new Date('2026-12-09T12:00:00Z'); // çarşamba; hafta 2026-12-07 pazartesi başlar

/** Pipeline'daki tüm $-anahtarları (aşama ve ifade). */
function operators(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => operators(v, out));
  else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$')) out.add(k);
      operators(v, out);
    }
  }
  return out;
}

/** Aşama adları; $facet ve $lookup alt pipeline'ları dahil. */
function stages(pipeline, out = new Set()) {
  for (const stage of pipeline) {
    const [name] = Object.keys(stage);
    out.add(name);
    if (name === '$facet') Object.values(stage.$facet).forEach((sub) => stages(sub, out));
    if (name === '$lookup' && stage.$lookup.pipeline) stages(stage.$lookup.pipeline, out);
  }
  return out;
}

test('weekWindow: pazartesi başlangıç ve İstanbul gece yarısı', () => {
  const w = P.weekWindow(3, NOW);
  assert.deepEqual(w.weekStarts, ['2026-11-23', '2026-11-30', '2026-12-07']);
  assert.equal(w.startDay, '2026-11-23');
  assert.equal(w.endDay, '2026-12-14');
  assert.equal(w.start.toISOString(), '2026-11-22T21:00:00.000Z');
  assert.equal(w.end.toISOString(), '2026-12-13T21:00:00.000Z');
  // Pazar 23:30 İstanbul hâlâ eski hafta, pazartesi 00:30 yeni hafta.
  assert.deepEqual(P.weekWindow(1, new Date('2026-12-13T20:30:00Z')).weekStarts, ['2026-12-07']);
  assert.deepEqual(P.weekWindow(1, new Date('2026-12-13T21:30:00Z')).weekStarts, ['2026-12-14']);
});

test('normalizeParams: varsayılanlar ve sınırlar (§13.5)', () => {
  assert.deepEqual(P.normalizeParams(), { weeks: 8, limit: 10 });
  assert.deepEqual(P.normalizeParams({ weeks: '26', limit: '1' }), { weeks: 26, limit: 1 });
  for (const bad of [{ weeks: 0 }, { weeks: 27 }, { weeks: 2.5 }, { weeks: 'x' }, { limit: 51 }, { limit: 0 }]) {
    assert.throws(() => P.normalizeParams(bad), RangeError, JSON.stringify(bad));
  }
  assert.throws(() => P.summaryPipeline({ weeks: 30 }), RangeError);
});

test('dört stats ucu: kaynaklar §13.3 ile aynı, $match başta, yalnız yerleşik operatör', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(P.STATS).map(([k, v]) => [k, v.collection])),
    { summary: 'daily_stats', 'weekly-by-category': 'risk_events', 'top-reported-numbers': 'complaints', 'malicious-domains': 'messages' },
  );
  for (const [name, { build }] of Object.entries(P.STATS)) {
    const pipeline = build({ now: NOW });
    assert.ok(pipeline[0].$match, `${name}: ilk aşama $match`);
    const ops = operators(pipeline);
    assert.ok(!ops.has('$function') && !ops.has('$accumulator') && !ops.has('$where'), `${name}: kullanıcı fonksiyonu yok`);
    assert.ok(stages(pipeline).has('$facet'), `${name}: tek belge döner ($facet)`);
  }
  const weekly = JSON.stringify(P.weeklyByCategoryPipeline({ now: NOW }));
  assert.match(weekly, /"unit":"week","startOfWeek":"monday","timezone":"Europe\/Istanbul"/);
});

test('zorunlu dokuz aşamanın her biri en az bir pipeline\'da', () => {
  const all = new Set();
  const list = [
    ...Object.values(P.STATS).map(({ build }) => build({ now: NOW })),
    P.crossCheckPipeline({ now: NOW, mediumThreshold: 40, highThreshold: 70 }),
    P.categoryTreePipeline(),
    P.movingAveragePipeline({ now: NOW }),
    P.rebuildDailyStatsPipeline({ into: { db: 'x', coll: 'y' } }),
  ];
  list.forEach((p) => stages(p, all));
  for (const s of ['$match', '$group', '$lookup', '$unwind', '$facet', '$bucket', '$graphLookup', '$setWindowFields', '$merge']) {
    assert.ok(all.has(s), s);
  }
  assert.throws(() => P.crossCheckPipeline({ mediumThreshold: 70, highThreshold: 40 }), RangeError);
});

const URI = process.env.TEST_MONGO_URI;
const DB_NAME = `fs_pipelines_test_${crypto.randomBytes(4).toString('hex')}`;

test('MongoDB ile pipeline sonuçları', { skip: !URI && 'TEST_MONGO_URI verilmedi' }, async (t) => {
  const conn = await mongoose.createConnection(URI, { dbName: DB_NAME }).asPromise();
  const db = conn.db;
  t.after(async () => {
    await db.dropDatabase();
    await conn.close();
  });
  const run = async (name, params = {}) => {
    const { collection, build } = P.STATS[name];
    const out = await db.collection(collection).aggregate(build({ now: NOW, ...params })).toArray();
    assert.equal(out.length, 1, `${name} tek belge döner`);
    return out[0];
  };

  await t.test('veri yokken de yanıt biçimi tam (sıfırlar, boş diziler)', async () => {
    await db.createCollection('risk_events', { timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'hours' } });
    assert.deepEqual(await run('summary', { weeks: 2 }), {
      weeks: 2, total: 0, byLabel: { normal: 0, advertisement: 0, fraud: 0 },
      byRiskLevel: { low: 0, medium: 0, high: 0 }, fraudRate: 0, activeModelVersion: null,
    });
    assert.deepEqual(await run('weekly-by-category', { weeks: 2 }), { weeks: 2, weekStarts: ['2026-11-30', '2026-12-07'], series: [] });
    assert.deepEqual(await run('top-reported-numbers', { weeks: 2, limit: 3 }), { weeks: 2, limit: 3, items: [] });
    assert.deepEqual(await run('malicious-domains'), { weeks: 8, limit: 10, items: [] });
  });

  await db.collection('daily_stats').insertMany([
    { _id: '2026-12-07', totals: { count: 10, label: { normal: 6, advertisement: 2, fraud: 2 }, riskLevel: { low: 7, medium: 1, high: 2 } } },
    { _id: '2026-12-09', totals: { count: 5, label: { normal: 4, fraud: 1 }, riskLevel: { low: 4, high: 1 } } },
    { _id: '2026-11-01', totals: { count: 99, label: { fraud: 99 }, riskLevel: { high: 99 } } }, // pencere dışı
  ]);
  await db.collection('model_versions').insertMany([{ version: 'v1.0', isActive: false }, { version: 'v1.1', isActive: true }]);
  await db.collection('scam_categories').insertMany([
    { slug: 'phishing', name: 'Oltalama', ancestors: [] },
    { slug: 'credential-request', name: 'Şifre / kimlik isteme', ancestors: ['phishing', 'bank-phishing'] },
    { slug: 'other', name: 'Diğer', ancestors: [] },
  ]);
  const ev = (iso, category, label = 'fraud') => ({ ts: new Date(iso), meta: { label, riskLevel: 'high', channel: 'sms', category }, riskScore: 90 });
  await db.collection('risk_events').insertMany([
    ev('2026-12-01T10:00:00Z', 'credential-request'),
    ev('2026-12-06T20:59:00Z', 'credential-request'), // pazar 23:59 İstanbul → 30 Kasım haftası
    ev('2026-12-06T21:00:00Z', 'credential-request'), // pazartesi 00:00 İstanbul → 7 Aralık haftası
    ev('2026-12-08T10:00:00Z', 'other'),
    ev('2026-12-08T10:00:00Z', 'other', 'normal'), // fraud değil, sayılmaz
  ]);
  const at = (iso) => new Date(iso);
  await db.collection('complaints').insertMany([
    { reportedNumber: '+905550001023', createdAt: at('2026-12-01T09:00:00Z') },
    { reportedNumber: '+905550001023', createdAt: at('2026-12-08T09:00:00Z') },
    { reportedNumber: '+905550001023', createdAt: at('2026-12-08T10:00:00Z') },
    { reportedNumber: '+905559998877', createdAt: at('2026-12-08T11:00:00Z') },
    { reportedNumber: null, createdAt: at('2026-12-08T11:00:00Z') },
  ]);
  await db.collection('reported_numbers').insertOne({ number: '+905550001023', reportCount: 31, firstReportedAt: at('2026-10-02T08:14:00Z') });
  const msg = (iso, links) => ({ createdAt: at(iso), links });
  await db.collection('messages').insertMany([
    msg('2026-12-08T09:00:00Z', [
      { url: 'http://Guvenli-Giris.example/dogrula', verdict: 'malicious' },
      { url: 'https://temiz.example/', verdict: 'clean' },
    ]),
    msg('2026-12-08T09:05:00Z', [{ url: 'https://user@guvenli-giris.example:8443/x?y=1', verdict: 'malicious' }]),
    msg('2026-12-08T09:10:00Z', [{ url: 'https://kargo-takip.test/ode', verdict: 'malicious' }]),
    msg('2026-12-08T09:15:00Z', [{ url: 'https://unknown.test/', verdict: 'unknown' }]),
  ]);
  await db.collection('blacklisted_domains').insertMany([
    { domain: 'guvenli-giris.example', source: 'safe_browsing', isActive: true },
    { domain: 'guvenli-giris.example', source: 'seed', isActive: true },
    { domain: 'kargo-takip.test', source: 'seed', isActive: false },
  ]);

  await t.test('summary: daily_stats penceresi, fraudRate ve etkin model', async () => {
    assert.deepEqual(await run('summary', { weeks: 2 }), {
      weeks: 2, total: 15, byLabel: { normal: 10, advertisement: 2, fraud: 3 },
      byRiskLevel: { low: 11, medium: 1, high: 3 }, fraudRate: 0.2, activeModelVersion: 'v1.1',
    });
  });

  await t.test('weekly-by-category: İstanbul haftası, 0 doldurma, ad ve üst kategori', async () => {
    const body = await run('weekly-by-category', { weeks: 3 });
    assert.deepEqual(body.weekStarts, ['2026-11-23', '2026-11-30', '2026-12-07']);
    assert.deepEqual(body.series, [
      { slug: 'credential-request', name: 'Şifre / kimlik isteme', parentSlug: 'bank-phishing', counts: [0, 2, 1] },
      { slug: 'other', name: 'Diğer', parentSlug: null, counts: [0, 0, 1] },
    ]);
  });

  await t.test('top-reported-numbers: maske, haftalar, limit ve tüm zamanlar sayacı', async () => {
    const body = await run('top-reported-numbers', { weeks: 2, limit: 1 });
    assert.deepEqual(body, {
      weeks: 2, limit: 1,
      items: [{
        maskedNumber: '+90 5** *** ** 23', total: 3,
        weeks: [{ weekStart: '2026-11-30', count: 1 }, { weekStart: '2026-12-07', count: 2 }],
        reportCount: 31, firstReportedAt: new Date('2026-10-02T08:14:00Z'),
      }],
    });
    const two = await run('top-reported-numbers', { weeks: 2, limit: 5 });
    assert.deepEqual(two.items[1], { maskedNumber: '+90 5** *** ** 77', total: 1, weeks: [{ weekStart: '2026-12-07', count: 1 }] }, 'reported_numbers kaydı yoksa reportCount/firstReportedAt yazılmaz (sözleşmede null değil)');
  });

  await t.test('malicious-domains: alan adı çıkarma ve kara liste kaynağı', async () => {
    assert.deepEqual(await run('malicious-domains', { weeks: 1 }), {
      weeks: 1, limit: 10,
      items: [
        { domain: 'guvenli-giris.example', count: 2, isBlacklisted: true, blacklistSource: 'seed' },
        { domain: 'kargo-takip.test', count: 1, isBlacklisted: false, blacklistSource: null },
      ],
    });
  });
});

// K4-07 koruma testi: kullanıcı tanımlı fonksiyonlar yalnız mongosh kanıtındadır (db/evidence/udf.js).
// pipelines/ altına $function, $accumulator ya da $where girerse bu test başarısız olur.
test('koruma: pipelines/ içinde $function, $accumulator, $where yok (K4-07)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const UDF = /\$(function|accumulator|where)\b/;
  const dir = path.join(__dirname, '..', 'pipelines');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    // Yorumlar çıkarılır: açıklamalarda operatör adının geçmesi serbest, kodda geçmesi yasak.
    const code = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, UDF, `${file} kaynak kodunda kullanıcı tanımlı fonksiyon var`);
  }
  // Üretilen her pipeline da taranır (kod dinamik olarak eklese bile yakalanır).
  const built = [
    ...Object.values(P.STATS).map(({ build }) => build({ now: NOW })),
    P.crossCheckPipeline({ now: NOW, mediumThreshold: 40, highThreshold: 70 }),
    P.categoryTreePipeline(),
    P.movingAveragePipeline({ now: NOW }),
    P.rebuildDailyStatsPipeline({ into: { db: 'x', coll: 'y' } }),
  ];
  for (const pipeline of built) {
    const ops = operators(pipeline);
    for (const op of ['$function', '$accumulator', '$where']) assert.ok(!ops.has(op), `${op} bir pipeline'da üretildi`);
  }
  // Testin kendisi çalışıyor mu: udf.js'teki gövde yakalanmalı.
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'db', 'evidence', 'udf.js'), 'utf8'), UDF);
});
