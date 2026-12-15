# Kullanıcı tanımlı fonksiyonlar (NoSQL 7), K4-07

MongoDB'de kullanıcı tanımlı fonksiyon, sunucuda çalışan JavaScript gövdesidir. Aggregation'da iki operatörle yazılır: `$function` (ifade: bir değer üretir) ve `$accumulator` (biriktirici: `$group` içinde çok belgeden bir sonuç üretir). Bu projede yalnız mongosh kanıt betiklerinde kullanılır; REST'e giden dört stats pipeline'ı (K4-06) yalnız yerleşik operatör içerir.

- **Gövdeler (tek yer):** `db/evidence/udf.js`, `load()` ile yüklenir.
- **Demo:** `db/evidence/udf-demo.mongosh.js`. **Süre karşılaştırması:** `db/evidence/udf-benchmark.mongosh.js`. **Hepsi:** `bash db/evidence/07-udf.sh`.
- **Kanıt:** `docs/evidence/mongo/07-udf/` (seed veride, MongoDB 7.0).
- **Koruma testi:** `packages/db-models/test/pipelines.test.js` → `pipelines/` altında `$function`, `$accumulator` ya da `$where` geçerse başarısız.

## 1. Fonksiyonlar ve sonuçları

| Ad | Tür | Ne yapar | Sonuç (`01-udf-demo.txt`) |
|---|---|---|---|
| `riskLevel(score, medium, high)` | `$function` | Puandan bant: `[0, medium)` low, `[medium, high)` medium, `[high, 100]` high. Eşikler `settings` koleksiyonundaki `risk.mediumThreshold` (40) ve `risk.highThreshold` (70) değerlerinden okunup **argüman** olarak verilir (sunucudaki JS dış değişken göremez). | `analysis_results`'taki 50.000 belgede saklanan `riskLevel` ile **0 uyumsuzluk**; sınır değerleri (0, 39, 40, 70, 100) dahil 10 örnek elle doğrulandı. |
| `maskPhone(number)` | `$function` | `+905550001047` → `+90 5** *** ** 47` | `reported_numbers`'ta en çok ihbar edilen 10 numara raporu; 283 numaranın hepsinde K4-06'daki yerleşik maskeyle (`$concat` + `$substrCP`) aynı. |
| `topTerms` | `$accumulator` (`init` → `accumulate` → `merge` → `finalize`) | Fraud analizlerinde, kategori başına en sık 10 tetikleyici terim (`triggers[].term`), Türkçe küçük harfle birleştirilmiş. | 6 kategori; sayılar yerleşik `$group` sayımıyla aynı (0 uyumsuz). |

**Türkçe küçük harf:** sunucunun JS motoru `toLocaleLowerCase('tr')` yerel ayarını uygulamıyor: `'İSTANBUL IŞIK'` → `'i̇stanbul işik'` (İ birleşik noktalı i'ye, I ise ı yerine i'ye dönüyor; `01-udf-demo.txt` §0). Bu yüzden biriktirici önce `İ → i`, `I → ı` eşlemesini açıkça yapar, sonra `toLowerCase()` çağırır.

**`$accumulator` adımları:** `init` boş sayaç (`{counts: {}}`) kurar; `accumulate` her terim için sayacı artırır; `merge` farklı parçalardan (shard ya da diske taşma) gelen iki durumu birleştirir; `finalize` sayıya göre sıralayıp ilk 10'u döndürür.

## 2. Kabuk yardımcıları

`udf.js` yüklenince `fraudshield` nesnesi gelir:

- `fraudshield.userSummary(email)`: profil (parola özeti hariç), mesaj sayıları (toplam, fraud, yüksek risk, son mesaj), duruma göre ihbarlar, aile grubu ve rol.
- `fraudshield.weeklyReport(weekStart)`: verilen günün haftası için (pazartesiye yuvarlanır) K4-06'nın dört stats pipeline'ı `weeks = 1` ile çalışır; risk bantları ayrıca `$function riskLevel` ile `analysis_results`'tan yeniden sayılır. 2026-12-07 haftasında bant toplamı (1.802) summary toplamıyla aynı.

