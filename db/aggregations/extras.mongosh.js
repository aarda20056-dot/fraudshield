// K4-06 ek kanıt pipeline'ları (yalnız mongosh, REST'e gitmez):
//  1) $graphLookup  scam_categories alt ağacı + alt ağaçtaki etkin kalıp sayısı
//  2) $setWindowFields  daily_stats 7 günlük hareketli ortalama
//  3) $merge  analysis_results'tan daily_stats'i yeniden hesaplama
// $merge hedefi ayrı bir deneme veritabanıdır (fraudshield_k406); canlı daily_stats değişmez, koleksiyon
// sayısı 24 kalır. Sonuç canlı daily_stats ile gün gün karşılaştırılır ve deneme veritabanı silinir.
//   mongosh <admin URI> --file db/aggregations/extras.mongosh.js      (ortam: NOW, DAYS=14)
'use strict';

const { pipelines, nowFromEnv, intEnv, toJson } = require(`${process.env.REPO_DIR || '/repo'}/db/aggregations/common.js`);

const target = db.getSiblingDB('fraudshield');
const now = nowFromEnv();
let failures = 0;
print(`# K4-06 ek pipeline'lar · NOW=${now.toISOString()}`);

// 1) $graphLookup
const tree = target.scam_categories.aggregate(pipelines.categoryTreePipeline()).toArray();
print(`\n## 1) $graphLookup · scam_categories (${tree.length} kök)`);
print(toJson(tree));
const leaves = tree.reduce((n, r) => n + r.leaves.length, 0);
const patterns = tree.reduce((n, r) => n + r.patternCount, 0);
const activePatterns = target.scam_patterns.countDocuments({ isActive: true });
print(`yaprak toplamı ${leaves} · alt ağaçlardaki kalıp toplamı ${patterns} · etkin kalıp ${activePatterns}`);
if (!tree.length || patterns !== activePatterns) failures += 1;

// 2) $setWindowFields
const days = intEnv('DAYS') ?? 14;
const moving = target.daily_stats.aggregate(pipelines.movingAveragePipeline({ days, now })).toArray();
print(`\n## 2) $setWindowFields · daily_stats, son ${moving.length} gün, pencere 7 gün`);
print(moving.map((r) => `${r.day}  count=${String(r.count).padStart(4)}  fraud=${String(r.fraud).padStart(3)}  avg7=${String(r.avg7Count).padStart(6)}  fraudRate7=${r.fraudRate7}  (${r.days7} gün)`).join('\n'));
if (!moving.length) failures += 1;

// 3) $merge
const scratch = db.getSiblingDB('fraudshield_k406');
scratch.dropDatabase();
const into = { db: 'fraudshield_k406', coll: 'daily_stats_rebuilt' };
const t0 = Date.now();
const firstRun = target.analysis_results.aggregate(pipelines.rebuildDailyStatsPipeline({ into })).toArray();
const rebuilt = scratch.daily_stats_rebuilt;
if (firstRun.length) failures += 1; // $merge son aşamadır, istemciye belge dönmez
print(`\n## 3) $merge · analysis_results → ${into.db}.${into.coll} (${rebuilt.countDocuments()} gün, ${Date.now() - t0} ms)`);
printjson(rebuilt.find({}, { rebuiltAt: 0 }).sort({ _id: -1 }).limit(1).toArray());

const strip = (t) => JSON.stringify({
  count: t.count, riskScoreSum: t.riskScoreSum,
  label: { normal: t.label.normal ?? 0, advertisement: t.label.advertisement ?? 0, fraud: t.label.fraud ?? 0 },
  riskLevel: { low: t.riskLevel.low ?? 0, medium: t.riskLevel.medium ?? 0, high: t.riskLevel.high ?? 0 },
  channel: { sms: t.channel.sms ?? 0, whatsapp: t.channel.whatsapp ?? 0, email: t.channel.email ?? 0 },
});
const live = new Map(target.daily_stats.find({}, { totals: 1 }).toArray().map((d) => [d._id, strip(d.totals)]));
let same = 0;
const differing = [];
for (const doc of rebuilt.find({}, { totals: 1 }).toArray()) {
  if (live.get(doc._id) === strip(doc.totals)) same += 1; else differing.push(doc._id);
  live.delete(doc._id);
}
const examples = differing.length ? ` (${differing.slice(0, 5).join(', ')})` : '';
print(`karşılaştırma: ${same} gün aynı · ${differing.length} gün farklı${examples} · yalnız canlıda olan ${live.size} gün`);
if (differing.length || live.size) failures += 1;

// Tekrar çalıştırma: aynı sonuç (whenMatched: 'replace' ile idempotent)
const secondRun = target.analysis_results.aggregate(pipelines.rebuildDailyStatsPipeline({ into })).toArray();
if (secondRun.length) failures += 1;
print(`ikinci $merge sonrası gün sayısı: ${rebuilt.countDocuments()} (değişmedi)`);
scratch.dropDatabase();
print(`${into.db} silindi`);

print(failures ? `\nSONUÇ: ${failures} kontrol başarısız` : '\nSONUÇ: 3/3 ek pipeline boş olmayan sonuç döndürdü, yeniden hesaplanan daily_stats canlıyla aynı');
if (failures) quit(1);
