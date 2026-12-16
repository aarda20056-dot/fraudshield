// K4-10 (#46): indekslerin önce/sonra ölçümü. db/evidence/10-performance.sh çalıştırır.
//   ortam: REPO_DIR (depo kökü, varsayılan /repo), NOW (stats penceresi), OUT_DIR (ham explain JSON'ları)
//
// Yöntem
//  - "Önce" = bu PR'dan önceki main: 02-indexes.js'teki indeksler hideIndex ile gizlenir (silinmez).
//    "Sonra" = unhideIndex. Gizli indeks bakımı sürer ama planlayıcı onu görmez; böylece indeksi yeniden
//    kurmadan iki durum karşılaştırılır. collMod (hidden) koleksiyonun plan önbelleğini de temizler.
//  - Her sorgu her durumda önce bir kez ısınma için, sonra 3 kez çalışır; süre 3 ölçümün ortancasıdır
//    (duvar saati, mongosh → mongod aynı makinede). Aşama/anahtar/belge sayıları explain('executionStats').
//  - Ölçüm yalıtılmıştır: fraudshield yalnız okunur. Gereken koleksiyonlar geçici bir veritabanına
//    (fs_k4_10_measure) kopyalanır; indeks gizleme, geçici indeksler (tmp_*) ve profiler yalnız kopyada
//    çalışır. Böylece fraudshield'in indeksleri, profiler düzeyi ve system.profile kayıtları değişmez.
//  - Kopya, deneme veritabanı ve sunucu genelindeki slowms ayarı, hata olsa da finally içinde
//    silinir / geri yüklenir. Hata senaryosu: db/evidence/performance-safety.sh (FAIL_AT=esr).
'use strict';

const REPO = process.env.REPO_DIR || '/repo';
const fs = require('fs');
const { pipelines, nowFromEnv } = require(`${REPO}/db/aggregations/common.js`);
const { INDEXES, SERVICE_INDEXES } = require(`${REPO}/db/init/01-collections.js`);
const { PERFORMANCE_INDEXES } = require(`${REPO}/db/init/02-indexes.js`);

const source = db.getSiblingDB('fraudshield'); // yalnız okunur
const target = db.getSiblingDB('fs_k4_10_measure'); // ölçüm kopyası, sonunda silinir
const scratch = db.getSiblingDB('fs_k4_10_scratch'); // §5 denemesi, sonunda silinir
const now = nowFromEnv();
const OUT_DIR = process.env.OUT_DIR || '';
const RUNS = 3;
const raw = {};

