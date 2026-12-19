# Kanıt tablosu (ORT-08)

Kart: ORT-08 (#68). Sahibi: Kişi 3. Kişisel kartlar yalnızca satır girdisi verir; tablo burada tutulur.

İki dersin 16 isteri (6 SOA + 10 NoSQL) ve 24 koleksiyon, her biri kanıtıyla. Kanıt dosyaları `docs/evidence/` altındadır. Kural ([`decisions.md`](decisions.md) §11): protokol kanıtları gerçek kiplerle alınır, `stub` ya da `mock` kipiyle alınmış kanıt "tamam" sayılmaz.

**Durum değerleri:** **tamam** (kanıt depoda, gerçek kiplerle) · **kısmen** (kanıt var ama bir parçası eksik ya da sahte kipte alınmış; gerekçe yanında) · **bekliyor** (kanıt yok; sahibi ve bağlı kart yanında).

**Etiket:** Henüz `rc` ya da `v1.0` etiketi yok (ORT-05, #65). Aşağıdaki kanıtlar, yanlarındaki tarihte `main`'den alınmıştır. Kod dondurma günü (ORT-05) son koşu aynı etiketle alınıp bu sütun güncellenir.

Son güncelleme: 2026-12-18.

## Özet

| Bölüm | Toplam | tamam | kısmen | bekliyor |
|---|---|---|---|---|
| (a) SOA isterleri | 6 | 3 | 2 | 1 |
| (b) NoSQL isterleri | 10 | 10 | 0 | 0 |
| (c) Koleksiyonlar: yazan/okuyan kodda | 24 | 22 | 0 | 2 |
| (c) Koleksiyonlar: gerçek akış sonrası sayım ve örnek | 24 | 0 | 0 | 24 (ORT-05) |

Teslimi engelleyen iki şey var: gerçek model (K1-08, #8) bağlanmadan gRPC satırı ve iki "kısmen" satırı kapanmaz; `training_samples` ile `model_versions` koleksiyonlarına kodda yazan yok (K1-09, #9). Ayrıntı ve sahipler en altta, [Açık işler](#açık-işler-ve-sahipleri) bölümünde.

## (a) SOA isterleri

Girdi: Kişi 2'nin izlenebilirlik tablosu ([`soa-layers.md`](soa-layers.md) §7, #23).

| # | İster | Sorumlu | Kanıt | Tarih | Durum |
|---|---|---|---|---|---|
| S1 | 6 katmanlı SOA tasarımı | Kişi 2 | [`soa-layers.md`](soa-layers.md) §1 katman tablosu (§13.1'deki adlarla: İşletme alanı, İş prosesi, İş hizmeti, Altyapı hizmetleri, Bileşen gerçekleme, Operasyonel bileşenler), §2 bileşen ↔ katman, diyagramlar [`soa-layers.png`](diagrams/soa-layers.png) ve [`deployment.png`](diagrams/deployment.png) | 2026-12-17 | **tamam** |
| S2 | SOAP ile iletişim | Kişi 3 | [`evidence/soap/`](evidence/soap/README.md): WSDL gerçek HTTP'den, port 8001 (`01`); `CreateComplaint`, `GetComplaintStatus` istek/yanıt zarfları (`02`–`04`); iki `ComplaintFault` (`05`, `06`); SoapUI koşusu ve görüntüleri (`11`–`16`); gateway ile complaint-soap loglarında aynı `requestId` ve `complaintNo` (`17`, ayrıca [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt)); complaint-soap kapalıyken `502 COMPLAINT_SERVICE_UNAVAILABLE` ve `failed` kaydı ([`k2-09-compose-retry.txt`](evidence/soap/k2-09-compose-retry.txt), uçtan uca senaryo 6a); Teknik ayrıntı paneli (`18`) | 2026-12-14 – 16 | **tamam** |
| S3 | gRPC ile iletişim | Kişi 1 (sunucu), Kişi 2 (istemci) | `docs/evidence/grpc/` boş. Gerekenler: `ClassifierService.ClassifyMessage` için `grpcurl` isteği ve yanıtı, aynı `message_id`'yi gösteren ml-service ve gateway logları, `modes.modelBackend=real` görünen `GET /health`. Stub modelle alınmış log eşleşmesi var ([`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt)) ama kural gereği sayılmaz | – | **bekliyor** (K1-08 #8, K1-12 #12) |
| S4 | Node.js/Vue.js ile yazılmış API | Kişi 2 (gateway, sözleşme), Kişi 5 (ön yüz) | [`gateway.yaml`](../contracts/openapi/gateway.yaml) (Swagger UI `/api/v1/docs`); auth akışı [`auth-flow.txt`](evidence/gateway/05-auth/auth-flow.txt); stats uçları [`08-stats-api/`](evidence/mongo/08-stats-api/01-api-vs-mongosh.txt); ön yüzün gerçek gateway'e bağlı olduğu ekran [`10-stats-mapping/screens/`](evidence/mongo/10-stats-mapping/screens/00-admin-stats.png). Eksik: (a) `VITE_USE_MOCKS=false` iken ağ sekmesinde isteklerin `:8080/api/v1`'e gittiğini gösteren görüntü, bugün alınabilir; (b) "Sahte kip etkin" rozetinin olmadığı görüntü. Rozet yalnız `VITE_USE_MOCKS=false` ile kaybolmaz: `GET /health` içinde `modes.modelBackend=real` ve `modes.safeBrowsingMode=live` de gerekir (`frontend/src/stores/health.js`, `stub` ya da `mock` iken rozet bilerek görünür kalır), yani (b) K1-08'e bağlı | 2026-12-11 – 15 | **kısmen** (ağ sekmesi: Kişi 5, K5-12 #60; rozetsiz görüntü: K1-08 #8 sonrası) |
| S5 | En az bir hazır API | Kişi 2 | [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt): `SAFE_BROWSING_MODE=live`, Google test adresi için `verdict: malicious`, `source: safe_browsing`; aynı mesaj tekrarında `source: blacklist`. Aynı isteğin link-check logu [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt) içinde. Hazır API gerçek kipte; o koşuda model `stub` idi, bu satırı etkilemez | 2026-12-15 | **tamam** |
| S6 | Mimariye uygun API | Kişi 2 | [`soa-layers.md`](soa-layers.md) §5 katman eşlemesi (2 İş prosesi → 3 İş hizmeti → 4 Altyapı hizmeti → 6 hazır API), [`analysis-flow.md`](analysis-flow.md); `steps[]` çıktısı [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt) içinde. Eksik: aynı çağrının `MODEL_BACKEND=real` ile alınmış hali | 2026-12-15 | **kısmen** (gerçek modelle son koşu: Kişi 2, K2-10 #22, K1-08'e bağlı) |

## (b) NoSQL isterleri

Girdi: Kişi 4'ün NoSQL raporu ([`nosql/report.md`](nosql/report.md), "İsterlerin karşılanması" tablosu). Bölüm numaraları o rapora aittir.

| # | İster | Sorumlu | Kanıt | Tarih | Durum |
|---|---|---|---|---|---|
| N1 | Yarı yapısal / yapısal olmayan veri | Kişi 4 | Rapor §2; [`samples-and-patterns.txt`](evidence/mongo/02-data-model/samples-and-patterns.txt); envanter [`data-model.md`](nosql/data-model.md) §1 | 2026-12-10 | **tamam** |
| N2 | En az 20 koleksiyon | Kişi 4 | Rapor §3; [`02-count-collections.txt`](evidence/mongo/03-collections/02-count-collections.txt): 23 standart + 1 zaman serisi = 24, `system.*` sayılmadı. Her birinin yazanı ve okuyanı aşağıda (c) bölümünde | 2026-12-14 | **tamam** |
| N3 | En az 2 iç içe koleksiyon | Kişi 4 | Rapor §4: 6 gömülü yapı (`family_groups.members[]`/`invites[]`, `complaints.statusHistory[]`, `messages.analysis`/`links[]` ve diğerleri); [`samples-and-patterns.txt`](evidence/mongo/02-data-model/samples-and-patterns.txt), örnek belgeler [`04-db-models/`](evidence/mongo/04-db-models/) | 2026-12-10 | **tamam** |
| N4 | En az 5 veri modeli | Kişi 4 | Rapor §5: 9 belge modelleme biçimi, her biri bir sorguyla; [`04-modeling-patterns.txt`](evidence/mongo/03-collections/04-modeling-patterns.txt) | 2026-12-11 | **tamam** |
| N5 | CRUD | Kişi 4 | Rapor §6: 39 mongosh örneği [`03-crud.txt`](evidence/mongo/05-crud/03-crud.txt) ve aynı işlemlerin REST API izi [`01-api-crud-trace.txt`](evidence/mongo/09-api-crud/01-api-crud-trace.txt); servis kullanıcısıyla yazma [`04-notification-rw.txt`](evidence/mongo/05-crud/04-notification-rw.txt) | 2026-12-13 – 14 | **tamam** |
| N6 | Kümeleme ve fonksiyonlar | Kişi 4 | Rapor §8: uygulamadaki 4 aggregation pipeline + 4 ek; [`06-aggregation/`](evidence/mongo/06-aggregation/01-stats.txt), çapraz denetim `02-cross-check.txt` | 2026-12-13 | **tamam** |
| N7 | Kullanıcı tanımlı fonksiyon | Kişi 4 | Rapor §9: 2 `$function`, 1 `$accumulator`, 2 kabuk fonksiyonu; [`01-udf-demo.txt`](evidence/mongo/07-udf/01-udf-demo.txt), [`02-function-vs-switch.txt`](evidence/mongo/07-udf/02-function-vs-switch.txt) | 2026-12-13 | **tamam** |
| N8 | Sorgu performansı | Kişi 4 | Rapor §10: 11 indeks, 12 sorguda `explain()` önce/sonra; [`03-measure.txt`](evidence/mongo/10-performance/03-measure.txt), ham çıktı `explain-raw.json` | 2026-12-15 | **tamam** |
| N9 | Yetkilendirme | Kişi 4 | Rapor §11: 7 DB kullanıcısı, 6 özel rol, 22 senaryo; [`01-authz-test.txt`](evidence/mongo/11-authz/01-authz-test.txt); servis kullanıcıları [`k3-10-service-users/`](evidence/mongo/k3-10-service-users/README.md). K4-11'in açık PR'ı (#184) birleşince bu iki dosya yenilenir | 2026-12-15 – 17 | **tamam** |
| N10 | Ön yüz | Kişi 4, Kişi 5 | Rapor §12: 4 grafik ↔ 4 uç ↔ 4 pipeline, değerler birebir; [`10-stats-mapping/`](evidence/mongo/10-stats-mapping/README.md) (API, mongosh, arayüz JSON'u ve ekran görüntüleri); ön yüz girdisi [`report/soa-k5.md`](report/soa-k5.md) §4 | 2026-12-15 | **tamam** |

## (c) 24 koleksiyon: yazan ve okuyan

Amaç, sayıyı doldurmak için açılmış koleksiyon olmadığını göstermek. "Yazan" ve "okuyan" sütunları kaynak koddan doğrulandı (2026-12-18, `main` 612128d); [`data-model.md`](nosql/data-model.md) §2 ve §4 ile karşılaştırıldı. Çalışma anında bütün erişim resmî `mongodb` sürücüsüyle (`db.collection('<ad>')`) yapılır; `packages/db-models` paketindeki Mongoose modelleri çalışma anında kullanılmaz, paketten yalnız istatistik yazıcısı ve pipeline üreticileri kullanılır. Satır numaraları o commit'e göredir.

**Sayım ve örnek belge:** [`db/evidence/ort-08-collections.mongosh.js`](../db/evidence/ort-08-collections.mongosh.js) her koleksiyon için `countDocuments` ve bir örnek belge yazar. Örnek belgeye yalnız koleksiyon başına bir izin listesindeki yaprak yollar girer (kimlik, enum, sayı, tarih); üst nesneler (`preferences`, `meta`, `totals`, `settings.value` ...) bütün olarak alınmaz, içlerine sonradan eklenen alan da gizli kalır. Yaprakta nesne çıkarsa yerine `[gizli]` yazılır; `settings.value` yalnız bilinen sayısal ayarlarda (`risk.mediumThreshold`, `risk.highThreshold`) gösterilir. E-posta, ad, telefon, gönderen, mesaj metni, bağlantı adresi, IP, davet bilgisi, bildirim içeriği ve benzeri alanlar listede olmadığı için çıkmaz. [`ort-08-collections.selftest.sh`](../db/evidence/ort-08-collections.selftest.sh) bu alanlara ve izinli üst nesnelerin içine saklanmış alanlara sahte değerler yazıp çıktıda arar, yaprak alanların hâlâ basıldığını ve sayısal ayarın göründüğünü de denetler; 2026-12-18: sızan satır 0, 24 örneğin 24'ü basıldı, `[gizli]` 4 yerde (listeye bilerek `email` ya da `preferences.secret` eklenince test kaldı). Kart, bu çıktının tam seed üzerinde gerçek akış koştuktan sonra alınmasını istiyor; bu yüzden ORT-05 günü alınıp `docs/evidence/mongo/ort-08-collections.txt` olarak eklenecek. 2026-12-18'de yerel bir veritabanında denendi: 24 koleksiyonun 24'ü var, betik çalışıyor (o veritabanı tam seed'li olmadığı için çıktı kanıt olarak konmadı).

| # | Koleksiyon | Yazan (çalışma anı) | Okuyan (çalışma anı) | Durum |
|---|---|---|---|---|
| 1 | `users` | gateway auth: `gateway/src/data/mongoStore.js:97` (POST /auth/register); `:112`–`:131` giriş, ad, tercihler | `mongoStore.js:105` (POST /auth/login); notification `services/notification/src/repository.js:46` | tamam |
| 2 | `roles` | seed (`db/seed/seed.js:66`); referans veri | `gateway/src/lib/rolesRepository.js:23` → yetki ara katmanı | tamam (referans veri) |
| 3 | `devices` | `mongoStore.js:170` (girişte upsert) | `mongoStore.js:181` → GET /users/me/devices | tamam |
| 4 | `sessions` | `mongoStore.js:142` (girişte), `:154`, `:158` | `mongoStore.js:154` → POST /auth/refresh, `:161` | tamam |
| 5 | `family_groups` | `mongoStore.js:209` (POST /family-groups), `:247`–`:281` davet, kabul, üye çıkarma | `mongoStore.js:234` → GET /family-groups/mine, /family-alerts; notification `repository.js:57` (alıcı seçimi) | tamam |
| 6 | `messages` | `gateway/src/modules/messages/analysis.js:91` (POST /messages/analyze) | `modules/messages/history.js:36` → GET /messages; `mongoStore.js:433` → /family-alerts; malicious-domains pipeline | tamam |
| 7 | `analysis_results` | `analysis.js:95`, `:119` | `history.js:53` → GET /messages/:id; `modules/complaints/writer.js:37` | tamam |
| 8 | `user_feedback` | `history.js:75`, `:83` (POST /messages/:id/feedback); `modules/admin/service.js:211` (PATCH /admin/feedback/:id) | `admin/service.js:184` → GET /admin/feedback | tamam (not: `usedInModelVersion` alanını yazan kod yok, K1-10 #10) |
| 9 | `link_checks` | link-check `services/link-check/src/checkUrls.js:110` (önbellek upsert) | `checkUrls.js:75` → POST /internal/link-check | tamam |
| 10 | `blacklisted_domains` | `checkUrls.js:111` (Safe Browsing `malicious` dediğinde); seed `seed.js:128` | `checkUrls.js:69`; stats `$lookup` → GET /stats/malicious-domains | tamam |
| 11 | `scam_categories` | seed (`seed.js:86`); referans veri | `packages/db-models/pipelines/stats.js:94` `$lookup` → GET /stats/weekly-by-category | tamam (referans veri) |
| 12 | `scam_patterns` | seed (`seed.js:101`, Kişi 1'in kalıp dosyasından); referans veri | `gateway/src/lib/classifierCatalog.js:16` (analiz akışı). ml-service bugün kalıpları dosyadan okur; Mongo'ya geçiş K1-08 (#8) | tamam (referans veri) |
| 13 | `complaints` | `mongoStore.js:325`, `:339` (POST /complaints); durum eşitleme işi `gateway/src/jobs/complaintStatusSync.js` → `mongoStore.js:366`, `:375` | `mongoStore.js:311` → GET /complaints, `:318` → GET /complaints/:id; top-reported-numbers pipeline | tamam |
| 14 | `institution_complaints` | complaint-soap `services/complaint-soap/src/repository.js:27` (`CreateComplaint`), `:45`–`:61` durum zamanlayıcısı ve elle ilerletme | `repository.js:31` → `GetComplaintStatus` (gateway bu koleksiyona SOAP üzerinden ulaşır) | tamam |
| 15 | `reported_numbers` | `modules/complaints/writer.js:74` (POST /complaints, upsert) | `analysis.js:82` (öneriler); stats `$lookup` → GET /stats/top-reported-numbers | tamam |
| 16 | `notifications` | yalnız notification: `services/notification/src/repository.js:95`, `:119`–`:148` (yazma, yeniden deneme, okundu) | gateway `mongoStore.js:399` → GET /notifications; notification `repository.js:111` | tamam |
| 17 | `notification_templates` | seed (`seed.js:108`) ve elle yükleme betiği `services/notification/scripts/load-templates.js:31`; referans veri | notification `repository.js:83` (şablon seçimi) | tamam (referans veri) |
| 18 | `training_samples` | **yok.** Seed bilerek dokunmuyor, ml-service'in veritabanı kodu yok | **yok** | **bekliyor** (Kişi 1, K1-09 #9) |
| 19 | `model_versions` | **yok.** Seed bilerek dokunmuyor | `classifierCatalog.js:46` (etkin model sürümü), summary pipeline `$lookup` → GET /stats/summary | **bekliyor** (Kişi 1, K1-09 #9) |
| 20 | `daily_stats` | `packages/db-models/src/stats.js:79` `recordAnalysisStats` (analiz akışından) | `modules/stats/service.js:22` → GET /stats/summary | tamam |
| 21 | `risk_events` (zaman serisi) | `packages/db-models/src/stats.js:97` | `stats/service.js:22` → GET /stats/weekly-by-category | tamam |
| 22 | `audit_logs` | `gateway/src/lib/audit.js:21` `writeAuditLog` (auth, analiz, ihbar, admin) → `mongoStore.js:452` | Uygulamada okuyan uç yok; tasarım gereği `admin` DB kullanıcısı okur ([`data-model.md`](nosql/data-model.md) §2.22): [`02-audit-logs-mongosh.txt`](evidence/mongo/09-api-crud/02-audit-logs-mongosh.txt), [`03-compass-audit-logs.png`](evidence/mongo/09-api-crud/03-compass-audit-logs.png) | tamam (yalnız ekleme, okuyan yönetici) |
| 23 | `education_contents` | seed (`seed.js:119`); referans veri | `modules/education/service.js:25` → GET /education-contents, `:36` → GET /education-contents/:slug | tamam (referans veri) |
| 24 | `settings` | `modules/admin/service.js:93`–`:162` (PUT /admin/settings); ilk değerler seed | `classifierCatalog.js:26` (risk eşikleri); `admin/service.js:79` → GET /admin/settings | tamam |

"Referans veri": çalışma anında değişmeyen katalog ve şablonlar. Yazanı seed (ya da elle yükleme betiği), okuyanı çalışan bir servistir; boş açılmış koleksiyon değildir.

## ORT-04 ön koşul provası (2026-12-18)

Entegrasyon gününden önce, bugün mümkün olan kısım denendi (`main` 612128d):

- `VITE_USE_MOCKS=false docker compose up -d --build --wait`: sekiz konteynerin sekizi `healthy`; kökteki `GET /health` beş servisi `up` gösterdi. Kipler `modelBackend: stub`, `safeBrowsingMode: mock`: gerçek model yok (K1-08), bu makinede Safe Browsing anahtarı yok.
- Uçtan uca testler (`E2E_DESTRUCTIVE=1 npm run test:e2e`, `tests/e2e/`): 13 testin 13'ü geçti (senaryo 1-6 ve auth). Servis düşmesi senaryoları dahil: complaint-soap kapalıyken 502 + `failed`, açılınca `received`; ml-service kapalıyken 503.
- Prova sırasında bulunan iki ortam sorunu (kod hatası değil):
  1. Volume'u eski bir veritabanında doğrulayıcılar güncel değildi; `messages.sender = null` reddedildi ve analiz 500 döndü. Çözüm, veri silmeden: `db/init/01-collections.js`'i yeniden uygulamak. Komut [`demo/k3-demo.md`](demo/k3-demo.md) §3'e K10 olarak eklendi. (`bash db/evidence/03-collections.sh` da 1. adımda aynı işi yapar ama 2. adımda duruyor; aşağıda Kişi 4'ün satırı.)
  2. `.env`'de `STATUS_STEP_SECONDS=5` iken senaryo 4 durumu `in_review` yerine `resolved` görür (kurum iki adım atar, eşitleme 60 sn'de bir). Varsayılan 60 ile geçti. Kontrol listesindeki "STATUS_STEP_SECONDS varsayılan 60'ta kalır" maddesi bu yüzden önemli.

## Açık işler ve sahipleri

Kartın teslim ölçütü için kapanması gerekenler. Her satır, sahibinin kendi kartına bağlı.

| İş | Sahip | Kart | Bağımlılık |
|---|---|---|---|
| Gerçek modeli servise bağla; `GET /health` `modelBackend: real` | Kişi 1 | K1-08 #8 | K1-05, K1-06, K1-07 |
| gRPC kanıtı: `grpcurl` + iki tarafın logu + `real` `/health` → `docs/evidence/grpc/` (S3) | Kişi 1, Kişi 2 | K1-12 #12 | K1-08 |
| `training_samples` ve `model_versions`'a yazan aktarım betiği (c-18, c-19); `user_feedback.usedInModelVersion` | Kişi 1 | K1-09 #9, K1-10 #10 | K1-06 |
| Mimariye uygun API'nin gerçek modelle son koşusu (S6) | Kişi 2 | K2-10 #22 | K1-08 |
| Ağ sekmesi görüntüsü, `VITE_USE_MOCKS=false`: istekler `:8080/api/v1`'e gidiyor (S4) | Kişi 5 | K5-12 #60 | – (bugün alınabilir) |
| "Sahte kip etkin" rozetinin olmadığı ekran (S4): `VITE_USE_MOCKS=false`, `modes.modelBackend=real`, `modes.safeBrowsingMode=live` | Kişi 5 | K5-12 #60 | K1-08 #8; Safe Browsing anahtarı olan makine |
| Yetki kanıtını K4-11 birleşince yenile (N9) | Kişi 4 | K4-11 #47, K4-12 #48 | #184'ün onayları |
| `db/evidence/count-collections.mongosh.js` görünümde (`v_users_masked`, `db/init/03-roles.js`) `getIndexes()` çağırıp hata veriyor; bu yüzden `bash db/evidence/03-collections.sh` bugünkü `main` şemasında 2. adımda duruyor. Görünümler indeks listesinden atlanmalı, sonra N2 kanıtı yenilenmeli | Kişi 4 | K4-12 #48 | – |
| 24 koleksiyonun sayım ve örnek çıktısı, tam seed + gerçek akış sonrası (c) | Kişi 3, Kişi 4 | ORT-08 #68 | ORT-05 #65 |
| Her kanıtı sahibi olmayan biri doğrular; gizli bilgi taraması; paket, `v1.0` etiketi, `docs/delivery/` | Herkes, yürüten Kişi 3 | ORT-08 #68 | ORT-05, ORT-06 #66 |

Gizli bilgi taraması 2026-12-18'de bir kez yapıldı (depo public yapılmadan önce): çalışma ağacında, 547 commit'lik git geçmişinde, PR, issue ve yorumlarda API anahtarı, gerçek parola ya da gerçek kişisel veri bulunmadı. Teslimden önce yeniden yapılacak.
