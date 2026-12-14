// K4-07: aynı bant hesabı $function (sunucu JS) ve $switch (yerleşik) ile; analysis_results (50.000 belge).
//   mongosh <admin URI> --file db/evidence/udf-benchmark.mongosh.js     (ortam: RUNS=3)
// Her yöntem önce bir kez ısıtılır, sonra RUNS kez explain('executionStats') ile ölçülür; ortanca tabloya.
'use strict';

const REPO = process.env.REPO_DIR || '/repo';
load(`${REPO}/db/evidence/udf.js`);
const U = fraudshieldUdf;
const d = db.getSiblingDB('fraudshield');
const RUNS = Number(process.env.RUNS || 3);
const t = U.thresholds(d);
const n = d.analysis_results.countDocuments();

const pipeline = (expr) => [
  { $project: { _id: 0, level: expr } },
  { $group: { _id: '$level', n: { $sum: 1 } } },
  { $sort: { _id: 1 } },
];
const methods = {
  '$function': pipeline(U.riskLevelExpr('$riskScore', t.medium, t.high)),
  '$switch': pipeline(U.riskLevelSwitch('$riskScore', t.medium, t.high)),
};

/**
 * explain('executionStats') süreleri. $project sorgu katmanına itilir (PROJECTION_DEFAULT ← COLLSCAN), bu yüzden
 * $function'ın maliyeti $cursor aşamasının executionTimeMillis değerinde görünür; $group bunun üstüne eklenir.
 */
function measure(p) {
  const ex = d.analysis_results.explain('executionStats').aggregate(p);
  const stages = ex.stages || [];
  const cursor = stages.find((x) => '$cursor' in x);
  const group = stages.find((x) => '$group' in x);
  const t0 = Date.now();
  d.analysis_results.aggregate(p).toArray();
  return {
    plan: cursor ? `${cursor.$cursor.executionStats.executionStages.stage} ← ${cursor.$cursor.executionStats.executionStages.inputStage.stage}` : '-',
    cursor: cursor ? Number(cursor.$cursor.executionStats.executionTimeMillis) : NaN,
    group: group ? Number(group.executionTimeMillisEstimate) : NaN,
    wall: Date.now() - t0,
  };
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

print(`# K4-07 $function / $switch süre karşılaştırması · MongoDB ${db.version()} · ${n} belge · ${RUNS} ölçüm, ortanca`);
const results = {};
for (const [name, p] of Object.entries(methods)) {
  d.analysis_results.aggregate(p).toArray(); // ısıtma
  results[name] = [];
}
for (let i = 0; i < RUNS; i++) {
  for (const [name, p] of Object.entries(methods)) results[name].push(measure(p)); // sırayla, aynı koşullarda
}

const same = JSON.stringify(d.analysis_results.aggregate(methods.$function).toArray())
  === JSON.stringify(d.analysis_results.aggregate(methods.$switch).toArray());
printjson(d.analysis_results.aggregate(methods.$switch).toArray());
print(`iki yöntemin sonucu aynı: ${same ? 'evet' : 'HAYIR'}\n`);

print('| Yöntem | Plan | tarama + $project (explain executionTimeMillis) | $group dahil (explain tahmini) | istemci süresi | ölçümler (istemci) |');
print('|---|---|---|---|---|---|');
for (const [name, rs] of Object.entries(results)) {
  print(`| \`${name}\` | ${rs[0].plan} | ${median(rs.map((r) => r.cursor))} ms | ${median(rs.map((r) => r.group))} ms | ${median(rs.map((r) => r.wall))} ms | ${rs.map((r) => r.wall).join(', ')} |`);
}
const ratio = (key) => median(results.$function.map((r) => r[key])) / Math.max(1, median(results.$switch.map((r) => r[key])));
print(`\n$function, $switch'ten ${ratio('cursor').toFixed(1)} kat yavaş (explain, tarama + $project); istemci süresinde ${ratio('wall').toFixed(1)} kat.`);
if (!same) quit(1);
