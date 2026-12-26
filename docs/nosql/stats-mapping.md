# Stats eşlemesi: grafik ↔ uç ↔ pipeline ↔ koleksiyon (4 = 4)

Admin istatistik panosundaki her grafik ya da kutucuk tek bir uca, her uç tek bir pipeline'a ve sabit bir kaynağa (§13.3) karşılık gelir. Pipeline ayrıntısı: [`aggregation.md`](aggregation.md). Ön yüz bileşenleri #125 (K5-10), gateway modülü K4-08.

| Ön yüz bileşeni (`frontend/src/components/charts/`) | Uç (`GET /api/v1`) | Gateway işleyicisi → servis (`gateway/src/modules/stats/`) | Pipeline (`@fraudshield/db-models/pipelines`) | Kaynak koleksiyon | Örnek yanıt | mongosh çıktısı | Ekran görüntüsü |
|---|---|---|---|---|---|---|---|
| `SummaryTiles.vue` (kutucuklar) | `/stats/summary?weeks` | `getStatsSummary` → `stats.summary()` | `summaryPipeline` (`STATS.summary`) | `daily_stats` (+ `model_versions`) | [`stats-summary.json`](samples/stats-summary.json) | `01-stats.txt` §summary | [grafik](../evidence/mongo/10-stats-mapping/screens/01-summary-grafik.png) · [tablo](../evidence/mongo/10-stats-mapping/screens/01-summary-tablo.png) |
| `WeeklyByCategoryChart.vue` (yığılmış sütun) | `/stats/weekly-by-category?weeks` | `getStatsWeeklyByCategory` → `stats.weeklyByCategory()` | `weeklyByCategoryPipeline` (`STATS['weekly-by-category']`) | `risk_events` (+ `scam_categories`) | [`stats-weekly-by-category.json`](samples/stats-weekly-by-category.json) | `01-stats.txt` §weekly-by-category | [grafik](../evidence/mongo/10-stats-mapping/screens/02-weekly-by-category-grafik.png) · [tablo](../evidence/mongo/10-stats-mapping/screens/02-weekly-by-category-tablo.png) |
| `TopReportedNumbersChart.vue` (yatay çubuk) | `/stats/top-reported-numbers?weeks&limit` | `getStatsTopReportedNumbers` → `stats.topReportedNumbers()` | `topReportedNumbersPipeline` (`STATS['top-reported-numbers']`) | `complaints` + `reported_numbers` | [`stats-top-reported-numbers.json`](samples/stats-top-reported-numbers.json) | `01-stats.txt` §top-reported-numbers | [grafik](../evidence/mongo/10-stats-mapping/screens/03-top-reported-numbers-grafik.png) · [tablo](../evidence/mongo/10-stats-mapping/screens/03-top-reported-numbers-tablo.png) |
| `MaliciousDomainsChart.vue` (yatay çubuk) | `/stats/malicious-domains?weeks&limit` | `getStatsMaliciousDomains` → `stats.maliciousDomains()` | `maliciousDomainsPipeline` (`STATS['malicious-domains']`) | `messages.links[]` (+ `blacklisted_domains`) | [`stats-malicious-domains.json`](samples/stats-malicious-domains.json) | `01-stats.txt` §malicious-domains | [grafik](../evidence/mongo/10-stats-mapping/screens/04-malicious-domains-grafik.png) · [tablo](../evidence/mongo/10-stats-mapping/screens/04-malicious-domains-tablo.png) |

mongosh çıktıları `docs/evidence/mongo/06-aggregation/` altındadır. Gateway yanıtının aynı parametrelerle mongosh çıktısına birebir eşit olduğu (weeks/limit = 8/10, 1/1, 26/50) ve 401/403/400 denetimleri: [`docs/evidence/mongo/08-stats-api/01-api-vs-mongosh.txt`](../evidence/mongo/08-stats-api/01-api-vs-mongosh.txt) (`bash db/evidence/08-stats-api.sh`). Elle denemek için: [`gateway/http/stats.http`](../../gateway/http/stats.http).

## Ön yüzdeki "Kaynak:" satırları için adlar

Dört grafik bileşeninin altındaki "Kaynak:" satırları bu kesin pipeline adlarını kullanır:

