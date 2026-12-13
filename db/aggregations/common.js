// db/aggregations/*.mongosh.js betiklerinin ortak yardımcıları (K4-06).
// Betikler depo kökünü REPO_DIR'den bulur (varsayılan /repo: db/evidence/06-aggregation.sh depoyu
// konteynerde /repo'ya bağlar). Pipeline'lar packages/db-models/pipelines'tan gelir; ikinci kopya yoktur.
'use strict';

const REPO = process.env.REPO_DIR || '/repo';
const pipelines = require(`${REPO}/packages/db-models/pipelines/index.js`);

/** NOW verilirse pencere o ana göre kurulur (kanıtı tekrar üretmek için), yoksa şimdi. */
function nowFromEnv() {
  if (!process.env.NOW) return new Date();
  const at = new Date(process.env.NOW);
  if (Number.isNaN(at.getTime())) throw new Error(`NOW geçersiz: ${process.env.NOW}`);
  return at;
}

const intEnv = (name) => (process.env[name] ? Number(process.env[name]) : undefined);

/** Date'leri ISO dizesine çeviren düz JSON (gateway'in res.json çıktısıyla aynı biçim). */
const toJson = (doc) => JSON.stringify(doc, null, 2);

/** Bir pipeline'da kullanılan aşama adları; $facet ve $lookup alt pipeline'ları dahil. */
function stageNames(pipeline, out = new Set()) {
  for (const stage of pipeline) {
    const [name] = Object.keys(stage);
    out.add(name);
    const body = stage[name];
    if (name === '$facet') for (const sub of Object.values(body)) stageNames(sub, out);
    if ((name === '$lookup' || name === '$unionWith') && Array.isArray(body.pipeline)) stageNames(body.pipeline, out);
  }
  return out;
}

/** Bir pipeline'da geçen tüm $-operatörleri (aşama + ifade); $function/$accumulator denetimi için. */
function operatorNames(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => operatorNames(v, out));
  else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$')) out.add(k);
      operatorNames(v, out);
    }
  }
  return out;
}

module.exports = { pipelines, nowFromEnv, intEnv, toJson, stageNames, operatorNames };
