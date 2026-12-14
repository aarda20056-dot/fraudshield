# Stats eşlemesi: grafik ↔ uç ↔ pipeline ↔ koleksiyon (4 = 4)

Admin istatistik panosundaki her grafik ya da kutucuk tek bir uca, her uç tek bir pipeline'a ve sabit bir kaynağa (§13.3) karşılık gelir. Pipeline ayrıntısı: [`aggregation.md`](aggregation.md). Ön yüz bileşenleri #125 (K5-10), gateway modülü K4-08.

| Ön yüz bileşeni (`frontend/src/components/charts/`) | Uç (`GET /api/v1`) | Pipeline (`@fraudshield/db-models/pipelines`) | Kaynak koleksiyon | Örnek yanıt | mongosh çıktısı |
|---|---|---|---|---|---|
| `SummaryTiles.vue` (kutucuklar) | `/stats/summary?weeks` | `summaryPipeline` (`STATS.summary`) | `daily_stats` (+ `model_versions`) | [`stats-summary.json`](samples/stats-summary.json) | `01-stats.txt` §summary |
| `WeeklyByCategoryChart.vue` (yığılmış sütun) | `/stats/weekly-by-category?weeks` | `weeklyByCategoryPipeline` (`STATS['weekly-by-category']`) | `risk_events` (+ `scam_categories`) | [`stats-weekly-by-category.json`](samples/stats-weekly-by-category.json) | `01-stats.txt` §weekly-by-category |
| `TopReportedNumbersChart.vue` (yatay çubuk) | `/stats/top-reported-numbers?weeks&limit` | `topReportedNumbersPipeline` (`STATS['top-reported-numbers']`) | `complaints` + `reported_numbers` | [`stats-top-reported-numbers.json`](samples/stats-top-reported-numbers.json) | `01-stats.txt` §top-reported-numbers |
| `MaliciousDomainsChart.vue` (yatay çubuk) | `/stats/malicious-domains?weeks&limit` | `maliciousDomainsPipeline` (`STATS['malicious-domains']`) | `messages.links[]` (+ `blacklisted_domains`) | [`stats-malicious-domains.json`](samples/stats-malicious-domains.json) | `01-stats.txt` §malicious-domains |

mongosh çıktıları `docs/evidence/mongo/06-aggregation/` altındadır.

## Ön yüzdeki "Kaynak:" satırları için adlar

#125'teki genel adlar ("özet kümeleme hattı" gibi) yerine şu adlar kullanılabilir:

- Özet: `daily_stats` → `summaryPipeline` → `GET /stats/summary`
- Haftalık kategori: `risk_events` → `weeklyByCategoryPipeline` → `GET /stats/weekly-by-category`
- İhbar edilen numaralar: `complaints` + `reported_numbers` → `topReportedNumbersPipeline` → `GET /stats/top-reported-numbers`
- Zararlı alan adları: `messages.links[]` → `maliciousDomainsPipeline` → `GET /stats/malicious-domains`

## Gateway'in yapacağı (K4-08)

```js
const { STATS, normalizeParams } = require('@fraudshield/db-models/pipelines');
const { collection, build } = STATS['top-reported-numbers'];
const params = normalizeParams(req.query);            // RangeError → 400
const [body] = await db.collection(collection).aggregate(build(params)).toArray();
res.json(body);                                       // pipeline'ın tek belgesi = yanıt gövdesi
```

## Eşleşme kanıtı (K4-10, #46)

Dört grafiğin ekran görüntüsü, uç yanıtı ve mongosh çıktısının birebir eşleştiği bu tabloya göre kanıtlanır. Betik: `db/evidence/10-stats-mapping.sh` (ön koşul: #147 main'de, yığın `VITE_USE_MOCKS=false` ile açık, tam seed).

```bash
npm i --no-save playwright@1 && npx playwright install chromium   # bir kez
bash db/evidence/10-stats-mapping.sh docs/evidence/mongo/10-stats-mapping
```

Betik her uç için üç şeyi karşılaştırır: ön yüzün ağdan aldığı yanıt, admin belirteciyle çağrılan uç yanıtı (`weeks=8&limit=10` ve parametresiz) ve `stats.mongosh.js` çıktısı. Her bileşenin grafik ve "Tablo olarak göster" görünümünü ekran görüntüsü olarak kaydeder, sonucu `docs/evidence/mongo/10-stats-mapping/README.md` tablosuna yazar; fark varsa 1 koduyla biter.