- Özet: `daily_stats` → `summaryPipeline` → `GET /stats/summary`
- Haftalık kategori: `risk_events` → `weeklyByCategoryPipeline` → `GET /stats/weekly-by-category`
- İhbar edilen numaralar: `complaints` + `reported_numbers` → `topReportedNumbersPipeline` → `GET /stats/top-reported-numbers`
- Zararlı alan adları: `messages.links[]` → `maliciousDomainsPipeline` → `GET /stats/malicious-domains`

## Gateway modülü (K4-08)

`gateway/src/modules/stats/` dosyaları Kişi 2'nin modül kalıbındadır:

| Dosya | Görev |
|---|---|
| `index.js` (routes) | Dört `GET` yolu; sırayla `authenticate` (belirteçsiz 401), `requirePermission('stats:read')` (yalnız admin; `user` 403), `validate` (zod: `weeks` 1-26, `limit` 1-50; geçersizse 400 `VALIDATION_ERROR`) |
| `handlers.js` (controller) | `operationId` adlı dört işleyici; servis varsa onun döndürdüğü tek belgeyi 200 ile yazar |
| `service.js` (service) | `createStatsService(db)`: `db.collection(STATS[ad].collection).aggregate(STATS[ad].build({ weeks, limit, now }))`; `db` yoksa 503 `SERVICE_UNAVAILABLE` |

```js
const { collection, build } = STATS['top-reported-numbers'];
const [body] = await db.collection(collection).aggregate(build({ weeks, limit, now: new Date() })).toArray();
res.status(200).json(body);                           // pipeline'ın tek belgesi = yanıt gövdesi
```

- Parametresiz çağrı `weeks=8`, `limit=10` ile aynıdır (`normalizeParams` varsayılanları). `limit` yalnız top-reported-numbers ve malicious-domains'te geçerlidir; diğer ikisinde yok sayılır.
- `activeModelVersion`, summary pipeline'ının `model_versions` üzerindeki `$lookup`'ından gelir (`isActive: true`); kayıt yoksa `null`.
- Hata gövdesi (`{code, message, details, requestId}`) ve `X-Request-Id` gateway çekirdeğinin ortak ara katmanlarından gelir; modül kendi hata biçimini yazmaz.
- `server.js`, `MONGO_URI` varsa servisi gerçek veritabanıyla kurar. `createApp()` servis verilmeden kurulduğunda (Mongo'suz testler) işleyiciler sözleşme örneklerini (`mocks/`) döndürür.

## Katman notu (§13.1, Kişi 2'nin 6 katman tablosu için)

| Parça | Katman |
|---|---|
| stats REST hizmeti (dört uç, `gateway/src/modules/stats/`) | 3. İş hizmeti |
| `packages/db-models` (`pipelines/`: stats pipeline üreticileri) | 5. Bileşen gerçekleme |
| MongoDB (`daily_stats`, `risk_events`, `complaints`, `reported_numbers`, `messages`, `blacklisted_domains`, `model_versions`, `scam_categories`) | 6. Operasyonel bileşenler |

[`soa-layers.md`](../soa-layers.md) §1'deki satırlar bununla uyumludur; 5. katman satırına yalnız "stats pipeline üreticileri" eklendi.

## Eşleşme kanıtı (K4-10, #46)

Dört grafiğin ekran görüntüsü, uç yanıtı ve mongosh çıktısının birebir eşleştiği bu tabloya göre kanıtlanır. Betik: `db/evidence/10-stats-mapping.sh` (ön koşul: yığın `VITE_USE_MOCKS=false` ile açık, tam seed).

```bash
npm i --no-save playwright@1 && npx playwright install chromium   # bir kez; kurulu Chrome ile: BROWSER_CHANNEL=chrome
bash db/evidence/10-stats-mapping.sh docs/evidence/mongo/10-stats-mapping
```

Betik her uç için üç şeyi karşılaştırır: ön yüzün ağdan aldığı yanıt, admin belirteciyle çağrılan uç yanıtı (`weeks=8&limit=10` ve parametresiz) ve `stats.mongosh.js` çıktısı. Her bileşenin grafik ve "Tablo olarak göster" görünümünü ekran görüntüsü olarak kaydeder, sonucu `docs/evidence/mongo/10-stats-mapping/README.md` tablosuna yazar; fark varsa 1 koduyla biter. Sonuç (2026-12-15): **4/4 eşleşiyor**, [`10-stats-mapping/README.md`](../evidence/mongo/10-stats-mapping/README.md) · tam pano görüntüsü: [`00-admin-stats.png`](../evidence/mongo/10-stats-mapping/screens/00-admin-stats.png).
