// K4-06: dört stats pipeline'ının explain('executionStats') özeti ve aşama/operatör kullanım tablosu.
//   mongosh <admin URI> --file db/aggregations/explain.mongosh.js      (ortam: NOW, WEEKS, LIMIT)
// İndeks tasarımı ve önce/sonra ölçümü K4-10'un işidir; burada bugünkü planlar kayda geçer.
'use strict';

const { pipelines, nowFromEnv, intEnv, stageNames, operatorNames } = require(`${process.env.REPO_DIR || '/repo'}/db/aggregations/common.js`);

const target = db.getSiblingDB('fraudshield');
const now = nowFromEnv();
const params = { weeks: intEnv('WEEKS'), limit: intEnv('LIMIT'), now };
print(`# K4-06 explain özeti · NOW=${now.toISOString()} · weeks=${params.weeks ?? 8} limit=${params.limit ?? 10}`);

/** Plan ağacındaki aşama adları (IXSCAN, COLLSCAN, FETCH, CLUSTERED_IXSCAN, ...). */
function planStages(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.stage) out.push(node.indexName ? `${node.stage}(${node.indexName})` : node.stage);
  for (const key of ['inputStage', 'queryPlan']) planStages(node[key], out);
  for (const child of node.inputStages || []) planStages(child, out);
  return out;
}

/** explain çıktısında ilk bulunan anahtar (sürüme göre yeri değişir: $cursor, queryPlanner, shards). */
function find(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const hit = find(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

const rows = [];
const usage = new Map();
const REQUIRED = ['$match', '$group', '$lookup', '$unwind', '$facet', '$bucket', '$graphLookup', '$setWindowFields', '$merge'];

for (const [name, { collection, build }] of Object.entries(pipelines.STATS)) {
  const pipeline = build(params);
  const ex = target.getCollection(collection).explain('executionStats').aggregate(pipeline);
  const winning = find(ex, 'winningPlan');
  const stats = find(ex, 'executionStats') || {};
  const ops = operatorNames(pipeline);
  rows.push({
    uç: name,
    koleksiyon: collection,
    plan: planStages(winning).join(' ← ') || '-',
    nReturned: stats.nReturned,
    keysExamined: stats.totalKeysExamined,
    docsExamined: stats.totalDocsExamined,
    ms: stats.executionTimeMillis,
    udf: ops.has('$function') || ops.has('$accumulator') ? 'VAR' : 'yok',
  });
  usage.set(name, stageNames(pipeline));
}

const mongoshOnly = {
  'sağlama': pipelines.crossCheckPipeline({ weeks: 8, now, mediumThreshold: 40, highThreshold: 70 }),
  'kategori ağacı': pipelines.categoryTreePipeline(),
  'hareketli ort.': pipelines.movingAveragePipeline({ now }),
  'yeniden hesap': pipelines.rebuildDailyStatsPipeline({ into: { db: 'x', coll: 'y' } }),
};
for (const [name, pipeline] of Object.entries(mongoshOnly)) usage.set(name, stageNames(pipeline));

print('\n## explain (executionStats)');
for (const r of rows) {
  print(`${r.uç.padEnd(21)} ${r.koleksiyon.padEnd(12)} plan: ${r.plan}`);
  print(`${''.padEnd(21)} nReturned=${r.nReturned} keysExamined=${r.keysExamined} docsExamined=${r.docsExamined} süre=${r.ms} ms  $function/$accumulator: ${r.udf}`);
}

print('\n## Aşama kullanım tablosu (x = kullanıldı; $facet/$lookup alt pipeline\'ları dahil)');
const names = [...usage.keys()];
print(`${'aşama'.padEnd(18)}${names.map((n) => n.padEnd(22)).join('')}`);
const all = [...new Set([...REQUIRED, ...[...usage.values()].flatMap((s) => [...s])])];
for (const stage of all) print(`${stage.padEnd(18)}${names.map((n) => (usage.get(n).has(stage) ? 'x' : '·').padEnd(22)).join('')}`);
const missing = REQUIRED.filter((s) => !names.some((n) => usage.get(n).has(s)));
const udf = rows.filter((r) => r.udf !== 'yok').length;
print(`\nzorunlu 9 aşamadan eksik: ${missing.length ? missing.join(', ') : 'yok'} · stats pipeline'larında $function/$accumulator: ${udf ? 'VAR' : 'yok'}`);
if (missing.length || udf) quit(1);
