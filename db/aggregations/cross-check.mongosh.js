// K4-06 sağlama: summary (daily_stats kovaları) ile analysis_results'tan yeniden sayım ($facet + $bucket)
// aynı pencerede birebir aynı mı? Risk bantları settings eşiklerinden $bucket ile yeniden çizilir.
//   mongosh <admin URI> --file db/aggregations/cross-check.mongosh.js      (ortam: NOW)
'use strict';

const { pipelines, nowFromEnv, toJson } = require(`${process.env.REPO_DIR || '/repo'}/db/aggregations/common.js`);

const target = db.getSiblingDB('fraudshield');
const now = nowFromEnv();
const setting = (key) => target.settings.findOne({ _id: key })?.value;
const mediumThreshold = setting('risk.mediumThreshold') ?? 40;
const highThreshold = setting('risk.highThreshold') ?? 70;
print(`# K4-06 sağlama · NOW=${now.toISOString()} · eşikler medium=${mediumThreshold}, high=${highThreshold}`);

let diffs = 0;
const same = (label, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) diffs += 1;
  print(`  ${ok ? 'AYNI' : 'FARK'}  ${label.padEnd(12)} summary=${JSON.stringify(a)}  sağlama=${JSON.stringify(b)}`);
};
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj?.[k] ?? 0]));

for (const weeks of [1, 8, 26]) {
  const summary = target.daily_stats.aggregate(pipelines.summaryPipeline({ weeks, now })).toArray()[0];
  const check = target.analysis_results
    .aggregate(pipelines.crossCheckPipeline({ weeks, now, mediumThreshold, highThreshold })).toArray()[0];
  // Kanal summary yanıtında yok; aynı penceredeki daily_stats kovalarından doğrudan toplanır.
  const win = pipelines.weekWindow(weeks, now);
  const channel = target.daily_stats.aggregate([
    { $match: { _id: { $gte: win.startDay, $lt: win.endDay } } },
    { $group: { _id: null, sms: { $sum: '$totals.channel.sms' }, whatsapp: { $sum: '$totals.channel.whatsapp' }, email: { $sum: '$totals.channel.email' } } },
  ]).toArray()[0];

  print(`\n## weeks=${weeks}`);
  same('total', summary.total, check.total);
  same('byLabel', summary.byLabel, pick(check.byLabel, ['normal', 'advertisement', 'fraud']));
  same('byRiskLevel', summary.byRiskLevel, pick(check.byRiskLevel, ['low', 'medium', 'high']));
  same('byChannel*', pick(channel, ['sms', 'whatsapp', 'email']), pick(check.byChannel, ['sms', 'whatsapp', 'email']));
  if (weeks === 8) print(`sağlama çıktısı:\n${toJson(check)}`);
}

print('* byChannel satırında soldaki değer summary yanıtı değil, aynı penceredeki daily_stats.totals.channel toplamıdır.');
print(diffs ? `\nSONUÇ: ${diffs} fark` : '\nSONUÇ: summary toplamları sağlama pipeline\'ı ile birebir aynı (3 pencere × 4 kırılım)');
if (diffs) quit(1);
