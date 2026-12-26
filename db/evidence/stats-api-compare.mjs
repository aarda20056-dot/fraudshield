// K4-08 kanıtı (08-stats-api.sh çağırır): çalışan gateway'in dört stats ucunun yanıtı,
// aynı parametrelerle mongosh'un yazdığı stats-<uç>.json dosyasıyla birebir aynı mı?
//   node db/evidence/stats-api-compare.mjs <gateway-taban-URL> <mongosh-çıktı-klasörü> <weeks> <limit>
// Admin belirteci ADMIN_TOKEN ortam değişkeninden okunur. Fark varsa çıkış kodu 1'dir.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [base, dir, weeks, limit] = process.argv.slice(2);
const token = process.env.ADMIN_TOKEN;
if (!base || !dir || !weeks || !limit || !token) {
  console.error('kullanım: ADMIN_TOKEN=… node stats-api-compare.mjs <URL> <klasör> <weeks> <limit>');
  process.exit(2);
}

const ENDPOINTS = [
  ['summary', false],
  ['weekly-by-category', false],
  ['top-reported-numbers', true],
  ['malicious-domains', true],
];

let failed = 0;
for (const [name, withLimit] of ENDPOINTS) {
  const query = new URLSearchParams(withLimit ? { weeks, limit } : { weeks });
  const url = `${base}/api/v1/stats/${name}?${query}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const api = await res.json();
  const mongosh = JSON.parse(readFileSync(join(dir, `stats-${name}.json`), 'utf8'));
  let size = api.total;
  if (api.items) size = `${api.items.length} öğe`;
  else if (api.series) size = `${api.series.length} seri`;
  try {
    assert.equal(res.status, 200);
    assert.deepEqual(api, mongosh);
    console.log(`EŞİT  GET /stats/${name}?${query}  (HTTP ${res.status}, ${size})`);
  } catch (err) {
    failed += 1;
    console.log(`FARK  GET /stats/${name}?${query}  (HTTP ${res.status})\n${err.message}`);
  }
}
console.log(failed ? `SONUÇ: ${failed}/4 uç farklı` : 'SONUÇ: 4/4 uç mongosh çıktısıyla birebir aynı');
// process.exit() fetch'ten hemen sonra Windows'ta Node 24'ü düşürebiliyor (UV_HANDLE_CLOSING).
process.exitCode = failed ? 1 : 0;
