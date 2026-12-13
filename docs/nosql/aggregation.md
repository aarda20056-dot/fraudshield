# Aggregation pipeline'ları (NoSQL 6: kümeleme ve fonksiyonlar), K4-06

Hocanın cevabına göre isterdeki "veri kümeleme" aggregation pipeline demektir; bu belge o isterin ana kanıtıdır (cluster kurulumu içermez). Kullanıcı tanımlı fonksiyonlar (`$function`, `$accumulator`) K4-07'dedir.

- **Kod:** `packages/db-models/pipelines/` (saf üretici fonksiyonlar, mongoose'a bağımlı değil). Gateway (K4-08) ve mongosh betikleri aynı fonksiyonları kullanır, ikinci kopya yoktur.
- **mongosh betikleri:** `db/aggregations/*.mongosh.js`. Hepsini çalıştıran kanıt betiği `db/evidence/06-aggregation.sh`.
- **Kanıt:** `docs/evidence/mongo/06-aggregation/` (seed veride, `NOW=2026-12-13T18:00:00+03:00`, MongoDB 7.0).
- **Örnek yanıtlar:** `docs/nosql/samples/stats-*.json` (Kişi 5'in sahte API'si ve Kişi 2'nin OpenAPI örnekleri için).
- **Grafik eşlemesi:** [`stats-mapping.md`](stats-mapping.md).

## 1. Ortak kurallar

| Kural | Nasıl |
|---|---|
| Parametreler (§13.3, §13.5) | `weeks` varsayılan 8 (1-26), `limit` varsayılan 10 (1-50). `normalizeParams()` geçersiz değerde `RangeError` atar; K4-08'de gateway bunu 400'e çevirir. |
| Hafta | Pazartesi başlar, saat dilimi `Europe/Istanbul`. Pencere `weekWindow(weeks, now)`: son hafta içinde bulunulan (yarım) haftadır, ilk gün `weeks - 1` hafta önceki pazartesidir. Gruplama `$dateTrunc` (`unit: 'week'`, `startOfWeek: 'monday'`, `timezone: 'Europe/Istanbul'`) ile yapılır; yoksa pazar gecesi 21:00Z'den sonraki kayıtlar yanlış haftaya düşer (test: `pipelines.test.js`). |
| Tek belge | Her stats pipeline'ı tam olarak bir belge döner ve o belge REST yanıt gövdesinin kendisidir (`gateway.yaml` şemaları). `$match`'ten sonraki işler `$facet` içindedir; `$facet` girdi boş olsa da bir belge ürettiği için veri yokken de sıfırlar ve boş diziler döner. |
| `$match` başta | İlk aşama her zaman `$match`, böylece indeks (ya da time-series kümelenmiş indeksi) kullanılabilir. |
| `$lookup` indeksli | Yabancı alanlar: `model_versions.isActive`, `scam_categories.slug` (benzersiz), `reported_numbers.number` (benzersiz), `blacklisted_domains.domain` (`{domain, source}` ve `{domain, isActive}`). |
| Yalnız yerleşik operatör | Dört stats pipeline'ında `$function`, `$accumulator`, `$where` yok (test ve `04-explain.txt` denetler). |

## 2. Dört stats pipeline'ı

### 2.1 summary ← `daily_stats`

**Amaç:** özet kutucukları: toplam analiz, etiket ve risk dağılımı, dolandırıcılık oranı, etkin model.

`$match` (`_id` gün dizesi aralığı) → `$facet` { `$group` (toplam; normal, advertisement, fraud; low, medium, high) } → `$lookup` model_versions (`isActive: true`) → `$project` (`$round` ve `$cond` ile `fraudRate`, sıfıra bölme yok).

Bucket deseni sayesinde 50.000 mesaj yerine pencere başına en çok 182 günlük belge okunur. `activeModelVersion` seed'de `null`'dır: `model_versions`'ı yalnız Kişi 1 aktarır.

### 2.2 weekly-by-category ← `risk_events`

**Amaç:** yığılmış sütun grafiği: hafta hafta dolandırıcılık kategorileri.

`$match` (`ts` aralığı, `meta.label: 'fraud'`) → `$facet` { `$group` {hafta, kategori} → `$group` kategori (hafta/sayı çiftleri, toplam) → `$lookup` scam_categories (ad, ata dizisi) → `$sort` (toplam azalan) → `$project` (`parentSlug` = ata dizisinin son elemanı; `counts` = `$map` + `$indexOfArray` ile `weekStarts` sırasında, veri olmayan hafta 0) }.

**Karar:** yalnız `fraud` etiketli olaylar sayılır. Normal ve reklam mesajlarının kategorisi çoğunlukla `other` olduğu için (seed'de 50.000 olayın 39.951'i), dahil edilseler grafik tek bir `other` çubuğuna dönerdi. `gateway.yaml` örneği de bu ölçektedir.

### 2.3 top-reported-numbers ← `complaints` + `reported_numbers`

**Amaç:** yatay çubuk grafiği: seçilen haftalarda en çok ihbar edilen numaralar.

`$match` (`createdAt` aralığı, `reportedNumber` dolu) → `$facet` { `$group` {numara, hafta} → `$sort` hafta → `$group` numara (toplam, `weeks[]`) → `$sort` (toplam azalan, numara) → `$limit` → `$lookup` reported_numbers (`reportCount`, `firstReportedAt`; tüm zamanlar) → `$project` (maske) }.

**Maske (KVKK):** `$concat` + `$substrCP` + `$strLenCP`: `+905550001023` → `+90 5** *** ** 23`. Açık numara yanıttan çıkmaz.

### 2.4 malicious-domains ← `messages.links[]`

**Amaç:** yatay çubuk grafiği: mesajlardaki zararlı bağlantıların alan adları.

`$match` (`createdAt` aralığı, `links.verdict: 'malicious'`) → `$facet` { `$unwind` links → `$match` verdict → `$project` alan adı (`$regexFind` ile `^şema://[kullanıcı@]ALAN[:port]`, `$toLower`) → `$group` → `$sort` → `$limit` → `$lookup` blacklisted_domains (`isActive: true`, aynı alan adı iki kaynaktaysa `seed` önce) → `$project` (`isBlacklisted`, `blacklistSource`) }.

Seed'deki zararlı alan adlarının bir kısmı yalnız Safe Browsing kararıyla gelir ve kara listede yoktur; bu yüzden örnekte `isBlacklisted: false` satırlar da vardır.

## 3. Sağlama ve ek kanıt pipeline'ları (yalnız mongosh)

| Pipeline | Koleksiyon | Ne gösterir | Sonuç (`02`, `03`) |
|---|---|---|---|
| Sağlama `crossCheckPipeline` | analysis_results | `$facet` {`total`, `byLabel`, `byChannel` (`$lookup` messages), `byRiskLevel`: `$bucket` sınırları `[0, risk.mediumThreshold, risk.highThreshold, 101]`, eşikler settings'ten} | weeks = 1, 8, 26 için toplam, etiket, risk bandı ve kanal summary/daily_stats ile **birebir aynı** (12/12) |
| `$graphLookup` `categoryTreePipeline` | scam_categories | Her kök kategorinin `parentId` zinciriyle tüm alt ağacı (`depthField`), yaprakları ve alt ağaçtaki etkin kalıp sayısı (`$lookup` scam_patterns) | 5 kök, 13 yaprak; alt ağaçlardaki kalıp toplamı 24 = etkin kalıp sayısı 24 |
| `$setWindowFields` `movingAveragePipeline` | daily_stats | Günlük sayının ve dolandırıcılık oranının 7 günlük hareketli ortalaması (`window: {documents: [-6, 0]}`) | Son 14 günün tablosu |
| `$merge` `rebuildDailyStatsPipeline` | analysis_results | daily_stats `totals`'ını ham kayıttan yeniden hesaplar ve `$merge` (`whenMatched: 'replace'`) ile yazar | 180 günün 180'i canlı daily_stats ile aynı; ikinci koşu aynı sonucu verir (idempotent) |

`$merge` hedefi ayrı bir deneme veritabanıdır (`fraudshield_k406.daily_stats_rebuilt`): canlı `daily_stats` değişmez ve koleksiyon sayısı 24 kalır. Betik karşılaştırmadan sonra deneme veritabanını siler.

## 4. explain özeti (`04-explain.txt`, weeks = 8, limit = 10)

| Uç | Koleksiyon | Plan | İncelenen belge | nReturned | Süre |
|---|---|---|---|---|---|
| summary | daily_stats | IXSCAN (`_id_`) → FETCH | 56 | 56 | 1 ms |
| weekly-by-category | risk_events | CLUSTERED_IXSCAN (time-series kovaları) | 1.183 kova | 527 | 7 ms |
| top-reported-numbers | complaints | COLLSCAN | 1.500 | 470 | 4 ms |
| malicious-domains | messages | COLLSCAN | 50.000 | 1.041 | 29 ms |

İlk ikisi bugün indeks kullanıyor: summary `_id` gün dizesi, risk_events time-series'in zamana göre kümelenmiş kovaları. complaints ve messages için `createdAt` indeksi henüz yok; `{createdAt: 1, reportedNumber: 1}` ve `{'links.verdict': 1, createdAt: -1}` indeksleri ve önce/sonra ölçümü K4-10'un maddesidir (`docs/plan/person-4.md`). Bu tablo o ölçümün "önce" satırıdır.

## 5. Aşama kullanım tablosu

`$facet` ve `$lookup` alt pipeline'ları dahil (`04-explain.txt` aynı tabloyu koddan üretir).

| Aşama | summary | weekly-by-category | top-reported-numbers | malicious-domains | sağlama | kategori ağacı | hareketli ort. | yeniden hesap |
|---|---|---|---|---|---|---|---|---|
| `$match` | x | x | x | x | x | x | x | |
| `$group` | x | x | x | x | x | | | x |
| `$lookup` | x | x | x | x | x | x | | x |
| `$unwind` | | | | x | | | | |
| `$facet` | x | x | x | x | x | | | |
| `$bucket` | | | | | x | | | |
| `$graphLookup` | | | | | | x | | |
| `$setWindowFields` | | | | | | | x | |
| `$merge` | | | | | | | | x |
| `$project` / `$set` | x | x | x | x | x | x | x | x |
| `$sort` / `$limit` | x | x | x | x | | x | x | |
| `$count` | | | | | x | x | | |

Kullanılan ifade operatörleri: `$dateTrunc`, `$dateToString`, `$round`, `$cond`, `$divide`, `$ifNull`, `$first`, `$last`, `$map`, `$let`, `$indexOfArray`, `$arrayElemAt`, `$concat`, `$substrCP`, `$strLenCP`, `$regexFind`, `$getField`, `$toLower`, `$size`, `$switch`, `$arrayToObject`, `$sortArray`, `$filter`, `$concatArrays`, `$toInt`.

## 6. Çalıştırma

```bash
# Depo kökünden; mongo konteyneri healthy ve tam seed yüklü (K4-05) iken. Çıktı geçici klasöre gider:
bash db/evidence/06-aggregation.sh
# Depodaki kanıtı ve örnek yanıtları bilerek yenilemek için (pencereyi sabitlemek isterseniz NOW verin):
NOW=2026-12-13T18:00:00+03:00 bash db/evidence/06-aggregation.sh docs/evidence/mongo/06-aggregation docs/nosql/samples
# Birim ve küçük veri kümesiyle Mongo testleri:
TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w packages/db-models
```

Tek bir betik: `mongosh "<admin URI>" --file db/aggregations/stats.mongosh.js` (ortam: `REPO_DIR` depo kökü, `WEEKS`, `LIMIT`, `NOW`, `SAMPLES_DIR`).
