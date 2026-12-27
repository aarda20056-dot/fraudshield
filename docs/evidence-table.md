# Kanıt tablosu (ORT-08)

Kart: ORT-08 (#68). Sahibi: Kişi 3. Kişisel kartlar yalnızca satır girdisi verir; tablo burada tutulur.

İki dersin 16 isteri (6 SOA + 10 NoSQL) ve 24 koleksiyon, her biri kanıtıyla. Kanıt dosyaları `docs/evidence/` altındadır. Kural ([`decisions.md`](decisions.md) §11): protokol kanıtları gerçek kiplerle alınır, `stub` ya da `mock` kipiyle alınmış kanıt "tamam" sayılmaz.

**Kod ile kanıt ayrı tutulur.** Bir isterin kodunun `main`'de bulunması, o isterin çalıştığının kanıtlandığı anlamına gelmez. SOA tablosunda **Kod (main)** sütunu isteri karşılayan kodun `main`'de olup olmadığını, **Durum** sütunu çalıştığının depodaki bir kanıt dosyasıyla gösterilip gösterilmediğini söyler.

**Durum değerleri:**

- **tamam**: kanıt `main`'de, gerçek kiplerle alınmış.
- **PR'da bekliyor (#n)**: kanıt alınmış ama açık bir PR'da duruyor; PR birleşince "tamam" olur.
- **eksik**: kanıt henüz alınmamış ya da depoda dosya olarak yok; sahibi ve kartı yanında.

Bir isterin parçaları farklı durumdaysa satırın durumunu en geride kalan parça belirler; diğer parçalar ayrı sütunlarda görünür.

**Etiket:** Henüz `rc` ya da `v1.0` etiketi yok (ORT-05, #65). Aşağıdaki kanıtlar, yanlarındaki tarihte `main`'den alınmıştır. Kod dondurma günü (ORT-05) son koşu aynı etiketle alınıp bu sütun güncellenir.

Son güncelleme: 2026-12-27 akşamı (`main` 31d1f52; #257, #263–#272 birleştikten sonra; açık PR yok).

## Özet

| Bölüm | Toplam | Kodu `main`'de | tamam | PR'da bekliyor | eksik |
|---|---|---|---|---|---|
| (a) SOA isterleri | 6 | 6 | 6 | 0 | 0 |
| (b) NoSQL isterleri | 10 | 10 | 10 | 0 | 0 |
| (c) Koleksiyonlar: yazan/okuyan kodda | 24 | 24 | 24 | 0 | 0 |
| (c) Koleksiyonlar: gerçek akış sonrası sayım ve örnek | 24 | – | 24 | 0 | 0 (`training_samples` ayrı kurulumda sayıldı, bkz. (c)) |

Altı SOA isterinin altısının da kodu ve gerçek kiplerle alınmış kanıtı `main`'de. 2026-12-21'de tamamlananlar:

- **S3 gRPC:** Gateway tarafı da gerçek modelle `main`'de (K2-10, #215).
- **S4 Node.js/Vue.js:** Canlı kip ekranı ve tarayıcı ağ kaydı `main`'de (#217).
- **S6 Mimariye uygun API:** Gerçek modelle `steps[]` çıktısı `main`'de (K2-10, #215).

Gerçek kiplerle son koşu (`real`, `live`, `VITE_USE_MOCKS=false`; `main` 21275f9, 2026-12-26) [`evidence/final-run/`](evidence/final-run/README.md) altında: birim ve modül testleri, SoapUI, uçtan uca 13/13, canlı Safe Browsing ve ekran adımları (K3-12, #253). Etiketten önce alındığı için ORT-05'teki `v1.0-rc1` koşusunun yerine geçmez.

2026-12-18'deki iki engel kalktı: gerçek model `main`'de (K1-08, #213), `training_samples` ve `model_versions` koleksiyonlarına yazan betikler birleşti (K1-09 #201, K1-10 #204). Ayrıntı ve sahipler en altta, [Açık işler](#açık-işler-ve-sahipleri) bölümünde.

## (a) SOA isterleri

Girdi: Kişi 2'nin izlenebilirlik tablosu ([`soa-layers.md`](soa-layers.md) §7, #23).

| # | İster | Sorumlu | Kod (`main`) | Kanıt `main`'de | Kanıt açık PR'da | Eksik | Tarih | Durum |
|---|---|---|---|---|---|---|---|---|
| S1 | 6 katmanlı SOA tasarımı | Kişi 2 | Tasarım isteri; belge ve diyagramlar `main`'de | [`soa-layers.md`](soa-layers.md) §1 katman tablosu (§13.1'deki adlarla: İşletme alanı, İş prosesi, İş hizmeti, Altyapı hizmetleri, Bileşen gerçekleme, Operasyonel bileşenler), §2 bileşen ↔ katman, diyagramlar [`soa-layers.png`](diagrams/soa-layers.png) ve [`deployment.png`](diagrams/deployment.png); §3 slayt karşılaştırması ve gerçek kip kanıtlarına bağlı §7 izlenebilirlik tablosu (#232) | – | – | 2026-12-17 | **tamam** |
| S2 | SOAP ile iletişim | Kişi 3 | var: `services/complaint-soap/`, [`complaint.wsdl`](../contracts/wsdl/complaint.wsdl), `gateway/src/clients/complaintSoapClient.js` | [`evidence/soap/`](evidence/soap/README.md): WSDL gerçek HTTP'den, port 8001 (`01`); `CreateComplaint`, `GetComplaintStatus` istek/yanıt zarfları (`02`–`04`); iki `ComplaintFault` (`05`, `06`); SoapUI koşusu ve görüntüleri (`11`–`16`); gateway ile complaint-soap loglarında aynı `requestId` ve `complaintNo` (`17`, ayrıca [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt)); complaint-soap kapalıyken `502 COMPLAINT_SERVICE_UNAVAILABLE` ve `failed` kaydı ([`k2-09-compose-retry.txt`](evidence/soap/k2-09-compose-retry.txt), uçtan uca senaryo 6a); Teknik ayrıntı paneli (`18`) | – | – | 2026-12-14 – 16 | **tamam** |
| S3 | gRPC ile iletişim | Kişi 1 (sunucu), Kişi 2 (istemci) | var: `services/ml-service/app/server.py`, [`classifier.proto`](../contracts/proto/classifier.proto), `gateway/src/clients/classifierClient.js` | K1-08 (#213), `MODEL_BACKEND=real`, model `v1.0`: `ClassifierService/ClassifyMessage` için 15 demo mesajının `grpcurl` isteği ve yanıtı [`03-classify-15-demo.txt`](evidence/grpc/03-classify-15-demo.txt); aynı 15 `message_id` ile ml-service logu, açılış satırında `model_backend: real` ve `pattern_source: mongodb:scam_patterns` [`04-server-log.txt`](evidence/grpc/04-server-log.txt); `grpc.health.v1` denetimi ve `scam_patterns` boşken servisin açılmaması [`01-startup-without-patterns.txt`](evidence/grpc/01-startup-without-patterns.txt); kalıp denetimi [`02-check-patterns.txt`](evidence/grpc/02-check-patterns.txt). Gateway tarafı (K2-10, #215): `GET /health` içinde `modelBackend: real`, `POST /messages/analyze` HTTP 200 ve gateway ile ml-service loglarında aynı `message_id` [`05-gateway-real-model.txt`](evidence/grpc/05-gateway-real-model.txt). Güncel modelle üç sınıfın `grpcurl` çağrısı ve sunucu logu (K1-11, #223): [`06-k1-11-three-calls.txt`](evidence/grpc/06-k1-11-three-calls.txt), [`07-k1-11-server-log.txt`](evidence/grpc/07-k1-11-server-log.txt); sözleşme ve altın küme testleri [`test_contract.py`](../services/ml-service/tests/test_contract.py), [`test_golden.py`](../services/ml-service/tests/test_golden.py) Son yapı, tam seed: temiz kurulum [`08-clean-install-real-model.txt`](evidence/grpc/08-clean-install-real-model.txt) (K1-12, #270); demo makinesi, `real` / `live` [`09-demo-machine-real-live.txt`](evidence/grpc/09-demo-machine-real-live.txt) | – | – | 2026-12-18 – 21 | **tamam** |
| S4 | Node.js/Vue.js ile yazılmış API | Kişi 2 (gateway, sözleşme), Kişi 5 (ön yüz) | var: Express gateway `gateway/src/` (35 operasyon, [`gateway.yaml`](../contracts/openapi/gateway.yaml)), Vue 3 ön yüz `frontend/` | Sözleşme ve Swagger UI `/api/v1/docs`; auth akışı [`auth-flow.txt`](evidence/gateway/05-auth/auth-flow.txt); stats uçları [`08-stats-api/`](evidence/mongo/08-stats-api/01-api-vs-mongosh.txt); ön yüzün gerçek gateway'e bağlı olduğu ekran [`10-stats-mapping/screens/`](evidence/mongo/10-stats-mapping/screens/00-admin-stats.png). Canlı kip (#217): "Canlı kip" rozeti, Gerçek Gateway, Gerçek ML Modeli ve Canlı Safe Browsing göstergeleri [`S4-canli-kip.png`](evidence/frontend/real-gateway/S4-canli-kip.png); tarayıcı ağ kaydında Gateway istekleri HTTP 200, service worker yok [`S4-Gercek-Gateway-Ag-Kaydi.md`](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md); SOA raporu §5.4 ve §10 bu kanıtlara bağlı (#232) | – | – | 2026-12-11 – 21 | **tamam** |
| S5 | En az bir hazır API | Kişi 2 | var: Google Safe Browsing, `services/link-check/src/checkUrls.js` | [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt): `SAFE_BROWSING_MODE=live`, Google test adresi için `verdict: malicious`, `source: safe_browsing`; aynı mesaj tekrarında `source: blacklist`. Aynı isteğin link-check logu [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt) içinde. Hazır API gerçek kipte; o koşuda model `stub` idi, bu satırı etkilemez | – | – | 2026-12-15 | **tamam** |
| S6 | Mimariye uygun API | Kişi 2 | var: `gateway/src/modules/messages/` (`POST /api/v1/messages/analyze` akışı) | [`soa-layers.md`](soa-layers.md) §5 katman eşlemesi (2 İş prosesi → 3 İş hizmeti → 4 Altyapı hizmeti → 6 hazır API), [`analysis-flow.md`](analysis-flow.md); gerçek kipte (`MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`) `steps[]` çıktısı: `classify`, `link_check`, `reported_number`, `persist`, `notify`, HTTP 200, `modelVersion: v1.0` [`10-live-analysis-steps.txt`](evidence/gateway/10-live-analysis-steps.txt) (#215); aynı adımların arayüzdeki görüntüsü [`S6-analiz-teknik-ayrinti.png`](evidence/frontend/real-gateway/S6-analiz-teknik-ayrinti.png) (#217); gerçek kipte servis hataları [`error-mapping-real.md`](evidence/gateway/10-error-mapping/error-mapping-real.md) (#217); izlenebilirlik tablosu bu kanıtlara bağlı ([`soa-layers.md`](soa-layers.md) §7, #232) | – | – | 2026-12-20 – 21 | **tamam** |

### Kişi 3'ün destek satırları: aile ve bildirim

Ayrı bir ders isteri değildir; S4 ve S6'nın dayandığı `family`, `notifications` ve notification servisinin kanıtıdır (K3-12, #36). SOAP satırları yukarıda S2'dedir.

| Konu | Kanıt `main`'de | Kip | Tarih |
|---|---|---|---|
| Aile daveti, kabul ve guardian uyarısı | [`01-e2e-main-112c74c.txt`](evidence/e2e/01-e2e-main-112c74c.txt) senaryo 2, 3 ve 5: davet → Mailpit'ten token → kabul; yüksek riskte guardian'a e-posta ve `in_app` kaydı; `GET /family-alerts` metin paylaşımı; e-posta kanalı kapalı guardian yalnız `in_app` alır | `stub`, `mock`; aynı takım `real` / `live` ile 13/13 ([#64](https://github.com/aarda20056-dot/fraudshield/issues/64), 2026-12-20) | 2026-12-20 |
| Analizden bildirime gerçek kipte iz | [`08-notification-trace-compose.txt`](evidence/gateway/08-notification-trace-compose.txt): `familyNotified=True`, `notify` adımı, `recipientCount=1` | `real`, `live` | 2026-12-20 |
| E-postanın Mailpit SMTP'sine teslimi | [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt) (`HIGH_RISK_DETECTED`) ve [`17-gateway-complaint-flow.txt`](evidence/soap/17-gateway-complaint-flow.txt) (ihbar durumu): notification logunda `smtpMessageId` ve aynı `requestId` | `stub` model; e-posta yolu modelden bağımsız | 2026-12-15 – 16 |
| Modül ve servis testleri | [`family.test.js`](../gateway/test/modules/family.test.js), [`notifications.test.js`](../gateway/test/modules/notifications.test.js), [`notification.test.js`](../services/notification/test/notification.test.js); CI'da `node (gateway)` ve `node (services/notification)` işleri | – | her PR'da |

## (b) NoSQL isterleri

Girdi: Kişi 4'ün NoSQL raporu ([`nosql/report.md`](nosql/report.md), "İsterlerin karşılanması" tablosu). Bölüm numaraları o rapora aittir.

| # | İster | Sorumlu | Kanıt | Tarih | Durum |
|---|---|---|---|---|---|
| N1 | Yarı yapısal / yapısal olmayan veri | Kişi 4 | Rapor §2; [`samples-and-patterns.txt`](evidence/mongo/02-data-model/samples-and-patterns.txt); envanter [`data-model.md`](nosql/data-model.md) §1 | 2026-12-10 | **tamam** |
| N2 | En az 20 koleksiyon | Kişi 4 | Rapor §3; [`02-count-collections.txt`](evidence/mongo/03-collections/02-count-collections.txt): 23 standart + 1 zaman serisi = 24, `system.*` sayılmadı. Her birinin yazanı ve okuyanı aşağıda (c) bölümünde | 2026-12-14 | **tamam** |
| N3 | En az 2 iç içe koleksiyon | Kişi 4 | Rapor §4: 7 gömülü yapı (`family_groups.members[]`/`invites[]`, `complaints.statusHistory[]`, `messages.analysis`/`links[]` ve diğerleri); [`samples-and-patterns.txt`](evidence/mongo/02-data-model/samples-and-patterns.txt), örnek belgeler [`04-db-models/`](evidence/mongo/04-db-models/) | 2026-12-10 | **tamam** |
| N4 | En az 5 veri modeli | Kişi 4 | Rapor §5: 9 belge modelleme biçimi, her biri bir sorguyla; [`04-modeling-patterns.txt`](evidence/mongo/03-collections/04-modeling-patterns.txt) | 2026-12-11 | **tamam** |
| N5 | CRUD | Kişi 4 | Rapor §6: 39 mongosh örneği [`03-crud.txt`](evidence/mongo/05-crud/03-crud.txt) ve aynı işlemlerin REST API izi [`01-api-crud-trace.txt`](evidence/mongo/09-api-crud/01-api-crud-trace.txt); servis kullanıcısıyla yazma [`04-notification-rw.txt`](evidence/mongo/05-crud/04-notification-rw.txt) | 2026-12-13 – 14 | **tamam** |
| N6 | Kümeleme ve fonksiyonlar | Kişi 4 | Rapor §8: uygulamadaki 4 aggregation pipeline + 5 ek; [`06-aggregation/`](evidence/mongo/06-aggregation/01-stats.txt), çapraz denetim `02-cross-check.txt` | 2026-12-13 | **tamam** |
| N7 | Kullanıcı tanımlı fonksiyon | Kişi 4 | Rapor §9: 2 `$function`, 1 `$accumulator`, 2 kabuk fonksiyonu; [`01-udf-demo.txt`](evidence/mongo/07-udf/01-udf-demo.txt), [`02-function-vs-switch.txt`](evidence/mongo/07-udf/02-function-vs-switch.txt) | 2026-12-13 | **tamam** |
| N8 | Sorgu performansı | Kişi 4 | Rapor §10: 11 indeks, 12 sorguda `explain()` önce/sonra; [`03-measure.txt`](evidence/mongo/10-performance/03-measure.txt), ham çıktı `explain-raw.json` | 2026-12-15 | **tamam** |
| N9 | Yetkilendirme | Kişi 4 | Rapor §11: 7 DB kullanıcısı, 6 özel rol, 22 senaryo; [`01-authz-test.txt`](evidence/mongo/11-authz/01-authz-test.txt); servis kullanıcıları [`k3-10-service-users/`](evidence/mongo/k3-10-service-users/README.md). API üzerinden dar yetkili servis kullanıcılarıyla CRUD izi (K4-11, #184): [`02-api-crud-trace.txt`](evidence/mongo/11-authz/02-api-crud-trace.txt), `03`, `04`. İlk iki kanıt #184 sonrasında yenilendi, sonuçlar aynı | 2026-12-18 – 27 | **tamam** |
| N10 | Ön yüz | Kişi 4, Kişi 5 | Rapor §12: 4 grafik ↔ 4 uç ↔ 4 pipeline, değerler birebir; [`10-stats-mapping/`](evidence/mongo/10-stats-mapping/README.md) (API, mongosh, arayüz JSON'u ve ekran görüntüleri); ön yüz girdisi [`report/soa-k5.md`](report/soa-k5.md) §4 | 2026-12-15 | **tamam** |

## (c) 24 koleksiyon: yazan ve okuyan

Amaç, sayıyı doldurmak için açılmış koleksiyon olmadığını göstermek. "Yazan" ve "okuyan" sütunları kaynak koddan doğrulandı (2026-12-18, `main` 612128d); [`data-model.md`](nosql/data-model.md) §2 ve §4 ile karşılaştırıldı. Çalışma anında bütün erişim resmî `mongodb` sürücüsüyle (`db.collection('<ad>')`) yapılır; `packages/db-models` paketindeki Mongoose modelleri çalışma anında kullanılmaz, paketten yalnız istatistik yazıcısı ve pipeline üreticileri kullanılır. Satır numaraları o commit'e göredir; 8, 12, 18 ve 19. satırlar 2026-12-20'de `main` a96ef9c üzerinde yeniden doğrulandı (K1-08, K1-09, K1-10 birleştikten sonra). ml-service tarafı Python resmî sürücüsüyle (`pymongo`) erişir.

**Sayım ve örnek belge:** [`db/evidence/ort-08-collections.mongosh.js`](../db/evidence/ort-08-collections.mongosh.js) her koleksiyon için `countDocuments` ve bir örnek belge yazar. Örnek belgeye yalnız koleksiyon başına bir izin listesindeki yaprak yollar girer (kimlik, enum, sayı, tarih); üst nesneler (`preferences`, `meta`, `totals`, `settings.value` ...) bütün olarak alınmaz, içlerine sonradan eklenen alan da gizli kalır. Yaprakta nesne çıkarsa yerine `[gizli]` yazılır; `settings.value` yalnız bilinen sayısal ayarlarda (`risk.mediumThreshold`, `risk.highThreshold`) gösterilir. E-posta, ad, telefon, gönderen, mesaj metni, bağlantı adresi, IP, davet bilgisi, bildirim içeriği ve benzeri alanlar listede olmadığı için çıkmaz. [`ort-08-collections.selftest.sh`](../db/evidence/ort-08-collections.selftest.sh) bu alanlara ve izinli üst nesnelerin içine saklanmış alanlara sahte değerler yazıp çıktıda arar, yaprak alanların hâlâ basıldığını ve sayısal ayarın göründüğünü de denetler; 2026-12-18: sızan satır 0, 24 örneğin 24'ü basıldı, `[gizli]` 4 yerde (listeye bilerek `email` ya da `preferences.secret` eklenince test kaldı). Kart, bu çıktının tam seed üzerinde gerçek akış koştuktan sonra alınmasını istiyor; bu yüzden ORT-05 günü alınıp `docs/evidence/mongo/ort-08-collections.txt` olarak eklenecek. 2026-12-18'de yerel bir veritabanında denendi: 24 koleksiyonun 24'ü var, betik çalışıyor (o veritabanı tam seed'li olmadığı için çıktı kanıt olarak konmadı).

Son koşu (2026-12-26, `main` 863049b, temiz klon, gerçek model `v1.0`): [`12-collections/01-counts-and-samples.txt`](evidence/mongo/12-collections/01-counts-and-samples.txt). 24 koleksiyonun hepsi var, 23'ü dolu. `training_samples` bu makinede boş, çünkü veri seti depoda yok; 5.019 belgelik aktarımı ve örnek belgesi [`k1-09-export/01-export-crud.txt`](evidence/mongo/k1-09-export/01-export-crud.txt) dosyasında. Koşuda Safe Browsing `mock` kipteydi; bu kipte servis `link_checks` ve `blacklisted_domains`'e yazmaz, bu ikisinin belgeleri seed'den. `training_samples` dahil 24 koleksiyonun hepsi dolu olan sayım, tam seed ve aktarımdan sonra: [`k1-09-export/05-full-db-counts.txt`](evidence/mongo/k1-09-export/05-full-db-counts.txt) (#269); servisler açılmadan alındı.

| # | Koleksiyon | Yazan (çalışma anı) | Okuyan (çalışma anı) | Durum |
|---|---|---|---|---|
| 1 | `users` | gateway auth: `gateway/src/data/mongoStore.js:97` (POST /auth/register); `:112`–`:131` giriş, ad, tercihler | `mongoStore.js:105` (POST /auth/login); notification `services/notification/src/repository.js:46` | tamam |
| 2 | `roles` | seed (`db/seed/seed.js:66`); referans veri | `gateway/src/lib/rolesRepository.js:23` → yetki ara katmanı | tamam (referans veri) |
| 3 | `devices` | `mongoStore.js:170` (girişte upsert) | `mongoStore.js:181` → GET /users/me/devices | tamam |
| 4 | `sessions` | `mongoStore.js:142` (girişte), `:154`, `:158` | `mongoStore.js:154` → POST /auth/refresh, `:161` | tamam |
| 5 | `family_groups` | `mongoStore.js:209` (POST /family-groups), `:247`–`:281` davet, kabul, üye çıkarma | `mongoStore.js:234` → GET /family-groups/mine, /family-alerts; notification `repository.js:57` (alıcı seçimi) | tamam |
| 6 | `messages` | `gateway/src/modules/messages/analysis.js:91` (POST /messages/analyze) | `modules/messages/history.js:36` → GET /messages; `mongoStore.js:433` → /family-alerts; malicious-domains pipeline | tamam |
| 7 | `analysis_results` | `analysis.js:95`, `:119` | `history.js:53` → GET /messages/:id; `modules/complaints/writer.js:37` | tamam |
| 8 | `user_feedback` | `history.js:75`, `:83` (POST /messages/:id/feedback); `modules/admin/service.js:211` (PATCH /admin/feedback/:id) | `admin/service.js:184` → GET /admin/feedback | tamam (`usedInModelVersion` alanını `services/ml-service/training/retrain.py:216` yazar, K1-10 #204) |
| 9 | `link_checks` | link-check `services/link-check/src/checkUrls.js:110` (önbellek upsert) | `checkUrls.js:75` → POST /internal/link-check | tamam |
| 10 | `blacklisted_domains` | `checkUrls.js:111` (Safe Browsing `malicious` dediğinde); seed `seed.js:128` | `checkUrls.js:69`; stats `$lookup` → GET /stats/malicious-domains | tamam |
| 11 | `scam_categories` | seed (`seed.js:86`); referans veri | `packages/db-models/pipelines/stats.js:94` `$lookup` → GET /stats/weekly-by-category | tamam (referans veri) |
| 12 | `scam_patterns` | seed (`seed.js:101`, Kişi 1'in kalıp dosyasından); referans veri | `gateway/src/lib/classifierCatalog.js:16` (analiz akışı); ml-service `services/ml-service/app/pattern_store.py:26` (açılışta etkin kalıplar, K1-08 #213) | tamam (referans veri) |
| 13 | `complaints` | `mongoStore.js:325`, `:339` (POST /complaints); durum eşitleme işi `gateway/src/jobs/complaintStatusSync.js` → `mongoStore.js:366`, `:375` | `mongoStore.js:311` → GET /complaints, `:318` → GET /complaints/:id; top-reported-numbers pipeline | tamam |
| 14 | `institution_complaints` | complaint-soap `services/complaint-soap/src/repository.js:27` (`CreateComplaint`), `:45`–`:61` durum zamanlayıcısı ve elle ilerletme | `repository.js:31` → `GetComplaintStatus` (gateway bu koleksiyona SOAP üzerinden ulaşır) | tamam |
| 15 | `reported_numbers` | `modules/complaints/writer.js:74` (POST /complaints, upsert) | `analysis.js:82` (öneriler); stats `$lookup` → GET /stats/top-reported-numbers | tamam |
| 16 | `notifications` | yalnız notification: `services/notification/src/repository.js:95`, `:119`–`:148` (yazma, yeniden deneme, okundu) | gateway `mongoStore.js:399` → GET /notifications; notification `repository.js:111` | tamam |
| 17 | `notification_templates` | seed (`seed.js:108`) ve elle yükleme betiği `services/notification/scripts/load-templates.js:31`; referans veri | notification `repository.js:83` (şablon seçimi) | tamam (referans veri) |
| 18 | `training_samples` | Eğitim betikleri (çevrimdışı, `ml_service` kullanıcısı): `services/ml-service/training/export_to_mongo.py:114` veri seti aktarımı (K1-09, #201); `training/retrain.py:212` onaylı geri bildirim örnekleri (K1-10, #204). Seed bilerek dokunmuyor | `retrain.py:132`, `:146` (eğitim/doğrulama bölmeleri, sızıntı denetimi). Kanıt: [`k1-09-export/`](evidence/mongo/k1-09-export/01-export-crud.txt), [`k1-10-retrain/`](evidence/mongo/k1-10-retrain/01-retrain.txt) | tamam (yazanı eğitim betiği) |
| 19 | `model_versions` | `export_to_mongo.py:172`, `:181`–`:183` (sürüm kaydı ve etkinleştirme, K1-09 #201); `retrain.py:203` (yeni sürüm, K1-10 #204). Seed bilerek dokunmuyor | `classifierCatalog.js:46` (etkin model sürümü), summary pipeline `$lookup` → GET /stats/summary; `retrain.py:137` | tamam |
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
  1. Volume'u eski bir veritabanında doğrulayıcılar güncel değildi; `messages.sender = null` reddedildi ve analiz 500 döndü. Çözüm, veri silmeden: `db/init/01-collections.js`'i yeniden uygulamak. Komut [`demo/k3-demo.md`](demo/k3-demo.md) §3'e K10 olarak eklendi. (`bash db/evidence/03-collections.sh` da 1. adımda aynı işi yapar ama o gün 2. adımda duruyordu; K4-12 #205 ile düzeldi.)
  2. `.env`'de `STATUS_STEP_SECONDS=5` iken senaryo 4 durumu `in_review` yerine `resolved` görür (kurum iki adım atar, eşitleme 60 sn'de bir). Varsayılan 60 ile geçti. Kontrol listesindeki "STATUS_STEP_SECONDS varsayılan 60'ta kalır" maddesi bu yüzden önemli.

## Açık işler ve sahipleri

Kartın teslim ölçütü için kapanması gerekenler. Her satır, sahibinin kendi kartına bağlı.

| İş | Sahip | Kart | Durum (2026-12-27) |
|---|---|---|---|
| `mongo/01-setup/04-compass-connected.png` 2026-12-09'dan kalma: servis kullanıcıları `readWrite` görünüyor. Bugün hepsi özel rolde (`fs_gateway`, `fs_link_check`, …); görüntü yenilenmeli ya da pakete girmemeli. Rapor bu görüntüye bağlanmıyor | Kişi 4 | K4-12 #48 | eksik |
| Her kanıtı sahibi olmayan biri doğrular; `v1.0` öncesi son gizli bilgi taraması; paket, `v1.0` etiketi, `docs/delivery/` | Herkes, yürüten Kişi 3 | ORT-08 #68 | eksik (ORT-05, ORT-06 #66) |

**2026-12-18'den beri kapananlar** (birleşen PR'larla, tablodan çıkarıldı):

- Gerçek model servise bağlandı, kalıplar `scam_patterns`'tan okunuyor; ML tarafı gRPC kanıtı `docs/evidence/grpc/` altında (K1-08, #213).
- `training_samples` ve `model_versions`'a yazan aktarım betiği (K1-09, #201); `user_feedback.usedInModelVersion` alanını yazan yeniden eğitim (K1-10, #204).
- `count-collections.mongosh.js` görünümleri atlıyor, N2 kanıtı yenilendi (K4-12, #205).
- K4-11'in API CRUD izi birleşti (#184); yeni dosyalar `11-authz/02`–`04`.
- Gateway tarafı gRPC kanıtı: gerçek modelle `/health` ve gateway ↔ ml-service log eşleşmesi; gerçek modelle `steps[]` dosyası (S3, S6; K2-10, #215).
- SOA raporunda gerçek kip ve canlı hata kanıtları, canlı kip ekranı ve tarayıcı ağ kaydı (S4, S6; K2-12, #217).
- İzlenebilirlik tablosu, slayt karşılaştırması ve SOA raporunun kanıt bağlantıları (S1, S4, S6; K2-12, #232).
- NoSQL raporu, `nosql:evidence` komutu ve temiz kurulum koşusu [`01-clean-run.txt`](evidence/mongo/k4-12-nosql-evidence/01-clean-run.txt), maskeli örnek belgeler [`samples/export/`](nosql/samples/export/): 24 dosyanın 23'ü dolu, `training_samples` boş, çünkü seed ona dokunmaz ve veri seti yalnız Kişi 1'de (K4-12, #237). ORT-05'teki sayım çıktısının yerine geçmez.
- N9'un iki yetki kanıtı #184 sonrasında yenilendi; demo veritabanı gerçek modelle sıfırdan kuruldu, yedekten geri yükleme denendi: [`k4-12-demo-db/`](evidence/mongo/k4-12-demo-db/01-clean-demo-db.txt) (K4-12 #48).

- ML sözleşme ve altın küme testleri, güncel gRPC kanıtı (S3; K1-11, #223).
- Gerçek kiplerle son koşu (K3-12, #253); 24 koleksiyonun sayımı ve örnek belgeleri (ORT-08, #248).
- Compass görüntüsü yalnız Compass penceresine kırpıldı (K4-12, #249).
- `training_samples` tam kurulumda sayıldı, maskeli örneği alındı (#269).
- NoSQL raporunun özetindeki iki sayı gövdeyle eşitlendi: ister 3'te 7 gömülü yapı, ister 6'da 5 ek pipeline (K4-12, #272).
- Son yapıda gRPC kanıtı: temiz kurulum (#270) ve demo makinesi.
- Demo akışı A1-A8 tarayıcıda `real` / `live` kipte bir kez geçti: [`06-tarayici-akisi-real-live.txt`](evidence/e2e/06-tarayici-akisi-real-live.txt). Tek kişiyle yapıldı; ekipçe prova #64'te açık.

**Rapor ve kanıt karşılaştırması (2026-12-27, `main` d75468d).** İki rapordaki sayılar, bağlandıkları kanıt dosyalarıyla karşılaştırıldı. Bu, kartın istediği "sahibi olmayan bir kişi açıp doğrular" adımının ön denetimidir, yerine geçmez.

| Bölüm | Karşılaştırılan | Sonuç |
|---|---|---|
| S3 | 15 `message_id`, gateway ve ml-service logunda aynı kimlik; test metrikleri, altın küme 23/26, p95 3,8 ms | aynı |
| S4, S6 | 35 operasyon, 26 izin, canlı kip görüntüsü, beş `steps[]` adımı, 502/503/504 eşlemesi | aynı |
| S5 | ilk analiz `safe_browsing` 481 ms, tekrar `blacklist` 7 ms | aynı |
| Protokol karşılaştırması (SOA raporu §8) | ileti boyutları ve üç ucun gecikmesi | aynı |
| N1–N5 | 6 + 5 veri türü, 23 + 1 koleksiyon, 9 modelleme biçimi, 39 CRUD örneği | aynı; N3'ün rapor özeti #272 ile düzeldi |
| N6, N7 | sağlama, kategori ağacı, 180 günlük yeniden hesaplama, 5.018 örnek; `riskLevel`, `maskPhone`, `topTerms`, 109 ms ve 34 ms | aynı; N6'nın rapor özeti #272 ile düzeldi |
| N8 | S1–S12 önce/sonra değerleri, kısmi indeks boyutu, ön hesaplama | aynı |
| N9 | 7 kullanıcı, 22 senaryo (13 ret, 9 izin); çalışan veritabanında altı özel rol | aynı |
| N10 | 4 uç ile mongosh çıktısı 4/4, ekran görüntüsü | aynı; görüntü sahte kipte, rapor bunu yazıyor |

Gizli bilgi taraması 2026-12-18'de depo public yapılmadan önce, 2026-12-26'da (`main` b04010c) ve 2026-12-27'de (`main` d75468d) yapıldı. Son tarama gitleaks 8.30.1, ek desenler ve yerel `.env` değerlerinin birebir aranmasıyla yürütüldü:

| Taranan | Sonuç |
|---|---|
| `main` çalışma ağacı | gitleaks 18 eşleşme; hepsi sözleşme örneği, test sabiti, seed'in ürettiği örnek belge ya da silinmiş yerel test yığınının belirteci |
| Bütün dalların git geçmişi (810 commit, 2.120 metin dosyası sürümü) | gitleaks 27 eşleşme; aynı türden örnek değerler |
| 92 issue ve 166 PR'ın metinleri, yorumları ve incelemeleri | aşağıdaki desenler ve `.env` değerleri için 0 eşleşme |
| Google (Safe Browsing), GitHub, AWS, Slack ve LLM anahtarı, özel anahtar desenleri | 0 |
| Taramanın yapıldığı makinedeki `.env` parolaları ve anahtarları | geçmişte ve GitHub metinlerinde yok; `.env` hiç commit'lenmemiş |
| Geçerli T.C. kimlik no, IBAN | 0; IBAN biçimindeki test örnekleri sağlama basamağını tutmuyor |
| Önceki taramadan sonra eklenen 12 ve değişen 1 görüntü (gözle) | parola ya da anahtar yok |

Aynı gün akşam (`main` 31d1f52) yenilendi: 830 commit, 92 issue ve 175 PR. gitleaks yine 18 (çalışma ağacı) ve 27 (geçmiş) eşleşme verdi, aynı türden örnek değerler; anahtar desenleri ve yerel `.env` değerleri için 0 eşleşme. d75468d'den sonra eklenen 26 görüntüye gözle bakıldı, parola ya da anahtar yok.

Kapsam dışı: diğer üyelerin `.env` değerleri (herkes kendi makinesinde arar), issue düzenleme geçmişi, Actions günlükleri. `v1.0` etiketinden hemen önce, o güne dek eklenenler için yeniden yapılacak.
