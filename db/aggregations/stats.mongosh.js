// K4-06: dört stats pipeline'ını seed veride çalıştırır ve yanıt gövdelerini yazdırır.
//   mongosh <admin URI> --file db/aggregations/stats.mongosh.js
// Ortam: WEEKS (8), LIMIT (10), NOW (pencere anı, varsayılan şimdi), SAMPLES_DIR (verilirse
// stats-<uç>.json örnek dosyaları oraya yazılır: docs/nosql/samples).
// Ön koşul: tam seed (K4-05). Boş sonuç dönen pipeline varsa betik hata koduyla biter.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipelines, nowFromEnv, intEnv, toJson } = require(`${process.env.REPO_DIR || '/repo'}/db/aggregations/common.js`);

const target = db.getSiblingDB('fraudshield');
const now = nowFromEnv();
const params = { weeks: intEnv('WEEKS'), limit: intEnv('LIMIT'), now };
const win = pipelines.weekWindow(pipelines.normalizeParams(params).weeks, now);
print(`# K4-06 stats pipeline'ları · NOW=${now.toISOString()} · pencere ${win.startDay} … ${win.endDay} (hariç), Europe/Istanbul`);

let empty = 0;
for (const [name, { path: url, collection, build }] of Object.entries(pipelines.STATS)) {
  const pipeline = build(params);
  const t0 = Date.now();
  const result = target.getCollection(collection).aggregate(pipeline).toArray();
  const ms = Date.now() - t0;
  const body = result[0];
  let size = body.total;
  if (body.items) size = body.items.length;
  else if (body.series) size = body.series.length;
  if (result.length !== 1 || !size) empty += 1;
  print(`\n## ${url}  ←  ${collection}  (${pipeline.length} üst aşama, ${ms} ms, ${result.length} belge)`);
  print(toJson(body));
  if (process.env.SAMPLES_DIR) {
    const file = path.join(process.env.SAMPLES_DIR, `stats-${name}.json`);
    fs.writeFileSync(file, `${toJson(body)}\n`);
    print(`→ ${file}`);
  }
}

print(empty ? `\nSONUÇ: ${empty} pipeline boş döndü` : '\nSONUÇ: 4/4 pipeline boş olmayan sonuç döndürdü');
if (empty) quit(1);
