// K4-09 / ORT-04: tek bir POST /messages/analyze çağrısının veritabanındaki yazma izi.
// Analiz akışının persist adımı 4 koleksiyona yazar: messages, analysis_results ve recordAnalysisStats()
// ile daily_stats ($inc, gün belgesi) ve risk_events (olay başına bir belge). Bu betik o izi denetler.
//
//   mongosh <admin URI> --file db/evidence/analyze-trace.mongosh.js
// Ortam:
//   MESSAGE_ID   denetlenecek mesaj (yoksa en son oluşturulan mesaj)
//   BEFORE_JSON  isteğe bağlı: aynı betiğin POST'tan ÖNCE `MODE=before` ile yazdığı satır; verilirse
//                daily_stats.totals.count ve o günün risk_events sayısının tam 1 arttığı da denetlenir.
//   MODE=before  yalnız o anki sayaçları tek satır JSON olarak yazar (POST'tan önce çalıştırılır).
//
// Hepsini sırayla yapan betik: bash db/evidence/09-analyze-trace.sh. Elle akış:
//   1) BEFORE=$(MODE=before mongosh … --file analyze-trace.mongosh.js)
//   2) POST /api/v1/messages/analyze  → yanıttaki messageId
//   3) MESSAGE_ID=<id> BEFORE_JSON="$BEFORE" mongosh … --file analyze-trace.mongosh.js
//   4) PUT /admin/settings ile eşiği değiştir, 60 sn bekle, 2-3'ü tekrarla: yeni mesajın riskLevel'i
//      yeni eşikle hesaplanmış olmalı (gateway eşikleri 60 sn önbellekle okur).
/* global db, print, ObjectId, quit */
'use strict';

const target = db.getSiblingDB('fraudshield');
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });
const istanbulDay = (date) => DAY.format(date); // 'YYYY-MM-DD'

function counters(day) {
  const stats = target.daily_stats.findOne({ _id: day }, { 'totals.count': 1 });
  const [start, end] = [new Date(`${day}T00:00:00+03:00`), new Date(`${day}T00:00:00+03:00`)];
  end.setUTCDate(end.getUTCDate() + 1);
  return { day, dailyCount: stats ? stats.totals.count : 0, riskEvents: target.risk_events.countDocuments({ ts: { $gte: start, $lt: end } }) };
}

if (process.env.MODE === 'before') {
  print(JSON.stringify(counters(istanbulDay(new Date()))));
  quit(0);
}

let failures = 0;
function check(ok, text) {
  if (!ok) failures += 1;
  print(`  ${ok ? 'TAMAM' : 'HATA '}  ${text}`);
}

const message = process.env.MESSAGE_ID
  ? target.messages.findOne({ _id: ObjectId(process.env.MESSAGE_ID) })
  : target.messages.find().sort({ createdAt: -1, _id: -1 }).limit(1).next();
if (!message) {
  print('HATA: mesaj bulunamadı');
  quit(1);
}
const day = istanbulDay(message.createdAt);
print(`# analyze izi · mesaj ${message._id} · ${message.createdAt.toISOString()} · İstanbul günü ${day}`);

print('\n## 1) messages');
print(`db.messages.findOne({_id: ObjectId('${message._id}')}, {analysis: 1, channel: 1})`);
print(JSON.stringify({ channel: message.channel, analysis: message.analysis }));
check(Boolean(message.analysis && message.analysis.label), 'mesajda analysis {label, riskScore, riskLevel, modelVersion} var');

print('\n## 2) analysis_results');
const result = target.analysis_results.findOne({ messageId: message._id });
print(`db.analysis_results.findOne({messageId: ObjectId('${message._id}')})`);
print(JSON.stringify(result && { label: result.label, riskScore: result.riskScore, riskLevel: result.riskLevel, modelVersion: result.modelVersion, triggers: (result.triggers || []).length }));
check(Boolean(result), 'mesaja bağlı tek analiz sonucu var');
check(Boolean(result) && result.label === message.analysis.label && result.riskScore === message.analysis.riskScore && result.riskLevel === message.analysis.riskLevel,
  'label, riskScore ve riskLevel mesajdaki kopyayla aynı');

print('\n## 3) risk_level ↔ settings eşikleri');
const get = (key, fallback) => {
  const doc = target.settings.findOne({ _id: key });
  return doc ? doc.value : fallback;
};
const medium = get('risk.mediumThreshold', 40);
const high = get('risk.highThreshold', 70);
let expectedLevel = 'low';
if (message.analysis.riskScore >= high) expectedLevel = 'high';
else if (message.analysis.riskScore >= medium) expectedLevel = 'medium';
print(`db.settings.find() → medium ${medium}, high ${high}; riskScore ${message.analysis.riskScore} → ${expectedLevel}`);
check(message.analysis.riskLevel === expectedLevel,
  `riskLevel (${message.analysis.riskLevel}) şu anki eşiklerle aynı (eşik değişikliğinden sonraki 60 sn içinde eski eşik görülebilir)`);

print('\n## 4) daily_stats (recordAnalysisStats, $inc)');
const stats = target.daily_stats.findOne({ _id: day });
print(`db.daily_stats.findOne({_id: '${day}'}, {totals: 1})`);
print(JSON.stringify(stats && stats.totals));
check(Boolean(stats) && stats.totals.count >= 1 && (stats.totals.label[message.analysis.label] || 0) >= 1, `gün belgesi var ve ${message.analysis.label} sayacı ≥ 1`);

print('\n## 5) risk_events (recordAnalysisStats, time-series)');
const window = 5 * 1000;
const event = target.risk_events.findOne({
  ts: { $gte: new Date(message.createdAt.getTime() - window), $lte: new Date(message.createdAt.getTime() + window) },
  'meta.label': message.analysis.label, 'meta.channel': message.channel, 'meta.riskLevel': message.analysis.riskLevel,
  riskScore: message.analysis.riskScore,
});
print(`db.risk_events.findOne({ts: ±5 sn, 'meta.label': '${message.analysis.label}', 'meta.channel': '${message.channel}', 'meta.riskLevel': '${message.analysis.riskLevel}', riskScore: ${message.analysis.riskScore}})`);
print(JSON.stringify(event && { ts: event.ts, meta: event.meta, riskScore: event.riskScore }));
check(Boolean(event), 'mesajla aynı anda, aynı etiket/kanal/puan/bantta bir olay var');

if (process.env.BEFORE_JSON) {
  print('\n## 6) önce / sonra sayaçlar');
  const before = JSON.parse(process.env.BEFORE_JSON);
  const after = counters(before.day);
  print(`önce ${JSON.stringify(before)}\nsonra ${JSON.stringify(after)}`);
  check(after.dailyCount - before.dailyCount === 1, 'daily_stats.totals.count tam 1 arttı');
  check(after.riskEvents - before.riskEvents === 1, 'o günün risk_events sayısı tam 1 arttı');
}

print(failures ? `\nSONUÇ: ${failures} denetim başarısız` : '\nSONUÇ: 4 koleksiyonda (messages, analysis_results, daily_stats, risk_events) beklenen kayıt var');
if (failures) quit(1);