Yükleme: mongosh içinde `load('/yol/fraudshield/db/evidence/udf.js')`. Her oturumda hazır olsun isterseniz aynı satırı `~/.mongoshrc.js` dosyasına ekleyin (mongosh açılışta bu dosyayı çalıştırır). `weeklyReport` stats pipeline'larını `REPO_DIR` (varsayılan `/repo`) altından `require` eder.

## 3. `$function` / `$switch` süre karşılaştırması (`02-function-vs-switch.txt`)

Aynı bant hesabı, `analysis_results`'ın 50.000 belgesinde; önce birer ısıtma, sonra her yöntem 3 kez sırayla `explain('executionStats')` ile ölçüldü, ortanca:

| Yöntem | Plan | Tarama + `$project` (explain) | İstemci süresi |
|---|---|---|---|
| `$function` (sunucu JS) | PROJECTION_DEFAULT ← COLLSCAN | 109 ms | 111 ms |
| `$switch` (yerleşik) | PROJECTION_DEFAULT ← COLLSCAN | 34 ms | 33 ms |

İki yöntem aynı sonucu verir; `$function` yaklaşık **3,2 kat** yavaştır. Plan aynıdır, fark yalnız ifadenin değerlendirilmesindedir: her belge için JS motoruna geçiş ve BSON ↔ JS dönüşümü. (`$project` sorgu katmanına itildiği için süresi `$cursor` aşamasının `executionTimeMillis` değerinde görünür.)

## 4. Rapor notu

- **Eski yol:** sunucuda JavaScript çalıştırmanın eski yolu `db.eval()` (ve `system.js` koleksiyonunda saklanan fonksiyonlar) idi. `db.eval` 3.0'da kullanımdan kaldırıldı, 4.2'de tamamen kaldırıldı ([MongoDB 4.2 belgesi](https://docs.mongodb.com/v4.2/reference/method/db.eval/), [SERVER-33662](https://jira.mongodb.org/browse/SERVER-33662)).
- **Güncel yol:** 4.4 ile gelen `$function` ve `$accumulator`; aggregation içinde, belge başına çalışır.
- **`security.javascriptEnabled`:** sunucu tarafı JS varsayılan olarak açıktır; `$function`, `$accumulator` ve `$where` buna bağlıdır. Kullanılmıyorsa `security.javascriptEnabled: false` (ya da `--noscripting`) ile kapatılması önerilir ([MongoDB: server-side JavaScript](https://www.mongodb.com/docs/manual/core/server-side-javascript/)). Bu projede yalnız mongosh kanıtı kullandığı için demo veritabanında açık kalır; K4-11'in en az yetki çalışmasında üretim için kapatılması not edilebilir.
- **8.0 uyarısı (doğrulandı):** MongoDB 8.0'dan itibaren `$accumulator`, `$function` ve `$where` kullanımdan kaldırıldı (deprecated); çalıştıklarında sunucu uyarı loglar. Kaldırma tarihi henüz yok ([MongoDB 8.0 $function](https://mongodb.com/docs/v8.0/reference/operator/aggregation/function), [8.0 server-side JavaScript](https://www.mongodb.com/docs/v8.0/core/server-side-javascript/)). Proje 7.0 kullanıyor (`db.version()` = 7.0.x), bu yüzden uyarı bugün görülmez.
- **Ne zaman yerleşik operatör:** aynı iş yerleşik operatörle yazılabiliyorsa (bant hesabı `$switch`, maske `$concat` + `$substrCP`, sayım `$group` + `$sum`) her zaman yerleşik olanı seçin: 3 kat daha hızlı, indeks ve sorgu iyileştirmesinden yararlanır, 8.0 sonrası da destekleniyor. `$function` ancak yerleşik karşılığı olmayan mantıkta (ör. Türkçe'ye özgü harf eşlemesi, karmaşık metin işleme) ve tek seferlik analizde kabul edilebilir. Bu yüzden REST'e giden pipeline'larda yoktur ve koruma testi bunu güvenceye alır.
- **ORT-03:** hocaya sorulan "`$function` yeterli mi" sorusu açık. Cevap ne olursa olsun `$function`, `$accumulator` ve kabuk yardımcıları birlikte kanıtlandı; cevap gelince bu not güncellenecek.
