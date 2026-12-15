# Grafik ↔ uç ↔ pipeline eşleşmesi (K4-10, #46)

Koşu: 2026-12-15T20:37:53.225Z · `weeks=8`, `limit=10` · tam seed · `VITE_USE_MOCKS=false` · betik: `db/evidence/10-stats-mapping.sh`

| Ekrandaki bileşen | Uç | Ekranın aldığı yanıt = uç yanıtı | Uç yanıtı = mongosh çıktısı | Parametresiz = `weeks=8&limit=10` | Ekran |
|---|---|---|---|---|---|
| `SummaryTiles.vue` | `GET /stats/summary` | aynı | aynı | aynı | [grafik](screens/01-summary-grafik.png) · [tablo](screens/01-summary-tablo.png) |
| `WeeklyByCategoryChart.vue` | `GET /stats/weekly-by-category` | aynı | aynı | aynı | [grafik](screens/02-weekly-by-category-grafik.png) · [tablo](screens/02-weekly-by-category-tablo.png) |
| `TopReportedNumbersChart.vue` | `GET /stats/top-reported-numbers` | aynı | aynı | aynı | [grafik](screens/03-top-reported-numbers-grafik.png) · [tablo](screens/03-top-reported-numbers-tablo.png) |
| `MaliciousDomainsChart.vue` | `GET /stats/malicious-domains` | aynı | aynı | aynı | [grafik](screens/04-malicious-domains-grafik.png) · [tablo](screens/04-malicious-domains-tablo.png) |

Dosyalar: `mongosh/` (stats.mongosh.js çıktısı), `api/` (uç yanıtları), `ui/` (ön yüzün ağdan aldığı yanıtlar), `screens/` (tam ekran, her bileşenin grafik ve tablo görünümü, `ekrandaki-degerler.txt`).

Sayfadaki "Sahte kip etkin" rozeti sınıflandırıcının `MODEL_BACKEND=stub` kipini gösterir; istatistikler gateway üzerinden veritabanından gelir.

SONUÇ: 4/4 eşleşiyor