// ---------- yardımcılar ----------
function planStages(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.stage) out.push(node.indexName ? `${node.stage}(${node.indexName})` : node.stage);
  for (const key of ['inputStage', 'queryPlan']) planStages(node[key], out);
  for (const child of node.inputStages || []) planStages(child, out);
  return out;
}
function findKey(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const hit = findKey(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function timeIt(fn) {
  fn(); // ısınma
  const ms = [];
  for (let i = 0; i < RUNS; i += 1) {
    const t0 = Date.now();
    fn();
    ms.push(Date.now() - t0);
  }
  return { ms: median(ms), runs: ms };
}

const K4_10 = Object.entries(PERFORMANCE_INDEXES).flatMap(([coll, list]) => list.map(([, o]) => [coll, o.name]));
function setHidden(hidden) {
  for (const [coll, name] of K4_10) target.runCommand({ collMod: coll, index: { name, hidden } });
}

/** Bir sorgu tanımı: run() gerçek çalıştırma, explain() executionStats. */
function measure(q) {
  const ex = q.explain();
  const stats = findKey(ex, 'executionStats') || {};
  const { ms, runs } = timeIt(q.run);
  return {
    plan: planStages(findKey(ex, 'winningPlan')).join(' ← ') || '-',
    keys: stats.totalKeysExamined,
    docs: stats.totalDocsExamined,
    n: stats.nReturned,
    ms,
    runs,
    ex,
  };
}

const ratio = (r) => (r.n ? (r.docs / r.n).toFixed(1) : `${r.docs}/0`);
function printRow(id, state, r) {
  print(`${id.padEnd(4)} ${state.padEnd(6)} keys=${String(r.keys).padStart(6)} docs=${String(r.docs).padStart(6)} `
    + `nReturned=${String(r.n).padStart(5)} docs/nReturned=${ratio(r).padStart(7)} süre=${String(r.ms).padStart(4)} ms `
    + `(${r.runs.join(', ')})`);
  print(`${''.padEnd(11)} plan: ${r.plan}`);
}

// ---------- ölçüm kopyası ----------
const COPIED = ['messages', 'analysis_results', 'notifications', 'complaints', 'institution_complaints', 'user_feedback',
  'blacklisted_domains', 'reported_numbers', 'daily_stats', 'settings', 'model_versions', 'scam_categories'];
/** Koleksiyonları $out ile kopyalar, 01-collections.js ve 02-indexes.js'teki indeksleri kopyada kurar. */
function copyCollections() {
  target.dropDatabase(); // yarıda kesilmiş (kill) eski bir koşudan kalmış olabilir
  for (const coll of COPIED) {
    source.getCollection(coll).aggregate([{ $out: { db: target.getName(), coll } }]);
    for (const group of [INDEXES, SERVICE_INDEXES, PERFORMANCE_INDEXES]) {
      for (const [keys, options] of group[coll] || []) target.getCollection(coll).createIndex(keys, options || {});
    }
  }
  // complaint-soap'un ilk turlarından sonraki hâl: vadesi gelen kurum kaydı kalmamış (S11).
  target.institution_complaints.updateMany({ status: { $in: ['RECEIVED', 'IN_REVIEW'] } }, { $set: { status: 'RESOLVED' } });
}

const profilerBefore = source.getProfilingStatus();
try {
  copyCollections();

  // ---------- ölçüm verisi: en çok mesajı olan kullanıcı, en çok uygulama içi bildirimi olan kullanıcı ----------
  const [topUser] = target.messages.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 1 }]).toArray();
  const [topGuardian] = target.notifications.aggregate([
    { $match: { channel: 'in_app' } }, { $group: { _id: '$userId', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 1 },
  ]).toArray();
  const [lastMessage] = target.messages.find({ userId: topUser._id }).sort({ createdAt: -1 }).limit(1).toArray();
  const since = new Date(lastMessage.createdAt.getTime() - 90 * 24 * 3600 * 1000);
  const sample = target.analysis_results.find({}, { messageId: 1, userId: 1 }).sort({ _id: -1 }).skip(1234).limit(1).toArray()[0];
  const params = { weeks: 8, limit: 10, now };

  print(`# K4-10 performans ölçümü · MongoDB ${db.version()} · NOW=${now.toISOString()} · weeks=8 limit=10`);
  print(`messages=${target.messages.estimatedDocumentCount()} analysis_results=${target.analysis_results.estimatedDocumentCount()} `
    + `notifications=${target.notifications.estimatedDocumentCount()} complaints=${target.complaints.estimatedDocumentCount()} `
    + `user_feedback=${target.user_feedback.estimatedDocumentCount()}`);
  print(`ölçüm kullanıcısı U=${topUser._id} (${topUser.n} mesaj) · bildirim kullanıcısı G=${topGuardian._id} (${topGuardian.n} in_app)`);
  print(`analysis_results.messageId tekrarı: ${target.analysis_results.aggregate([
    { $group: { _id: '$messageId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }]).toArray()[0]?.n ?? 0}`);

  // ---------- sorgular ----------
  const aggQuery = (coll, pipeline, from = target) => ({
    run: () => from.getCollection(coll).aggregate(pipeline).toArray(),
    // nReturned: pipeline'a giren belge sayısı ($cursor aşaması). Yanıt tek belgedir ($facet), oran onunla anlamsız olur.
    explain: () => from.getCollection(coll).explain('executionStats').aggregate(pipeline),
  });
  const findQuery = (coll, filter, { projection, sort, limit } = {}) => {
    const cursor = () => {
      let c = target.getCollection(coll).find(filter, projection);
      if (sort) c = c.sort(sort);
      if (limit) c = c.limit(limit);
      return c;
    };
    return { run: () => cursor().toArray(), explain: () => cursor().explain('executionStats') };
  };

  const esrFilter = { userId: topUser._id, 'analysis.label': 'fraud', 'analysis.riskScore': { $gte: 70 } };
  const QUERIES = [
    {
      id: 'S1', title: 'ESR: kullanıcının yüksek puanlı dolandırıcılık mesajları (#46 örneği)',
      text: "messages.find({userId: U, 'analysis.label': 'fraud', 'analysis.riskScore': {$gte: 70}}).sort({createdAt: -1})",
      before: findQuery('messages', esrFilter, { sort: { createdAt: -1 } }),
    },
    {
      id: 'S2', title: 'GET /family-alerts kolu (#154): korunan üyenin yüksek riskli mesajları',
      text: "messages.find({userId: U, 'analysis.riskLevel': 'high', createdAt: {$gt: katılma}}).sort({createdAt: -1}).limit(20)",
      before: findQuery('messages', { userId: topUser._id, 'analysis.riskLevel': 'high', createdAt: { $gt: since } },
        { projection: { userId: 1, text: 1, analysis: 1, createdAt: 1 }, sort: { createdAt: -1 }, limit: 20 }),
    },
    {
      id: 'S3', title: 'GET /notifications (#154): uygulama içi bildirimler, ilk sayfa',
      text: "notifications.find({userId: G, channel: 'in_app'}).sort({createdAt: -1}).limit(20)",
      before: findQuery('notifications', { userId: topGuardian._id, channel: 'in_app' }, { sort: { createdAt: -1 }, limit: 20 }),
    },
    {
      id: 'S4', title: 'Analiz kaydının son güncellemesi: results.updateOne({messageId, userId}) süzgeci',
      text: 'analysis_results.find({messageId: M, userId: U})',
      before: findQuery('analysis_results', { messageId: sample.messageId, userId: sample.userId }),
    },
    {
      id: 'S5', title: "Metin arama: 'kargo' geçen mesajlar",
      text: "önce: messages.find({text: /kargo/i}) · sonra: messages.find({$text: {$search: 'kargo'}})",
      before: findQuery('messages', { text: /kargo/i }, { projection: { _id: 1 } }),
      after: findQuery('messages', { $text: { $search: 'kargo' } }, { projection: { _id: 1 } }),
    },
    {
      id: 'S6', title: 'Yönetici geri bildirim kuyruğu (K4-09): bekleyenler, ilk sayfa',
      text: "user_feedback.find({status: 'pending'}).sort({createdAt: 1, _id: 1}).limit(20)",
      before: findQuery('user_feedback', { status: 'pending' }, { sort: { createdAt: 1, _id: 1 }, limit: 20 }),
    },
    {
      id: 'S7', title: 'GET /stats/malicious-domains (weeks=8, limit=10)',
      text: "messages.aggregate(maliciousDomainsPipeline): $match {createdAt aralığı, 'links.verdict': 'malicious'}",
      before: aggQuery('messages', pipelines.STATS['malicious-domains'].build(params)),
    },
    {
      id: 'S8', title: 'GET /stats/top-reported-numbers (weeks=8, limit=10)',
      text: "complaints.aggregate(topReportedNumbersPipeline): $match {createdAt aralığı, reportedNumber: {$type: 'string'}}",
      before: aggQuery('complaints', pipelines.STATS['top-reported-numbers'].build(params)),
    },
    {
      id: 'S9', title: 'GET /stats/summary (weeks=8): daily_stats kovası, _id aralığı',
      text: 'daily_stats.aggregate(summaryPipeline)',
      before: aggQuery('daily_stats', pipelines.STATS.summary.build(params)),
    },
    {
      id: 'S10', title: 'GET /stats/weekly-by-category (weeks=8): risk_events (time-series)',
      text: 'risk_events.aggregate(weeklyByCategoryPipeline)',
      // Kopyalamak time-series kovalarını yeniden paketler, sayılar değişirdi; asıl koleksiyon okunur (yeni indeks yok).
    before: aggQuery('risk_events', pipelines.STATS['weekly-by-category'].build(params), source),
    },
    {
      id: 'S11', title: 'complaint-soap advanceDue (60 sn\'de bir): vadesi gelen kurum kayıtları, boş tur',
      text: "institution_complaints.find({status: 'IN_REVIEW', updatedAt: {$lte: kesim}}) (updateMany süzgeci; RECEIVED turu aynı biçimde)",
      before: findQuery('institution_complaints', { status: 'IN_REVIEW', updatedAt: { $lte: now } }),
    },
    {
      id: 'S12', title: 'GET /messages: kullanıcının mesaj geçmişi, süzgeçsiz ilk sayfa',
      text: 'messages.find({userId: U}).sort({createdAt: -1, _id: -1}).limit(20)',
      before: findQuery('messages', { userId: topUser._id }, { sort: { createdAt: -1, _id: -1 }, limit: 20 }),
    },
  ];

  const results = {};
  // Profiler (yalnız kopyada): 50 ms'den uzun süren her işlem kopyanın system.profile'ına yazılır.
  target.setProfilingLevel(1, { slowms: 50 });

  print('\n## 1) Önce / sonra (önce = 02-indexes.js indeksleri gizli)');
  setHidden(true);
  for (const q of QUERIES) results[q.id] = { before: measure(q.before) };
  setHidden(false);
  for (const q of QUERIES) results[q.id].after = measure(q.after || q.before);

  for (const q of QUERIES) {
    print(`\n### ${q.id} ${q.title}\n${q.text}`);
    printRow(q.id, 'önce', results[q.id].before);
    printRow(q.id, 'sonra', results[q.id].after);
    raw[q.id] = { query: q.text, before: results[q.id].before.ex, after: results[q.id].after.ex };
  }

  print('\n## Özet tablosu (Markdown)');
  print('| Sorgu | Durum | Plan | keys | docs | nReturned | docs/nReturned | süre (ms, ortanca) |');
  print('|---|---|---|---:|---:|---:|---:|---:|');
  for (const q of QUERIES) {
    for (const state of ['before', 'after']) {
      const r = results[q.id][state];
      print(`| ${q.id} | ${state === 'before' ? 'önce' : 'sonra'} | \`${r.plan}\` | ${r.keys} | ${r.docs} | ${r.n} | ${ratio(r)} | ${r.ms} |`);
    }
  }

  // ---------- 1b) Türkçe text indeks: kök bulma ----------
  print("\n## 1b) text_tr kök bulma: 'kargonuz' araması");
  print(`$text {$search: 'kargonuz'}: ${target.messages.countDocuments({ $text: { $search: 'kargonuz' } })} belge `
    + `(kök 'kargo') · regex /kargonuz/i: ${target.messages.countDocuments({ text: /kargonuz/i })} belge`);

  // ---------- 1c) Liste uçları: yeni indeks öteki indekslerin üstüne ne kazandırıyor ----------
  print('\n## 1c) Liste uçları: GET /messages ve GET /complaints, ilk sayfa (limit 20), öteki bütün indeksler açık');
  const PAGE = { sort: { createdAt: -1, _id: -1 }, limit: 20 };
  const printPage = (label, coll, filter) => {
    const page = findQuery(coll, filter, PAGE);
    page.run(); // explain $indexStats'a yansımaz; gizleme de sayacı sıfırlar
    const ex = page.explain();
    const s = ex.executionStats;
    print(`${label.padEnd(44)} keys=${s.totalKeysExamined} docs=${s.totalDocsExamined} nReturned=${s.nReturned} `
      + `plan: ${planStages(findKey(ex, 'winningPlan')).join(' ← ')}`);
  };
  const PAGES = [
    ['süzgeçsiz', {}],
    ["analysis.label: 'fraud'", { 'analysis.label': 'fraud' }],
    ["analysis.riskLevel: 'high'", { 'analysis.riskLevel': 'high' }],
    ['createdAt: son 90 gün', { createdAt: { $gte: since } }],
    ['text: /kargo/i', { text: /kargo/i }],
  ];
  for (const [state, hidden] of [['userId_createdAt_id yokken', true], ['userId_createdAt_id varken', false]]) {
    target.runCommand({ collMod: 'messages', index: { name: 'userId_createdAt_id', hidden } });
    print(`messages, ${state}:`);
    for (const [label, filter] of PAGES) printPage(`  ${label}`, 'messages', { userId: topUser._id, ...filter });
  }
  const [topReporter] = target.complaints.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 1 }]).toArray();
  print(`complaints, en çok ihbarı olan kullanıcı (${topReporter.n} ihbar):`);
  printPage('  bugünkü indekslerle', 'complaints', { userId: topReporter._id });
  target.complaints.createIndex({ userId: 1, createdAt: -1, _id: -1 }, { name: 'tmp_userId_createdAt_id' });
  printPage('  deneme {userId, createdAt: -1, _id: -1}', 'complaints', { userId: topReporter._id });
  target.complaints.dropIndex('tmp_userId_createdAt_id'); // eklenmedi: docs/nosql/performance.md §2

  // ---------- 2) ESR kuralını bozan sıra: aralık alanı sıralamadan önce ----------
  print('\n## 2) ESR karşılaştırması (aynı S1 sorgusu, hint ile)');
  target.messages.createIndex({ userId: 1, 'analysis.label': 1, 'analysis.riskScore': 1, createdAt: -1 }, { name: 'tmp_esr_violation' });
  if (process.env.FAIL_AT === 'esr') throw new Error('FAIL_AT=esr: hata senaryosu');
  for (const name of ['userId_label_createdAt_riskScore_esr', 'tmp_esr_violation']) {
    const r = measure({
      run: () => target.messages.find(esrFilter).sort({ createdAt: -1 }).hint(name).toArray(),
      explain: () => target.messages.find(esrFilter).sort({ createdAt: -1 }).hint(name).explain('executionStats'),
    });
    const sortStage = r.plan.includes('SORT') ? 'VAR (bellekte sıralama)' : 'yok (indeks sırası)';
    print(`${name.padEnd(38)} keys=${r.keys} docs=${r.docs} nReturned=${r.n} süre=${r.ms} ms SORT aşaması: ${sortStage}`);
    print(`${''.padEnd(38)} plan: ${r.plan}`);
  }
  target.messages.dropIndex('tmp_esr_violation'); // sonraki ölçümlerde seçilmesin

  // ---------- 3) Kapsayan sorgu (covered query) ----------
  print('\n## 3) Kapsayan sorgu: blacklisted_domains {domain: 1, isActive: 1}');
  const [bd] = target.blacklisted_domains.find({ isActive: true }).sort({ domain: 1 }).limit(1).toArray();
  const coveredFilter = { domain: bd.domain, isActive: true };
  for (const [label, projection] of [['projeksiyon {_id:0, domain:1, isActive:1}', { _id: 0, domain: 1, isActive: 1 }], ['projeksiyonsuz (tüm belge)', undefined]]) {
    const ex = target.blacklisted_domains.find(coveredFilter, projection).hint('domain_1_isActive_1').explain('executionStats');
    const s = ex.executionStats;
    print(`${label.padEnd(42)} plan: ${planStages(ex.queryPlanner.winningPlan).join(' ← ')} keys=${s.totalKeysExamined} docs=${s.totalDocsExamined} nReturned=${s.nReturned}`);
  }

  // ---------- 4) Tam ve partial indeks boyutu ----------
  print('\n## 4) Tam ve partial indeks boyutu: notifications {nextAttemptAt: 1}');
  target.notifications.createIndex({ nextAttemptAt: 1 }, { name: 'tmp_nextAttemptAt_full' });
  const sizes = target.notifications.stats({ indexDetails: false }).indexSizes;
  const queued = target.notifications.countDocuments({ status: 'queued' });
  print(`belge=${target.notifications.countDocuments({})} status:'queued'=${queued}`);
  print(`tam     tmp_nextAttemptAt_full  ${sizes.tmp_nextAttemptAt_full} bayt (her belge bir anahtar; null değerler de girer)`);
  print(`partial nextAttemptAt_1_queued  ${sizes.nextAttemptAt_1_queued} bayt (yalnız status: 'queued')`);
  target.notifications.dropIndex('tmp_nextAttemptAt_full');
  const claimEx = target.notifications.find({ status: 'queued', nextAttemptAt: { $lte: now } }).sort({ nextAttemptAt: 1 }).explain('executionStats');
  print(`claimDueEmail (notification, yeniden deneme turu) plan: ${planStages(claimEx.queryPlanner.winningPlan).join(' ← ')}`);
  const readAllEx = target.notifications.find({ userId: topGuardian._id, channel: 'in_app', readAt: null }).explain('executionStats');
  print(`markAllRead (notification, tümünü okundu yap) plan: ${planStages(readAllEx.queryPlanner.winningPlan).join(' ← ')} `
    + `keys=${readAllEx.executionStats.totalKeysExamined} docs=${readAllEx.executionStats.totalDocsExamined} nReturned=${readAllEx.executionStats.nReturned}`);

  // ---------- 5) Benzersiz + partial: tek aktif model (deneme veritabanında) ----------
  print('\n## 5) model_versions {isActive: 1} benzersiz + partial (deneme veritabanı)');
  scratch.dropDatabase();
  const [[mvKeys, mvOptions]] = PERFORMANCE_INDEXES.model_versions;
  scratch.model_versions.createIndex(mvKeys, mvOptions);
  scratch.model_versions.insertMany([{ version: 'v1', isActive: false }, { version: 'v2', isActive: false }, { version: 'v3', isActive: true }]);
  print('iki pasif + bir aktif sürüm eklendi: tamam');
  try {
    scratch.model_versions.insertOne({ version: 'v4', isActive: true });
    print('ikinci aktif sürüm: KABUL EDİLDİ (beklenmiyordu)');
  } catch (e) {
    print(`ikinci aktif sürüm: reddedildi, kod ${e.code} (${e.codeName || 'DuplicateKey'})`);
  }
  const mvEx = scratch.model_versions.find({ isActive: true }).explain('executionStats');
  print(`findOne({isActive: true}) plan: ${planStages(mvEx.queryPlanner.winningPlan).join(' ← ')}`);

  // ---------- 6) Kova kazancı: summary daily_stats'ten ve ham analysis_results'tan ----------
  print('\n## 6) Kova (bucket) kazancı: aynı 8 haftalık özet');
  const [settingsMed, settingsHigh] = ['risk.mediumThreshold', 'risk.highThreshold'].map((k) => target.settings.findOne({ _id: k })?.value);
  const bucket = measure(aggQuery('daily_stats', pipelines.STATS.summary.build(params)));
  const rawQ = measure(aggQuery('analysis_results', pipelines.crossCheckPipeline({ weeks: 8, now, mediumThreshold: settingsMed ?? 40, highThreshold: settingsHigh ?? 70 })));
  print(`daily_stats (gün kovası)     docs=${bucket.docs} süre=${bucket.ms} ms (${bucket.runs.join(', ')}) plan: ${bucket.plan}`);
  print(`analysis_results (ham kayıt) docs=${rawQ.docs} süre=${rawQ.ms} ms (${rawQ.runs.join(', ')}) plan: ${rawQ.plan}`);
  print(`kazanç: ${(rawQ.docs / bucket.docs).toFixed(0)}x daha az belge, ${(rawQ.ms / Math.max(bucket.ms, 1)).toFixed(1)}x daha hızlı`);

  // ---------- 7) Profiler ve $indexStats ----------
  print('\n## 7) Profiler (slowms: 50): yakalanan yavaş işlemler');
  // explain ve createIndex/dropIndex komutları ölçümün kendisidir, listeden çıkarılır.
  const slow = target.system.profile.find({
    ns: { $not: /system\.profile$/ }, 'command.explain': { $exists: false },
    'command.createIndexes': { $exists: false }, 'command.dropIndexes': { $exists: false },
  }).sort({ millis: -1 }).toArray();
  if (!slow.length) print('yavaş işlem yok');
  for (const p of slow) {
    const cmd = p.command ? Object.keys(p.command)[0] : p.op;
    print(`${String(p.millis).padStart(4)} ms ${cmd.padEnd(10)} ${p.ns.padEnd(32)} ${String(p.planSummary || '-').slice(0, 50).padEnd(50)} `
      + `keys=${p.keysExamined ?? '-'} docs=${p.docsExamined ?? '-'} n=${p.nreturned ?? '-'}`);
  }
  target.setProfilingLevel(0);

  const unusedIn = (d, colls) => {
    const unused = [];
    for (const coll of colls) {
      for (const x of d.getCollection(coll).aggregate([{ $indexStats: {} }, { $sort: { name: 1 } }]).toArray()) {
        const ops = Number(x.accesses.ops);
        if (ops === 0 && x.name !== '_id_') unused.push(`${coll}.${x.name}`);
        print(`${coll.padEnd(23)} ${x.name.padEnd(40)} ops=${ops}`);
      }
    }
    return unused;
  };
  print('\n## $indexStats (ölçüm kopyası): her indeksin bu ölçümdeki kullanım sayısı');
  const idle = unusedIn(target, COPIED);
  print(`\nölçümde kullanılmamış (_id_ hariç): ${idle.length ? idle.join(', ') : 'yok'}`);

  print("\n## $indexStats (fraudshield): konteyner başladığından beri kullanım sayısı");
const idleReal = unusedIn(source, [...new Set([...Object.keys(INDEXES), ...Object.keys(SERVICE_INDEXES), ...Object.keys(PERFORMANCE_INDEXES)])]);
const both = idleReal.filter((x) => idle.includes(x) || !COPIED.includes(x.split('.')[0]));
print(`\nne ölçümde ne de fraudshield'de kullanılmış (_id_ hariç): ${both.length ? both.join(', ') : 'yok'}`);

if (OUT_DIR) {
    fs.writeFileSync(`${OUT_DIR}/explain-raw.json`, EJSON.stringify(raw, null, 1, { relaxed: true }));
    print('\nham explain çıktıları: explain-raw.json');
  }
} finally {
  // slowms ve sampleRate sunucu geneldir; düzey (was) veritabanına özeldir ve fraudshield'de hiç değişmedi.
  source.setProfilingLevel(profilerBefore.was, { slowms: profilerBefore.slowms, sampleRate: profilerBefore.sampleRate });
  target.dropDatabase();
  scratch.dropDatabase();
}
