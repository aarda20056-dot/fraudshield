# Dolandırıcılık Kalkanı: SOA raporu

**Ders:** YZM 3219, Servis Odaklı Mimari. **Durum:** taslak (K2-12). Gerçek model ve canlı Gateway kanıtları eklendi. Kalan teslim işleri [§11](#11-eksikler) bölümünde.

| Bölüm | Yazan | Durum |
|---|---|---|
| 1. Giriş | Kişi 2 | Yazıldı |
| 2. 6 katmanlı SOA tasarımı | Kişi 2 | Yazıldı; slayt karşılaştırması bekliyor |
| 3. gRPC ile iletişim | Kişi 2 (istemci), Kişi 1 (servis ve model) | K1-08 ölçümleri, grpcurl ve Gateway/ML logları eklendi |
| 4. SOAP ile iletişim | Kişi 3 | Yazıldı |
| 5. Node.js/Vue.js ile yazılmış API | Kişi 2 (gateway), Kişi 3 (bildirim, aile), Kişi 5 (ön yüz) | Yazıldı. Canlı kip ekran görüntüsü ve ağ kaydı için bkz. §5.4 |
| 6. Hazır API | Kişi 2 | Yazıldı |
| 7. Mimariye uygun API | Kişi 2 | Yazıldı |
| 8. Protokol karşılaştırması | Kişi 3 | Protokol ölçümü ve ayrı gerçek model ölçümü eklendi |
| 9. Hata davranışı ve izlenebilirlik | Kişi 2 | Yazıldı |
| 10. Kanıtlar | Herkes | Gerçek model ve canlı Gateway kanıtları eklendi |

İç teslim tarihleri, ORT-05'te kod dondurma günü belirlenince buraya yazılır.

## 1. Giriş

Dolandırıcılık Kalkanı, SMS, WhatsApp ve e-posta mesajlarında dolandırıcılık belirtisi arayan bir uygulamadır. Kullanıcı şüpheli mesajı yapıştırır. Sistem mesajı sınıflandırır, içindeki bağlantıları denetler ve bir risk puanı verir. Risk yüksekse kullanıcının seçtiği aile üyesine haber gider. Kullanıcı isterse mesajı tek adımda ihbar eder.

Sistem sekiz konteynerden oluşur: `frontend`, `gateway`, `ml-service`, `link-check`, `notification`, `complaint-soap`, `mongo` ve `mailpit`. Ön yüz yalnız gateway ile konuşur. Gateway arkadaki servislere ihtiyaca göre üç farklı protokolle bağlanır: gRPC, SOAP ve REST.

> **Benzetim notu.** İhbarın gittiği kurum servisi (`complaint-soap`) gerçek bir kuruma bağlı değildir, ekip tarafından yazılmış bir benzetimdir. Sözleşmesi (WSDL), SOAP zarfları ve HTTP taşıması gerçektir.

Altı ders isteri bu raporda şu bölümlerde karşılanır:

| İster | Bölüm |
|---|---|
| 6 katmanlı SOA tasarımı | [§2](#2-6-katmanlı-soa-tasarımı) |
| gRPC ile iletişim | [§3](#3-grpc-ile-iletişim) |
| SOAP ile iletişim | [§4](#4-soap-ile-iletişim) |
| Node.js/Vue.js ile yazılmış API | [§5](#5-nodejsvuejs-ile-yazılmış-api) |
| En az bir hazır API | [§6](#6-hazır-api-google-safe-browsing) |
| Mimariye uygun API | [§7](#7-mimariye-uygun-api) |

## 2. 6 katmanlı SOA tasarımı

| Katman | Projedeki karşılığı | Protokol ve port |
|---|---|---|
| **1. İşletme alanı** | Dört aktör (kullanıcı, aile üyesi, admin, kurum) ve Vue panelleri | REST / JSON; ön yüz 5173, gateway 8080 |
| **2. İş prosesi** | Gateway'deki üç süreç: mesaj analizi, ihbar, aile uyarısı | REST / JSON, 8080 |
| **3. İş hizmeti** | ClassifierService, ComplaintService; family, notifications, stats, education ve admin REST hizmetleri | gRPC 50051; SOAP 8001; REST 8080 |
| **4. Altyapı hizmetleri** | Kimlik doğrulama (JWT) ve izinler, link-check, bildirim gönderimi, denetim kaydı | REST 8080; dahili REST 3001 ve 3002; SMTP 1025 |
| **5. Bileşen gerçekleme** | Hizmetleri uygulayan kod: Python ml-service, Node.js modülleri ve istemcileri, `packages/db-models` | Süreç içi çağrılar; MongoDB sürücüsü |
| **6. Operasyonel bileşenler** | MongoDB, model dosyası, konteynerler, Mailpit, Google Safe Browsing, kurum sistemi benzetimi | MongoDB 27017; HTTPS 443; Mailpit 8025 |

![6 katman ve aralarındaki çağrılar](diagrams/soa-layers.png)

Bir bileşen birden çok katmana düşebilir. Gateway bunun en belirgin örneğidir: `messages` ve `complaints` modülleri iş prosesi, `family` ve `stats` gibi modüller iş hizmeti, `auth` ise altyapı hizmetidir.

3001 ve 3002 yalnız iç ağda açıktır. Konteynerlerin ve açık portların görünümü:

![Dağıtım görünümü](diagrams/deployment.png)

Aktörlerin kullandığı paneller, bileşen ↔ katman tablosunun tamamı ve slayt karşılaştırması [`soa-layers.md`](soa-layers.md) dosyasındadır.

### Öne çıkan tasarım kararları

- **Seviye tek yerde hesaplanır.** ml-service yalnız 0-100 arası bir puan verir. Düşük, orta ya da yüksek kararını gateway verir, çünkü eşikler admin panelinden değişebilen bir iş kuralıdır. Eşik değişince modeli yeniden eğitmek gerekmez.
- **link-check ayrı bir servistir.** Kendi verisi ve dış bağımlılığı vardır; Google anahtarı yalnız orada durur. Servis çökerse analiz yine tamamlanır.
- **Bildirimleri tek servis yazar.** Alıcı, şablon, tekrar koruması ve yeniden deneme kuralları notification servisindedir. Gateway `notifications` koleksiyonunu yalnız okur; bunu veritabanı rolü de zorunlu kılar ([`nosql/authz.md`](nosql/authz.md)).

## 3. gRPC ile iletişim

Gateway, mesajı Python ile yazılmış ml-service'e gRPC ile sınıflandırtır.

- **Sözleşme:** [`classifier.proto`](../contracts/proto/classifier.proto), `fraudshield.v1.ClassifierService/ClassifyMessage`.
- **İstek:** `message_id`, `text`, `sender`, `channel`.
- **Yanıt:** etiket (`normal`, `advertisement`, `fraud`), risk puanı, olasılıklar, tetikleyiciler ve model sürümü.
- **Sağlık denetimi:** standart `grpc.health.v1.Health/Check`.

**Neden gRPC?** Servis Python'da, gateway Node.js'tedir. Tek `.proto` dosyası iki dilde de aynı alanları ve etiketleri kullandırır. Bu çağrı her analizde yapılır; HTTP/2 üzerinde ikili kodlama böyle sık bir iç çağrıya uygundur.

**Gateway istemcisi** ([`classifierClient.js`](../gateway/src/clients/classifierClient.js)) her çağrıya 2 saniye süre tanır ve iki arızayı birbirinden ayırır. Bağlantı hiç kurulamadıysa servis kapalıdır (503 `ML_UNAVAILABLE`). Bağlantı var ama yanıt gelmiyorsa servis yavaştır (504 `ML_TIMEOUT`). İki durumda da veritabanına kayıt yazılmaz.

Model `v1.0`, `dataset_v1` ile eğitildi. Ayrı test bölmesinde macro-F1 0,9048 ve dolandırıcılık sınıfının duyarlılığı 0,7083 oldu (24 örneğin 17'si). Bu sonuç 0,85 hedefinin altında kaldı. Kaçan yedi dolandırıcılık örneğinin altısı reklam, biri normal olarak sınıflandırıldı. [Hata analizi](../services/ml-service/reports/error-analysis.md), reklam diline benzeyen dolandırıcılık örneklerini öne çıkarıyor. Kalıp eşleşmeleri ve zararlı bağlantı tespiti uygun vakalarda nihai risk puanını yükseltebilir. Veri ve etiketleme için [etiketleme özeti](../services/ml-service/reports/labeling-summary.md), sınıf bazında ölçümler için [model metrikleri](../services/ml-service/reports/metrics-v1.json) ve risk puanı için [risk eşikleri](../services/ml-service/reports/risk-thresholds.md) kullanıldı.

15 sentetik mesajın gerçek model [grpcurl çıktısı](evidence/grpc/03-classify-15-demo.txt) ve [ML logları](evidence/grpc/04-server-log.txt) depoda. Gateway üzerinden gönderilen ayrı bir analizin `message_id`, `requestId`, model sürümü ve süre alanları [eşleşen Gateway/ML kaydında](https://github.com/aarda20056-dot/fraudshield/blob/7f0472a6f2a226e68c63ec18c374b20152fb80b1/docs/evidence/grpc/05-gateway-real-model.txt) yer alıyor.

Alanların tam listesi: [`grpc-contract.md`](grpc-contract.md).

## 4. SOAP ile iletişim

İhbar, `complaint-soap` servisine SOAP 1.1 ile iletilir. Önce WSDL yazıldı; servis ve gateway istemcisi aynı [`complaint.wsdl`](../contracts/wsdl/complaint.wsdl) dosyasından çalışır.

| Operasyon | Ne yapar | Dönen alanlar |
|---|---|---|
| `CreateComplaint` | İhbarı kaydeder | `complaintNo`, `status`, `receivedAt` |
| `GetComplaintStatus` | İhbarın son durumunu verir | `status`, `updatedAt` |

**Neden SOAP?** Benzetim, WSDL ile tanımlı bir kurum servisini örnek alır. WSDL operasyonları ve hata sözleşmesini makinenin okuyabileceği biçimde verir. SoapUI da doğrudan bu sözleşmeyle çalışır.

**Hatalar.** Servis her hatada HTTP 500 ile `ComplaintFault {code, message}` döner. Kodlar `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` ve `INTERNAL_ERROR`'dur.

**Aynı ihbar iki kez açılmaz.** Her ihbar, mesajın kimliğini `clientReferenceNo` olarak taşır ve kurum tarafında bu alan benzersizdir. Aynı numarayla gelen ikinci istek yeni kayıt açmaz, ilk kaydın numarasını döndürür. Gateway başarısız bir ihbarı bu sayede güvenle yeniden gönderir.

**Durum takibi.** SOAP'ta kurum gateway'e kendiliğinden haber veremez. Gateway 60 saniyede bir açık ihbarların durumunu sorar, değişikliği `statusHistory[]` alanına ekler ve kullanıcıya bildirim gönderir. Kuruma ulaşılamazsa tur durur, sonraki turda yeniden denenir.

Servisin iç tasarımı, zamanlayıcı ve eşitleme işinin ayrıntıları: [`report/soa-k3.md`](report/soa-k3.md) §1 ve §4. Kanıtlar: [`evidence/soap/`](evidence/soap/README.md).

**Compose kanıtı.** Gateway üzerinden oluşturulan ihbar HTTP 201 döndü. Gateway ve SOAP servisinin loglarında oluşturma isteğinin kimliği eşleşti. Ayrı bir eşitleme turunda ihbar `received` durumundan `in_review` durumuna geçti. Bu turun istek kimliği gateway, SOAP ve bildirim servislerinin loglarında eşleşti. Yığın `MODEL_BACKEND=stub` ve `SAFE_BROWSING_MODE=mock` kiplerinde çalıştı. [Ham akış kaydı](https://github.com/aarda20056-dot/fraudshield/blob/6ea59b669c4a40b38ef63ed15a0960a5eee18a86/docs/evidence/soap/17-gateway-complaint-flow.txt) · [Teknik ayrıntı paneli](https://github.com/aarda20056-dot/fraudshield/blob/6ea59b669c4a40b38ef63ed15a0960a5eee18a86/docs/evidence/soap/18-technical-detail-panel.png)

## 5. Node.js/Vue.js ile yazılmış API

### 5.1 Gateway

Gateway, Node.js 24 ve Express 5 ile yazılmış REST API'sidir. Sözleşmesi [`gateway.yaml`](../contracts/openapi/gateway.yaml) dosyasında 35 uç tanımlar ve çalışan sistemde `/api/v1/docs` adresinde Swagger UI ile açılır.

Kod sekiz modüle ayrılır: `auth`, `messages`, `complaints`, `family`, `notifications`, `stats`, `education`, `admin`. Her modül kendi yönlendiricisini, doğrulama şemalarını ve işleyicilerini taşır. Korumalı bir istek bütün modüllerde aynı sırayı izler:

1. İsteğe bir `X-Request-Id` verilir; bu kimlik loglara ve dahili HTTP çağrılarına taşınır.
2. JWT doğrulanır. Geçersizse 401 döner.
3. Rolün bu işleme izni var mı bakılır. Yoksa 403 döner.
4. Gövde ve parametreler şemayla doğrulanır. Hatalıysa 400 döner.
5. İşleyici çalışır. Bütün hatalar tek biçimde döner: `{code, message, details, requestId}`.

### 5.2 Kimlik doğrulama ve yetki

| Konu | Uygulama |
|---|---|
| Parola | bcrypt özetiyle saklanır |
| Erişim belirteci | JWT (HS256), 15 dakika geçerli; kullanıcı kimliğini ve rolü taşır |
| Yenileme belirteci | 7 gün geçerli, tek kullanımlık; veritabanında yalnız SHA-256 özeti durur |
| İzin | `<module>:<action>` biçiminde 26 izin; `roles` koleksiyonundan okunur, 30 saniye bellekte tutulur |
| Roller | `user` 21 izin, `admin` 26 iznin tamamı |
| Sahiplik | Kullanıcı yalnız kendi kayıtlarını görür; başkasının kaydı istenirse 404 döner |

Roller veritabanından okunamazsa istek geçirilmez, 503 döner. Başkasının kaydında 403 yerine 404 dönmesi, kaydın var olduğunu da gizler. İzinlerin tam listesi: [`api-conventions.md`](api-conventions.md) §4.

### 5.3 Aile ve bildirim

Korunan kişi bir aile grubu kurar ve yakınını e-postayla davet eder. Yakını e-postadaki bağlantıyla daveti kabul edince `guardian` olur. Korunan kişinin analizlerinden biri yüksek riskli çıkarsa guardian'a haber gider.

Bildirimi ayrı bir Node.js servisi gönderir. Üç olay kabul eder: `HIGH_RISK_DETECTED`, `FAMILY_INVITE`, `COMPLAINT_STATUS_CHANGED`.

- Alıcıyı servis bulur, çağıran taraf belirlemez.
- Uygulama içi ve e-posta kanalları kullanıcının tercihine göre seçilir. Davet e-postası tercihe bakılmadan gider.
- Aynı olay ikinci kez gelirse yeni kayıt açılmaz.
- E-posta gönderilemezse en çok üç kez denenir.
- Şüpheli mesajın metni ve bağlantısı bildirime yazılmaz.

Ayrıntılar: [`report/soa-k3.md`](report/soa-k3.md) §2 ve §3. `GET /notifications` ile `GET /family-alerts` uçları gerçek veriyle çalışır (#154).

### 5.4 Ön yüz

Vue 3, Vuetify, Pinia ve Vue Router ile geliştirilen ön yüz, İşletme alanı katmanında kullanıcı, aile üyesi ve yönetici ekranlarını sunar. HTTP çağrıları Axios kullanan servis modüllerinden yalnız gateway'e gider. Mesaj analizi, ihbar ve bildirim kuralları gateway ve ilgili servislerde uygulanır. Başarısız bir ihbarı yeniden gönderen ekran aynı `messageId` ile `POST /complaints` çağrısını tekrarlar. Ekranlar ve uç eşlemeleri [Kişi 5’in rapor girdisinde](https://github.com/aarda20056-dot/fraudshield/blob/7183c9d28415bf2d1385686b8ef844d6df63b547/docs/report/soa-k5.md) ve [`frontend/screens.md`](frontend/screens.md) §1’de yer alır.

**Canlı ön yüz kanıtı.** Ana dal 70d39e9 ile yapılan izole Edge koşusunda gerçek Gateway, gerçek ML ve canlı Safe Browsing göstergeleri doğrulandı. Tarayıcı ağ kaydında Gateway istekleri 200 döndü ve service worker yanıtı görülmedi. [Canlı kip görüntüsü](evidence/frontend/real-gateway/S4-canli-kip.png) · [Gateway ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) · [Analizin teknik ayrıntısı](evidence/frontend/real-gateway/S6-analiz-teknik-ayrinti.png)

## 6. Hazır API: Google Safe Browsing

Mesajdaki bağlantılar Google Safe Browsing Lookup API v4 ile denetlenir. Gateway Google'ı doğrudan çağırmaz, link-check servisine sorar. link-check her bağlantı için sırayla şuralara bakar ve ilk bulduğu sonuçta durur:

1. **Kara liste** (`blacklisted_domains`): ekibin eklediği alan adları ve Google'ın daha önce zararlı bulduğu adresler.
2. **Önbellek** (`link_checks`): süresi dolmamış önceki sonuçlar. Temiz sonuç varsayılan olarak 30 dakika, zararlı sonuç Google'ın verdiği süre kadar geçerlidir.
3. **Google Safe Browsing:** kalan adresler tek istekte sorulur. Sonuç yukarıdaki iki koleksiyona yazılır.

Google'a ulaşılamazsa ya da kota dolarsa bağlantı "temiz" sayılmaz, `unknown` olarak işaretlenir.

**Gerçek çağrı kanıtı.** Google'ın zararlı sayılan test adresi (`testsafebrowsing.appspot.com`) bir mesajın içinde iki kez analiz edildi ([`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt)):

| | Sonuç | Kaynak | Google'a istek | Bağlantı denetimi |
|---|---|---|---|---|
| 1. analiz | `malicious` | `safe_browsing` | Var (HTTP 200) | 481 ms |
| 2. analiz | `malicious` | `blacklist` | Yok | 7 ms |

Google v4 sürümünü kullanımdan kaldırma sürecine almıştır ve API ticari olmayan kullanım içindir. Ürün ticarileşirse bu bağımlılık değişmelidir; değişiklik yalnız link-check'i etkiler.

## 7. Mimariye uygun API

Bu ister ayrı bir API değil, yazılan ve kullanılan API'lerin mimaride doğru katmana oturması demektir ([`instructor-answers.md`](instructor-answers.md)). Örnek akış `POST /api/v1/messages/analyze`'dır.

| Adım (`steps[].name`) | Katman | Ne olur | Protokol |
|---|---|---|---|
| Giriş | 1 → 2 | Vue paneli gateway'i çağırır; JWT ve izin denetlenir | REST |
| `classify` | 3. İş hizmeti | ClassifierService mesajı sınıflandırır | gRPC |
| `link_check` | 4. Altyapı hizmetleri | link-check bağlantıları denetler | Dahili REST |
| (link-check içinde) | 6. Operasyonel bileşenler | Gerekirse Google Safe Browsing'e sorulur | HTTPS |
| `reported_number` | 2. İş prosesi | Gönderen daha önce ihbar edilmiş mi bakılır | MongoDB |
| `persist` | 2 → 6 | Mesaj, analiz sonucu, istatistik ve denetim kaydı yazılır | MongoDB |
| `notify` | 4. Altyapı hizmetleri | Risk yüksekse guardian'a haber verilir | Dahili REST |

Gerekmeyen adım çalışmaz: mesajda bağlantı yoksa `link_check`, gönderen yoksa `reported_number`, risk yüksek değilse `notify` listede görünmez. Sıra diyagramı: [`analysis-flow.md`](analysis-flow.md).

**Risk nasıl birleşir?**

1. Model 0-100 arası bir puan verir.
2. Bağlantılardan biri zararlıysa puan en az yüksek risk eşiğine çıkarılır: `max(model puanı, yüksek eşik)`.
3. Puan orta eşiğin altındaysa seviye düşük, yüksek eşiğe ulaşmışsa yüksek, arasındaysa ortadır. Eşikler varsayılan olarak 40 ve 70'tir.

§6'daki denemede bu kural görülür: sınıflandırıcı mesaja 5 puan verdi, zararlı bağlantı puanı 70'e çıkardı, seviye yüksek oldu ve guardian'a bildirim gitti. Bu deneme, gerçek model yerine kural tabanlı `stub` sınıflandırıcıyla yapıldı.

## 8. Protokol karşılaştırması

Kişi 3'ün [ayrıntılı karşılaştırması](protocol-comparison.md), REST, SOAP ve gRPC'yi sözleşme, taşıma, hata, boyut ve ölçüm açısından inceler. Bu projede ön yüz gateway'e REST/JSON ile, gateway kurum benzetimine SOAP/XML ile ve ml-service'e gRPC/Protobuf ile ulaşır.

| Ölçüt | REST | SOAP | gRPC |
|---|---|---|---|
| Sözleşme ve taşıma | OpenAPI, HTTP/JSON | WSDL/XSD, HTTP/XML | `.proto`, HTTP/2 ve Protobuf |
| Hata | HTTP kodu ve `{code, message, details, requestId}` | SOAP Fault; gateway bunu REST hatasına eşler | gRPC durum kodu; gateway bunu REST hatasına eşler |
| Aynı örnek ihbar: istek / yanıt gövdesi | 300 / 92 bayt | 669 / 392 bayt | 220 / 52 bayt |

Boyutlar aynı örnek ihbarın yalnız gövdeleri üzerinden hesaplanmıştır; HTTP başlıkları ve ağ çerçeveleri dahil değildir. gRPC boyutu gerçek `ClassifyMessage` çağrısı değil, karşılaştırma için aynı ihbar alanlarıyla oluşturulmuş örnek bir Protobuf şemasıdır. Bu nedenle sayılar tek başına uçtan uca performans karşılaştırması değildir. Yöntem ve ham dosyalar [karşılaştırmanın §3'ündedir](protocol-comparison.md#3-ileti-boyutu-ölçümü).

Gecikmeler tek makinede, aynı Docker ağında, 5 ısınma ve 100 ardışık çağrıyla ölçülmüştür. REST analizinin ortalaması 17,76 ms (p95 22,55 ms); gRPC sınıflandırmanın `stub` ortalaması 1,86 ms (p95 2,50 ms) olarak kaydedilmiştir. Çağrılar farklı işler yapar; bu değerler protokollerin eşdeğer iş yükünde hız sıralaması değildir. K1-08, gerçek `v1.0` modeliyle ayrı bir koşuda 200 sıralı gRPC çağrısı için p50 2,4 ms ve p95 3,8 ms ölçtü. 20 paralel çağrıda hata görülmedi. [Gerçek model ölçüm kaydı](../services/ml-service/reports/demo-messages-v1.md#gecikme-docker-testsbenchpy) Ayrıntılar ve diğer sonuçlar [§4'tedir](protocol-comparison.md#4-gecikme-ölçümü).

Çalışan yığında servis durdurma ve dondurma kanıtları [§9.1](#91-bir-servis-çökünce-ne-olur) ve [`error-mapping.md`](evidence/gateway/10-error-mapping/error-mapping.md) içinde gösterilir. K3-11 karşılaştırmasının §5.2'si, kendi ölçüm gününde alınmamış bu canlı çıktıları bekliyor olarak tanımlar; sonraki K2-10 kanıtı bu durumu tamamlar.

## 9. Hata davranışı ve izlenebilirlik

### 9.1 Bir servis çökünce ne olur?

Gerçek v1.0 ve canlı Safe Browsing ile sekiz senaryo tekrar denendi. Durdurma, zaman aşımı, yeniden gönderme ve tekrar ihbar sonuçları [canlı hata eşleme tablosunda](evidence/gateway/10-error-mapping/error-mapping-real.md) yer alıyor. `ComplaintFault` için HTTP 502 eşlemesi, `failed` kaydı ve aynı referansla başarılı yeniden deneme, taklit SOAP istemcisi kullanan gateway testiyle doğrulandı ([PR #186](https://github.com/aarda20056-dot/fraudshield/pull/186)).

| Durum | Kullanıcıya dönen | Kayıt |
|---|---|---|
| ml-service kapalı | 503 `ML_UNAVAILABLE` | Yazılmaz |
| ml-service yanıt vermiyor | 504 `ML_TIMEOUT` | Yazılmaz |
| link-check kapalı | 200; bağlantılar `unknown` | Analiz yazılır |
| notification kapalı | 200; `familyNotified: false` | Analiz yazılır |
| complaint-soap kapalı | 502 `COMPLAINT_SERVICE_UNAVAILABLE` | İhbar `failed`, yeniden denenebilir |
| complaint-soap yanıt vermiyor | 504 `COMPLAINT_SERVICE_TIMEOUT` | İhbar `failed`, yeniden denenebilir |
| SOAP `ComplaintFault` (gateway testi) | 502 `COMPLAINT_FAULT` | İhbar `failed`, yeniden denenebilir |
| Başarısız ihbar yeniden gönderildi | 200 | İhbar `received` |
| Alınmış ihbar yeniden gönderildi | 409 `COMPLAINT_ALREADY_EXISTS` | Değişmez |

Sınıflandırma analizin özüdür, bu yüzden ml-service olmadan sonuç üretilmez. Bağlantı denetimi ve bildirim ise yardımcı adımlardır; çökmeleri analizi durdurmaz.

### 9.2 Bir isteği servisler arasında izlemek

Gateway'in verdiği `X-Request-Id`, link-check, notification ve complaint-soap loglarında aynen görünür. gRPC çağrısında aynı işi `message_id` görür. Örnek bir analiz ve ihbarın beş servisteki log satırları: [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt). Aynı denemede loglarda parola, belirteç ve mesaj metni arandı, hiçbiri bulunmadı.

### 9.3 Sistem durumu

`GET /health`, beş bağımlılığın durumunu (`mongo`, `mlService`, `linkCheck`, `notification`, `complaintSoap`) ve çalışma kiplerini verir. Sistem gerçek model yerine `stub`, Google yerine `mock` kullanıyorsa bu yanıtta açıkça görünür.

## 10. Kanıtlar

| İster | Kanıt | Durum |
|---|---|---|
| 6 katmanlı SOA tasarımı | [`soa-layers.md`](soa-layers.md), §2'deki diyagramlar | Var; slayt karşılaştırması bekliyor |
| gRPC ile iletişim | [grpcurl](evidence/grpc/03-classify-15-demo.txt), [ML logları](evidence/grpc/04-server-log.txt), [Gateway/ML eşleşmesi](https://github.com/aarda20056-dot/fraudshield/blob/7f0472a6f2a226e68c63ec18c374b20152fb80b1/docs/evidence/grpc/05-gateway-real-model.txt) | Gerçek `v1.0` ile doğrulandı |
| SOAP ile iletişim | [`evidence/soap/`](evidence/soap/README.md), §4'teki Compose akış kaydı ve Teknik ayrıntı paneli | WSDL, SoapUI, Fault ve çalışan SOAP akışı doğrulandı |
| Node.js/Vue.js ile yazılmış API | [`auth-flow.txt`](evidence/gateway/05-auth/auth-flow.txt), [`error-mapping.md`](evidence/gateway/10-error-mapping/error-mapping.md), [canlı kip ekran görüntüsü](evidence/frontend/real-gateway/S4-canli-kip.png), [tarayıcı ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) | Vue ön yüzü ve gerçek Express Gateway doğrulandı |
| En az bir hazır API | [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt) | Var |
| Mimariye uygun API | [ORT-04 canlı ön yüz ve analiz kaydı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875271062): `steps[]`, `familyNotified`, MongoDB kaydı ve bağımlılık kesintisi | Gerçek `v1.0` ve canlı Safe Browsing ile doğrulandı |

## 11. Eksikler

| Eksik | Kimden | Bağlı olduğu iş |
|---|---|---|
| Nihai model bölümünün çapraz okuması | Kişi 1 | K1-12, ORT-06 |
| Ders slaytındaki katman tanımlarıyla karşılaştırma | Kişi 2 | K2-11 |
| Gerçek kiplerle (`real`, `live`) son kanıt koşusu, Swagger UI görüntüsü ve PDF | Kişi 2 | ORT-05 |

### 11.1 ORT-07 demo girdisi

1. Demo öncesinde `GET /health` çıktısında `status: ok`, `modes.modelBackend: real`, `modes.safeBrowsingMode: live` ve beş servisin de `up` olduğunu doğrula. Ön yüzü `VITE_USE_MOCKS=false` ile derle. Tarayıcıda sahte kip uyarısının görünmediğini ve ağ sekmesinde isteklerin gateway'in `/api/v1` uçlarına gittiğini kaydet.
2. M-SAFE için [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt) dosyasındaki Google test adresli SMS'i, kanıttaki örnek gönderenle analiz et. İlk istekte bu URL için geçerli bir kara liste veya önbellek kaydı bulunmadığında `riskLevel: high`, `links[].verdict: malicious` ve `links[].source: safe_browsing` beklenir. Kayıt geçerliyken tekrarda `source: blacklist` beklenir. Teknik ayrıntıda `classify`, `link_check`, `reported_number`, `persist` ve `notify` adımlarını göster. Mesajın etiketi ve tetikleyicileri model çıktısına bağlıdır.
3. [K1-08 mesaj setindeki](../services/ml-service/reports/demo-messages-v1.md) aşağıdaki örnekleri belirtilen gönderenleriyle kullan. Seviyeler 40/70 eşiklerine dayanır. `k108-demo-09` metnindeki adres tıklanamaz biçimde yazıldığı için link-check çağrısı yoktur. `notify` yüksek riskte çalışır. [Beş mesajın Gateway çıktısı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875136857)

| Mesaj | Beklenen etiket | riskLevel | links[].source | steps[].name |
|---|---|---|---|---|
| `k108-demo-01` | `normal` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-05` | `advertisement` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-09` | `fraud` | `high` | `links=[]` | `classify`, `reported_number`, `persist`, `notify` |
| `M-SAFE` | `fraud` (v1.0 koşusu) | `high` | İlk çağrı `safe_browsing`, tekrar `blacklist` | `classify`, `link_check`, `reported_number`, `persist`, `notify` |
