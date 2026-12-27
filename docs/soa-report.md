# Dolandırıcılık Kalkanı: Servis Odaklı Mimari

**SOA Proje Raporu**

| | |
|---|---|
| Ders | YZM 3219 Servis Odaklı Mimari |
| Öğretim elemanı | Doç. Dr. Müge Özçevik |
| Sunum tarihi | 28.12.2026 |
| Kaynak kod | <https://github.com/aarda20056-dot/fraudshield> |
| Proje panosu | <https://trello.com/b/8bDoitUd> |

| Ekip üyesi | Öğrenci no | Sorumluluk | Raporda yazdığı bölümler |
|---|---|---|---|
| Hüseyin Kocagöz (Kişi 1) | 242802022 | Veri seti, makine öğrenmesi modeli, gRPC servisi | §3 (servis ve model) |
| Hasan Recep Müslim (Kişi 2) | 2528002095 | API geçidi (gateway) çekirdeği, bağlantı denetimi servisi | §1, §2, §3 (istemci), §5.1, §5.2, §6, §7, §9 |
| Ahmet Arda Öztürk (Kişi 3) | 242802057 | SOAP ihbar servisi, bildirim servisi, aile modülü | §4, §5.3, §8 |
| Erdem Murat (Kişi 4) | 242804008 | MongoDB tasarımı, istatistik, eğitim ve yönetim modülleri | NoSQL raporu ([`nosql/report.md`](nosql/report.md)) |
| Muhammet Mücahit Aydın (Kişi 5) | 242802055 | Vue.js ön yüzü | §2.1, §5.4 |

## 1. Giriş

Dolandırıcılık Kalkanı, SMS, WhatsApp ve e-posta mesajlarında dolandırıcılık belirtisi arayan bir uygulamadır. Kullanıcı şüpheli mesajı yapıştırır. Sistem mesajı sınıflandırır, içindeki bağlantıları denetler ve bir risk puanı verir. Risk yüksekse kullanıcının seçtiği aile üyesine haber gider. Kullanıcı isterse mesajı tek adımda ihbar eder.

Sistem sekiz konteynerden oluşur: `frontend`, `gateway`, `ml-service`, `link-check`, `notification`, `complaint-soap`, `mongo` ve `mailpit`. Ön yüz yalnız gateway ile konuşur. Gateway arkadaki servislere ihtiyaca göre üç farklı protokolle bağlanır: gRPC, SOAP ve REST.

> **Benzetim notu.** İhbarın gittiği kurum servisi (`complaint-soap`) gerçek bir kuruma bağlı değildir, ekip tarafından yazılmış bir benzetimdir (simülasyon). Sözleşmesi (WSDL), SOAP zarfları ve HTTP taşıması gerçektir.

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
| **1. İşletme alanı** | Dolandırıcılıktan korunma alanı; dört aktör (kullanıcı, aile üyesi, admin, kurum) ve Vue panelleri | REST / JSON; ön yüz 5173, gateway 8080 |
| **2. İş prosesi** | Gateway'deki üç süreç: mesaj analizi, ihbar, aile uyarısı | REST / JSON, 8080 |
| **3. İş hizmeti** | ClassifierService, ComplaintService; family, notifications, stats, education ve admin REST hizmetleri | gRPC 50051; SOAP 8001; REST 8080 |
| **4. Altyapı hizmetleri** | Kimlik doğrulama (JWT) ve izinler, link-check, bildirim gönderimi, denetim kaydı | REST 8080; dahili REST 3001 ve 3002; SMTP 1025 |
| **5. Bileşen gerçekleme** | Hizmetleri uygulayan kod: Python ml-service, Node.js modülleri ve istemcileri, `packages/db-models` | Süreç içi çağrılar; MongoDB sürücüsü |
| **6. Operasyonel bileşenler** | MongoDB, model dosyası, konteynerler, Mailpit, Google Safe Browsing, kurum sistemi benzetimi | MongoDB 27017; HTTPS 443; Mailpit 8025 |

![6 katman ve aralarındaki çağrılar](diagrams/soa-layers.png)

Bir bileşen birden çok katmana düşebilir. Gateway bunun en belirgin örneğidir: `messages` ve `complaints` modülleri iş prosesi, `family` ve `stats` gibi modüller iş hizmeti, `auth` ise altyapı hizmetidir.

3001 ve 3002 yalnız iç ağda açıktır. Konteynerlerin ve açık portların görünümü:

![Dağıtım görünümü](diagrams/deployment.png)

Teknoloji sürümleri, portlar ve depo klasörleriyle ayrıntılı katman tablosu, diyagramların kaynakları [`soa-layers.md`](soa-layers.md) dosyasındadır. Eşleme, dersin SOA4 slaytlarındaki altı katman tanımıyla tek tek karşılaştırıldı ([`soa-layers.md` §3](soa-layers.md#3-ders-slaytıyla-karşılaştırma)).

### 2.1 Aktörler ve panelleri (1. İşletme alanı)

| Aktör | İhtiyacı | Vue panelleri (`frontend/src/views/`) |
|---|---|---|
| Kullanıcı (`role: user`) | Mesajı kontrol etmek, geçmişe bakmak, ihbar etmek, bildirimleri ve tercihlerini yönetmek | `AnalyzeView`, `HistoryView`, `HistoryDetailView`, `ComplaintsView`, `ComplaintDetailView`, `NotificationsView`, `EducationListView`, `EducationDetailView`, `SettingsView`, `FamilyView` |
| Aile üyesi (`guardian`) | Korunan kişinin yüksek riskli mesajlarından haberdar olmak | `FamilyView` (uyarı listesi), `FamilyInviteView` (daveti kabul), `NotificationsView` |
| Admin (`role: admin`) | İstatistikleri izlemek, geri bildirimleri onaylamak, risk eşiklerini ayarlamak | `AdminStatsView`, `AdminFeedbackView`, `AdminSettingsView` |
| Kurum | İhbarı almak ve durumunu ilerletmek | Paneli yok. Kurum, complaint-soap'ın arkasındaki benzetimdir; durum zamanlayıcıyla ya da `advance-status.js` betiğiyle ilerler |

`guardian` ayrı bir uygulama rolü değildir; aile grubundaki üyelik rolüdür. Karşılama, giriş, kayıt, `/403` ve bulunamadı ekranlarıyla birlikte ön yüzde 19 görünüm vardır.

### 2.2 Süreçler ve giriş uçları (2. İş prosesi)

| Süreç | Gateway'deki giriş ucu | Çağırdığı hizmetler (sırayla) |
|---|---|---|
| Mesaj analizi | `POST /api/v1/messages/analyze` | ClassifierService (gRPC) → link-check (dahili REST) → `reported_numbers` sorgusu → kayıt (`messages`, `analysis_results`, istatistik) → yüksek riskte aile uyarısı |
| İhbar | `POST /api/v1/complaints` | ComplaintService `CreateComplaint` (SOAP). Gateway'deki 60 sn'lik eşitleme işi açık ihbarlar için `GetComplaintStatus` çağırır; durum değişince notification `COMPLAINT_STATUS_CHANGED` olayını gönderir |
| Aile uyarısı | Ayrı ucu yok; mesaj analizi yüksek risk bulunca tetiklenir | notification `HIGH_RISK_DETECTED` (dahili REST). Alıcıları notification servisi belirler; guardian uyarıları `GET /api/v1/family-alerts` ile görür |

### 2.3 Bileşen ↔ katman

Birden çok katmana düşen bileşende hangi parçanın hangi katmanda olduğu ayrıca yazılmıştır.

| Konteyner | Katman(lar) | Hangi parçası |
|---|---|---|
| `frontend` | 1 | Vue panelleri |
| `gateway` | 2, 3, 4, 5 | `messages` ve `complaints` orkestrasyonu (2); `family`, `notifications`, `stats`, `education` ve `admin` REST hizmetleri (3); `auth`, izin ara katmanı ve denetim kaydı (4); modüllerin kodu ve istemciler (5) |
| `ml-service` | 3, 5 | `ClassifierService` arayüzü (3); Python modeli ve kalıp eşleştirici (5) |
| `link-check` | 4, 5 | `POST /internal/link-check` (4); kara liste, önbellek ve Safe Browsing istemcisi (5) |
| `notification` | 4, 5 | `POST /internal/notifications` ve okundu uçları (4); şablon, alıcı ve e-posta kodu (5) |
| `complaint-soap` | 3, 5, 6 | `ComplaintService` SOAP arayüzü (3); servis kodu (5); kurum benzetimi ve `institution_complaints` (6) |
| `mongo` | 6 | MongoDB 7.0, 24 koleksiyon |
| `mailpit` | 6 | Geliştirme ve demo SMTP sunucusu |

Gateway'in sekiz modülünden `messages` ve `complaints` 2. katmanda; `family`, `notifications`, `stats`, `education` ve `admin` 3. katmanda; `auth` 4. katmandadır. `gateway/src/middleware/` (JWT, izin denetimi, `X-Request-Id`) ve denetim kaydı da 4. katmandadır. `gateway/src/clients/` (gRPC, link-check, notification ve SOAP istemcileri) ile ortak `packages/db-models` paketi 5. katmandadır. Model dosyası, MongoDB ve Compose tanımı 6. katmandadır.

### 2.4 Öne çıkan tasarım kararları

- **Seviye tek yerde hesaplanır.** ml-service yalnız 0-100 arası bir puan verir. Düşük, orta ya da yüksek kararını gateway verir, çünkü eşikler admin panelinden değişebilen bir iş kuralıdır. Eşik değişince modeli yeniden eğitmek gerekmez.
- **link-check ayrı bir servistir.** Kendi verisi ve dış bağımlılığı vardır; Google anahtarı yalnız orada durur. Servis çökerse analiz yine tamamlanır.
- **Bildirimleri tek servis yazar.** Alıcı, şablon, tekrar koruması ve yeniden deneme kuralları notification servisindedir. Gateway `notifications` koleksiyonunu yalnız okur; bunu veritabanı rolü de zorunlu kılar ([`nosql/authz.md`](nosql/authz.md)).

## 3. gRPC ile iletişim

Gateway, mesajı Python ile yazılmış ml-service'e gRPC ile sınıflandırtır.

- **Sözleşme:** [`classifier.proto`](../contracts/proto/classifier.proto), `fraudshield.v1.ClassifierService/ClassifyMessage`.
- **İstek:** `message_id`, `text`, `sender`, `channel`.
- **Yanıt:** etiket (`normal`, `advertisement`, `fraud`), risk puanı, olasılıklar, tetikleyiciler ve model sürümü.
- **Sağlık denetimi:** standart `grpc.health.v1.Health/Check`.

**Kalıp deposu ve açılış.** `MODEL_BACKEND=real` kipinde ml-service tetikleyici kalıplarını MongoDB'deki `scam_patterns` koleksiyonundan okur. Model ve kalıplar açılışta bir kez yüklenir, bir ısınma tahmini yapılır; sunucu ancak bundan sonra dinler ve sağlık denetimi `SERVING` döner. Model ya da etkin kalıp yoksa servis açılmaz, sessizce `stub` kipine de düşmez. Gateway bu durumda 503 `ML_UNAVAILABLE` alır ([boş kalıp deposuyla açılış denemesi](evidence/grpc/01-startup-without-patterns.txt), [dosya ile koleksiyonun karşılaştırması](evidence/grpc/02-check-patterns.txt)).

**Neden gRPC?** Servis Python'da, gateway Node.js'tedir. Tek `.proto` dosyası iki dilde de aynı alanları ve etiketleri kullandırır. Bu çağrı her analizde yapılır; HTTP/2 üzerinde ikili kodlama böyle sık bir iç çağrıya uygundur.

**Gateway istemcisi** ([`classifierClient.js`](../gateway/src/clients/classifierClient.js)) her çağrıya 2 saniye süre tanır ve iki arızayı birbirinden ayırır. Bağlantı hiç kurulamadıysa servis kapalıdır (503 `ML_UNAVAILABLE`). Bağlantı var ama yanıt gelmiyorsa servis yavaştır (504 `ML_TIMEOUT`). İki durumda da veritabanına kayıt yazılmaz.

Alanların tam listesi: [`grpc-contract.md`](grpc-contract.md).

**Gerçek çağrı örneği.** Çalışan ml-service'e `grpcurl` ile gönderilen istek, yanıtı ve aynı `message_id`'yi taşıyan sunucu logu (`MODEL_BACKEND=real`, 2026-12-19). `…` ile gösterilen yerler kısaltıldı; tamamı: [çağrı](evidence/grpc/06-k1-11-three-calls.txt), [log](evidence/grpc/07-k1-11-server-log.txt).

```text
$ grpcurl … ml-service:50051 fraudshield.v1.ClassifierService/ClassifyMessage
istek: {"message_id": "k111-fraud",
        "text": "Kargonuz adres hatasi nedeniyle teslim edilemedi. …",
        "sender": "+905000000000", "channel": "email"}
yanıt: {"label": "LABEL_FRAUD", "riskScore": 100,
        "probabilities": {"advertisement": 0.00097…, "fraud": 0.998…, "normal": 0.00074…},
        "triggers": [{"term": "adresinizi guncelleyin", "category": "credential-request",
                      "weight": 0.6, "patternCode": "CRED-011"}, …],
        "modelVersion": "v1.0"}

log:   {"event": "classify", "message_id": "k111-fraud", "channel": "email", "status": "OK",
        "label": "fraud", "risk_score": 100, "model_version": "v1.0", "triggers": 4,
        "truncated": false, "duration_ms": 2.1}
```

### 3.1 ml-service hangi katmanda?

| Katman | Karşılığı |
|---|---|
| İş hizmeti | `fraudshield.v1.ClassifierService` ve tek işlemi `ClassifyMessage` ([`classifier.proto`](../contracts/proto/classifier.proto)) |
| Bileşen gerçekleme | Python ile yazılmış ml-service: ön işleme, TF-IDF + Logistic Regression modeli, kalıp eşleştirici, risk puanı ([`services/ml-service/app/`](../services/ml-service/app)) |
| Operasyonel bileşenler | Model dosyası (`models/v1.0/model.joblib` ve `metadata.json`), ml-service konteyneri, MongoDB'deki `scam_patterns`, `training_samples` ve `model_versions` koleksiyonları |

ml-service etiketi, risk puanını ve tetikleyicileri döner. Gateway bunları bağlantı denetiminin sonucuyla birleştirir ve risk seviyesini (`low`, `medium`, `high`) kendisi hesaplar (§7).

### 3.2 Veri seti ve etiketleme

- **Temel veri:** TurkishSMSCollection, 4.751 Türkçe SMS (2.215 normal, 2.536 spam) [[1]](#kaynakça). Lisansı belirtilmediği için ham veri depoya konmadı, yalnızca atıfla kullanıldı ([`data/README.md`](../services/ml-service/data/README.md)).
- **Üç sınıfa yeniden etiketleme:** Veri setinde yalnızca "spam" ve "normal" var; projede reklam ile dolandırıcılığı ayırmak gerekiyor. Kişi 1 ve Kişi 3, 2.526 spam mesajını elle `normal`, `advertisement` ya da `fraud` olarak etiketledi. Kurallar [`labeling-guide.md`](labeling-guide.md) belgesindedir.
- **Gerçek dolandırıcılık örnekleri:** Yeniden etiketlemeden yalnızca 51 `fraud` çıktı ve bunların çoğu bahis mesajıydı. Haber ve şikâyet kaynaklarından 107 gerçek örnek daha elle toplandı; kişisel veriler maskelendi, bağlantılar etkisizleştirildi. 67 gerçek banka, kargo ve doğrulama kodu mesajı "zor negatif" olarak eklendi.
- **Sentetik örnekler:** 98 sentetik `fraud` örneği yalnızca eğitim bölmesindedir; doğrulama ve test bölmelerinde yoktur.

| Sınıf | TurkishSMS | Toplanan | Sentetik | Toplam |
|---|---|---|---|---|
| `normal` | 2.217 | 72 | 0 | 2.289 |
| `advertisement` | 2.460 | 14 | 0 | 2.474 |
| `fraud` | 50 | 107 | 98 | 255 |

Bölme %70 / %15 / %15'tir, sınıfa ve kaynağa göre katmanlıdır ve yakın kopyalar aynı bölmededir. Doğrulama ve testte 24'er `fraud` örneği var. Dosyanın SHA-256 özeti [`dataset.md`](dataset.md) §9'dadır.

Etiketleyiciler arası uyum iki kez, bağımsız ölçüldü:

| Ölçü | Kalibrasyon (95 mesaj) | Yeniden ölçüm (50 mesaj) |
|---|---|---|
| Yüzde uyum | %81,1 | %92,0 |
| Cohen kappa | 0,067 | −0,026 |
| PABAK | 0,72 | 0,88 |
| Gwet AC1 | 0,79 | 0,92 |

Yüzde uyum yüksek olduğu hâlde kappa düşüktür, çünkü mesajların büyük çoğunluğu tek sınıftadır (reklam). Bu dengesizlikte kappa sıfıra yaklaşır (kappa paradoksu); PABAK ve AC1 bu etkiyi düzeltir ([`labeling-summary.md`](../services/ml-service/reports/labeling-summary.md)). Kappa hedefi (en az 0,70) tutmadı.

### 3.3 Model ve başarımı

- **Ön işleme:** Türkçe büyük-küçük harf (İ/ı), aksan katlama ve maskeler (`<URL>`, `<SHORT_URL>`, `<IBAN>`, `<PHONE>`, `<AMOUNT>`, `<CODE>`). Böylece model belirli bir numarayı ya da bağlantıyı değil, mesajın biçimini öğrenir.
- **Model:** TF-IDF (kelime 1-2 gram, harf 3-5 gram) ve Logistic Regression (C = 10). Hiperparametreler 12 kombinasyonluk ızgarada doğrulama bölmesinin macro-F1'ine göre seçildi; test bölmesine yalnızca bir kez bakıldı.
- **Neden bu model?** Küçük ve dengesiz bir veriyle hızlı eğitilir, tahmini milisaniyeler sürer ve hangi kelimelerin `fraud` kararını etkilediği okunabilir.

Model `v1.0`'ın test bölmesindeki (740 mesaj) sonucu ([`metrics-v1.json`](../services/ml-service/reports/metrics-v1.json)):

| Sınıf | Kesinlik | Duyarlılık | F1 | Mesaj |
|---|---|---|---|---|
| `normal` | 0,99 | 0,99 | 0,99 | 345 |
| `advertisement` | 0,98 | 0,98 | 0,98 | 371 |
| `fraud` | 0,77 | 0,71 | 0,74 | 24 |

- **Hedefler:** macro-F1 0,905 ile hedefi (en az 0,85) tuttu. `fraud` duyarlılığı 0,71'de (24 örneğin 17'si) kaldı ve 0,85 hedefini tutmadı.
- **Karşılaştırma:** Kural tabanlı ilk sürüm aynı testte macro-F1 0,63 ve `fraud` duyarlılığı 0,08 aldı.
- **Kaçan örnekler:** Yedi örneğin altısı reklam, biri normal sayıldı. Toplanan gerçek dolandırıcılık mesajlarında duyarlılık 16'da 15, TurkishSMS'ten gelenlerde 8'de 2'dir. Kaçanlar çoğunlukla dili reklama çok yakın olan tanıtım mesajlarıdır ([hata analizi](../services/ml-service/reports/error-analysis.md)).
- **Altın küme:** Veri setinde olmayan 26 mesajın 23'ünde model, Kişi 1'in verdiği etiketi verdi ([`golden-deviations.md`](../services/ml-service/reports/golden-deviations.md)).

### 3.4 Risk puanı ve tetikleyiciler

```text
risk_score = min(100, round(100 × P(fraud) + bonus))
bonus      = 20 × min(1, eşleşen kalıpların ağırlık toplamı)
```

- **Kalıplar:** 6 kategoride 70 etkin kalıp vardır: aciliyet, bilgi isteme, ödül, kurum taklidi, şüpheli bağlantı ve para transferi.
- **Tetikleyiciler:** Eşleşen her kalıp, metindeki karşılığı (`term`) ve koduyla (`pattern_code`, ör. `URG-003`) döner; en çok 8 tanedir. Ön yüz bu parçaları vurgular.

| Eşik (doğrulama bölmesi) | Yakalanan `fraud` | Yanlış alarm |
|---|---|---|
| 40 (orta seviye) | 19/24 (%79) | 4/716 (%0,6) |
| 70 (yüksek seviye, aile uyarısı) | 18/24 (%75) | 1/716 (%0,1) |

Kalıp puanı, 33 gerçek banka ve doğrulama kodu mesajının hiçbirine puan eklemedi ([risk eşikleri](../services/ml-service/reports/risk-thresholds.md)). Zararlı bağlantı tespiti nihai puanı ayrıca yükseltebilir (§7).

### 3.5 Hız ve yeniden eğitim

- **Hız:** Docker'da, gateway'in 2 saniyelik süresiyle 200 sıralı istekte p95 3,8 ms ölçüldü; 20 paralel istekte hata çıkmadı. Üç protokolün karşılaştırması §8'dedir.
- **Yeniden eğitim:** Yöneticinin onayladığı kullanıcı geri bildirimleri `training_samples` koleksiyonuna eklenir. Yeni sürüm, testte eski sürümden belirgin kötü değilse (macro-F1 ve `fraud` duyarlılığında en çok 0,01 düşüş) etkin yapılır. Denemede `v1.1` bu kuralı geçemedi ve `v1.0` etkin kaldı.

### 3.6 Kanıtlar

| Kanıt | Dosya |
|---|---|
| Kalıplar yokken servis açılmıyor | [`01-startup-without-patterns.txt`](evidence/grpc/01-startup-without-patterns.txt) |
| Kalıp dosyası ile veritabanı aynı (71 kayıt, 70 etkin) | [`02-check-patterns.txt`](evidence/grpc/02-check-patterns.txt) |
| `grpcurl` ile 15 sentetik demo mesajı ve sunucu logu | [`03-classify-15-demo.txt`](evidence/grpc/03-classify-15-demo.txt), [`04-server-log.txt`](evidence/grpc/04-server-log.txt) |
| `grpcurl` ile üç çağrı ve aynı `message_id`'li sunucu logu | [`06-k1-11-three-calls.txt`](evidence/grpc/06-k1-11-three-calls.txt), [`07-k1-11-server-log.txt`](evidence/grpc/07-k1-11-server-log.txt) |
| Gateway üzerinden çağrı: iki tarafın logunda eşleşen `message_id`, `requestId`, model sürümü ve süre | [`05-gateway-real-model.txt`](evidence/grpc/05-gateway-real-model.txt) |

### 3.7 Sınırlılıklar

- Temel veri, 2021'de çevrimiçi yayımlanan bir çalışmadan geliyor. Bugün yaygın olan kargo, HGS ve icra dolandırıcılıkları elle toplanarak eklendi, ama sayıları az.
- Testte yalnızca 24 `fraud` örneği var; tek bir mesaj duyarlılığı yaklaşık 4 puan değiştirir.
- Eğitimdeki `fraud` örneklerinin yaklaşık yarısı sentetik.
- Mesajların çoğunu tek kişi etiketledi ve ortak ölçümlerde kappa düşük çıktı (§3.2).
- Model bazı gerçek banka bildirimlerini dolandırıcılık, bazı tanışma tanıtımlarını reklam sayıyor.

## 4. SOAP ile iletişim

İhbar, `complaint-soap` servisine SOAP 1.1 ile iletilir. Önce WSDL yazıldı; servis ve gateway istemcisi aynı [`complaint.wsdl`](../contracts/wsdl/complaint.wsdl) dosyasından çalışır.

| Operasyon | Ne yapar | Dönen alanlar |
|---|---|---|
| `CreateComplaint` | İhbarı kaydeder | `complaintNo`, `status`, `receivedAt` |
| `GetComplaintStatus` | İhbarın son durumunu verir | `status`, `updatedAt` |

**Neden SOAP?** Benzetim, WSDL ile tanımlı bir kurum servisini örnek alır. WSDL operasyonları ve hata sözleşmesini makinenin okuyabileceği biçimde verir. SoapUI da doğrudan bu sözleşmeyle çalışır.

**Hatalar.** Servis her hatada HTTP 500 ile `ComplaintFault {code, message}` döner. Kodlar `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` ve `INTERNAL_ERROR`'dur. `category` alanı eksik gönderilen gerçek bir isteğin yanıtı (okunması için satırlara bölündü, [ham kayıt](evidence/soap/05-fault-invalid-request.txt)):

```xml
HTTP/1.1 500 Internal Server Error

<soap:Fault>
  <faultcode>soap:Client</faultcode>
  <faultstring>İhbar doğrulanamadı: category: zorunlu.</faultstring>
  <detail>
    <ComplaintFault xmlns="urn:fraudshield:complaint:v1">
      <code>INVALID_REQUEST</code>
      <message>İhbar doğrulanamadı: category: zorunlu.</message>
    </ComplaintFault>
  </detail>
</soap:Fault>
```

**Aynı ihbar iki kez açılmaz.** Her ihbar, mesajın kimliğini `clientReferenceNo` olarak taşır ve kurum tarafında bu alan benzersizdir. Aynı numarayla gelen ikinci istek yeni kayıt açmaz, ilk kaydın numarasını döndürür. Gateway başarısız bir ihbarı bu sayede güvenle yeniden gönderir.

**Durum takibi.** SOAP'ta kurum gateway'e kendiliğinden haber veremez. Gateway 60 saniyede bir açık ihbarların durumunu sorar, değişikliği `statusHistory[]` alanına ekler ve kullanıcıya bildirim gönderir. Kuruma ulaşılamazsa tur durur, sonraki turda yeniden denenir.

Servisin iç tasarımı, zamanlayıcı ve eşitleme işinin ayrıntıları: [`report/soa-k3.md`](report/soa-k3.md) §1 ve §4. Kanıtlar [`evidence/soap/`](evidence/soap/README.md) klasöründedir: yayımlanan [WSDL](evidence/soap/01-wsdl.txt), iki operasyonun istek ve yanıt zarfları ([`CreateComplaint`](evidence/soap/02-create-complaint.txt), [`GetComplaintStatus`](evidence/soap/04-get-status.txt)), aynı `clientReferenceNo` ile [tekrar denemesi](evidence/soap/03-create-duplicate.txt), iki Fault ([`INVALID_REQUEST`](evidence/soap/05-fault-invalid-request.txt), [`COMPLAINT_NOT_FOUND`](evidence/soap/06-fault-not-found.txt)) ve SoapUI koşusu: 5 test durumu, 9 adım, 39 doğrulama, 0 hata ([`11-soapui-testrunner.txt`](evidence/soap/11-soapui-testrunner.txt), [oluşturma](evidence/soap/14-soapui-create.png) ve [Fault](evidence/soap/15-soapui-fault.png) ekranları).

**Compose kanıtı.** Gateway üzerinden oluşturulan ihbar HTTP 201 döndü. Gateway ve SOAP servisinin loglarında oluşturma isteğinin kimliği eşleşti. Ayrı bir eşitleme turunda ihbar `received` durumundan `in_review` durumuna geçti. Bu turun istek kimliği gateway, SOAP ve bildirim servislerinin loglarında eşleşti. Yığın `MODEL_BACKEND=stub` ve `SAFE_BROWSING_MODE=mock` kiplerinde çalıştı. [Ham akış kaydı](https://github.com/aarda20056-dot/fraudshield/blob/6ea59b669c4a40b38ef63ed15a0960a5eee18a86/docs/evidence/soap/17-gateway-complaint-flow.txt) · [Teknik ayrıntı paneli](https://github.com/aarda20056-dot/fraudshield/blob/6ea59b669c4a40b38ef63ed15a0960a5eee18a86/docs/evidence/soap/18-technical-detail-panel.png)

Yeni panelde aynı bilgi ihbar ayrıntısı sayfasındadır. Aşağıdaki ihbar gerçek model ve canlı Safe Browsing ile yapılan bir analizden açıldı.

![İhbar ayrıntısında SOAP istek ve yanıt zarfları](evidence/frontend/new-panel/04-ihbar-soap-zarfi.png)

*İhbarın Teknik ayrıntı paneli: durum geçmişi, `CreateComplaint` isteği ve kurumun yanıtı (`main` ad2e86a, 2026-12-27).*

## 5. Node.js/Vue.js ile yazılmış API

### 5.1 Gateway

Gateway, Node.js 24 ve Express 5 ile yazılmış REST API'sidir. Sözleşmesi [`gateway.yaml`](../contracts/openapi/gateway.yaml) dosyasında 35 uç tanımlar ve çalışan sistemde `/api/v1/docs` adresinde Swagger UI ile açılır.

Kod sekiz modüle ayrılır: `auth`, `messages`, `complaints`, `family`, `notifications`, `stats`, `education`, `admin`. Her modül kendi yönlendiricisini, doğrulama şemalarını ve işleyicilerini taşır. Korumalı bir istek bütün modüllerde aynı sırayı izler:

1. İsteğe bir `X-Request-Id` verilir; bu kimlik loglara ve dahili HTTP çağrılarına taşınır.
2. JWT doğrulanır. Geçersizse 401 döner.
3. Rolün bu işleme izni var mı bakılır. Yoksa 403 döner.
4. Gövde ve parametreler şemayla doğrulanır. Hatalıysa 400 döner.
5. İşleyici çalışır. Bütün hatalar tek biçimde döner: `{code, message, details, requestId}`.

![Çalışan gateway'in Swagger UI sayfası](evidence/gateway/12-swagger-ui/swagger-ui.png)

*Çalışan gateway'in `/api/v1/docs` sayfası (`main` 21275f9, 2026-12-26). Görüntüde `auth`, `messages` ve `complaints` uçları var; sayfa 35 ucun hepsini listeler.*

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

**Oturum ve güvenlik.** Erişim belirtecinin süresi dolunca aynı anda gelen 401 yanıtları tek bir `POST /auth/refresh` çağrısını paylaşır; yenileme başarısız olursa oturum temizlenir ve giriş ekranına dönülür. Çıkıştan ya da yeni girişten sonra geç dönen eski yanıtlar yeni oturumun verisini ezmez. `/admin/*` rotaları `user` rolüne `/403` ekranını gösterir. Kullanıcıdan ya da modelden gelen metin HTML olarak işlenmez; zararlı ve `unknown` bağlantılar tıklanamaz düz metin olarak gösterilir.

**Kip göstergesi ve hata dili.** Üst çubuktaki gösterge, ön yüz `VITE_USE_MOCKS=true` ile derlendiyse ya da `GET /health` yanıtında `stub` veya `mock` görürse "Sahte kip etkin" uyarısı verir; gerçek kiplerde görünmez. Gateway'in `{code, message, details, requestId}` hataları koda göre Türkçe metne çevrilir ve destek için `requestId` ile gösterilir. Ayrıntılar: [Kişi 5'in girdisi](report/soa-k5.md) §2 ve §3.

**Canlı ön yüz kanıtı.** Aşağıdaki iki görüntü çalışan Compose yığınından, gerçek model ve canlı Safe Browsing ile alındı. Mesaj, Google'ın zararlı sayılan test adresini taşır.

![Mesaj Kontrol ekranında yüksek riskli sonuç](evidence/frontend/new-panel/01-analiz-sonucu.png)

*Analiz sonucu: puan, tetikleyici, bağlantının Safe Browsing sonucu ve üstte "Canlı kip" göstergesi (`main` ad2e86a, 2026-12-27).*

![Aynı analizin Teknik ayrıntı paneli](evidence/frontend/new-panel/02-teknik-ayrinti.png)

*Aynı analizin Teknik ayrıntı paneli: beş adım, süreleri ve bağlantı sonucunun kaynağı.*

Önceki tasarımla, ana dal 70d39e9 üzerinde yapılan izole Edge koşusunun tarayıcı ağ kaydında Gateway istekleri 200 döndü ve service worker yanıtı görülmedi. [Gateway ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) · [O koşunun canlı kip görüntüsü](evidence/frontend/real-gateway/S4-canli-kip.png) · [Yeni görüntülerin alınışı](evidence/frontend/new-panel/README.md)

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

Google v4 sürümünü kullanımdan kaldırma sürecine almıştır ve API ticari olmayan kullanım içindir [[2]](#kaynakça). Ürün ticarileşirse bu bağımlılık değişmelidir; değişiklik yalnız link-check'i etkiler.

### 6.1 Google'ın bilmediği adresler

Safe Browsing yalnız bildirilmiş zararlı siteleri bilir. Yeni açılmış sahte bir banka adresi bu yüzden `clean` dönebilir. Gateway bu boşluk için adresin yazımını kendisi de inceler; adresi açmaz.

| Kural | Puan en az |
|---|---|
| Kurum adı taklidi, Latin harfine benzeyen yabancı harf, `@` ile gizlenen gerçek adres, bilinen bahis markası | Yüksek eşik (70) |
| Bahis sitesine benzeyen ad, yalnız kurum adı geçen adres, IP adresi, kısaltılmış bağlantı, bozuk yazım (`hxxp`, `[.]`) | Orta eşik (40) |

Kural eşleşince bağlantıya bir uyarı metni eklenir ve panel onu "Şüpheli adres" olarak gösterir. Safe Browsing sonucu (`verdict`) değiştirilmez. Aynı cümle farklı adreslerle, gerçek model ve canlı Safe Browsing ile denendi ([`05-address-rules.json`](evidence/frontend/new-panel/05-address-rules.json)):

| Mesajdaki adres | Safe Browsing | Uyarı | Puan | Seviye |
|---|---|---|---|---|
| `www.turkiye.gov.tr` | `clean` | Yok | 27 | Düşük |
| `ziraatbank-guvenlik.example` | `clean` | Ziraat Bankası taklidi | 70 | Yüksek |
| `garantibbva.com.tr@giris-onay.example` | `unknown` | Gerçek adres gizlenmiş | 70 | Yüksek |
| `mostbet.com` | `clean` | Bahis sitesi | 70 | Yüksek |
| `bit.ly/3abcXYZ` | `clean` | Kısaltılmış bağlantı | 75 | Yüksek |

Son satırda kural en az 40 ister; 75 puanı model verdi.

![Banka adını taklit eden adres için uyarı](evidence/frontend/new-panel/03-adres-uyarisi.png)

*Safe Browsing'in listelemediği taklit adres: model mesajı "Normal" buldu, adres kuralı riski yükseltti (`main` ad2e86a, 2026-12-27).*

**Sınır.** Kurum ve bahis markası listeleri elle tutulur. Listede olmayan bir kurumun taklidi yakalanmaz; listede eksik kalan gerçek bir adres de uyarı alabilir. Kuralların tamamı: [`analysis-flow.md`](analysis-flow.md#adres-kuralları).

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
3. Bir adres kuralı eşleştiyse puan, kuralın düzeyine göre en az orta ya da yüksek eşiğe çıkarılır (§6.1). Kurallar puanı hiçbir zaman düşürmez.
4. Puan orta eşiğin altındaysa seviye düşük, yüksek eşiğe ulaşmışsa yüksek, arasındaysa ortadır. Eşikler varsayılan olarak 40 ve 70'tir.

§6'daki denemede 2. kural görülür: sınıflandırıcı mesaja 5 puan verdi, zararlı bağlantı puanı 70'e çıkardı, seviye yüksek oldu ve guardian'a bildirim gitti. Bu deneme, gerçek model yerine kural tabanlı `stub` sınıflandırıcıyla yapıldı.

**Gerçek kipte aynı akış.** `MODEL_BACKEND=real` ve `SAFE_BROWSING_MODE=live` ile Google test adresli bir mesaj gateway üzerinden iki kez analiz edildi ([`10-live-analysis-steps.txt`](evidence/gateway/10-live-analysis-steps.txt)). İki yanıt da HTTP 200 döndü: `label: fraud`, `modelVersion: v1.0`, `riskScore: 100`, `riskLevel: high` ve `familyNotified: true`. `steps[]` beş adımı sırayla gösterdi:

| Adım | 1. analiz (ms) | 2. analiz (ms) |
|---|---|---|
| `classify` | 26 | 7 |
| `link_check` | 369 (`source: safe_browsing`) | 8 (`source: blacklist`) |
| `reported_number` | 3 | 2 |
| `persist` | 21 | 7 |
| `notify` | 27 | 15 |

İkinci analizde adres kara listede bulunduğu için Google'a gidilmedi; `link_check` süresinin düşmesi bundandır. Google test adresli bir mesajın tarayıcıdaki Teknik ayrıntı paneli §5.4'tedir; o görüntü 2026-12-27'de ayrı bir koşuda alındı.

## 8. Protokol karşılaştırması

Kişi 3'ün [ayrıntılı karşılaştırması](protocol-comparison.md), REST, SOAP ve gRPC'yi sözleşme, taşıma, hata, boyut ve ölçüm açısından inceler. Bu projede ön yüz gateway'e REST/JSON ile, gateway kurum benzetimine SOAP/XML ile ve ml-service'e gRPC/Protobuf ile ulaşır.

| Ölçüt | REST | SOAP | gRPC |
|---|---|---|---|
| Sözleşme ve taşıma | OpenAPI, HTTP/JSON | WSDL/XSD, HTTP/XML | `.proto`, HTTP/2 ve Protobuf |
| Hata | HTTP kodu ve `{code, message, details, requestId}` | SOAP Fault; gateway bunu REST hatasına eşler | gRPC durum kodu; gateway bunu REST hatasına eşler |
| Aynı örnek ihbar: istek / yanıt gövdesi | 300 / 92 bayt | 669 / 392 bayt | 220 / 52 bayt |

Boyutlar aynı örnek ihbarın yalnız gövdeleri üzerinden hesaplanmıştır; HTTP başlıkları ve ağ çerçeveleri dahil değildir. gRPC boyutu gerçek `ClassifyMessage` çağrısı değil, karşılaştırma için aynı ihbar alanlarıyla oluşturulmuş örnek bir Protobuf şemasıdır. Bu nedenle sayılar tek başına uçtan uca performans karşılaştırması değildir. Yöntem ve ham dosyalar [karşılaştırmanın §3'ündedir](protocol-comparison.md#3-ileti-boyutu-ölçümü).

Gecikmeler tek makinede, aynı Docker ağında, 5 ısınma ve 100 ardışık çağrıyla ölçülmüştür. Gerçek `v1.0` modeliyle (2026-12-26) REST analizinin ortalaması 15,18 ms (p95 20,73 ms), gRPC sınıflandırmanın 2,98 ms (p95 3,51 ms), SOAP `GetComplaintStatus` çağrısının 2,41 ms'dir (p95 3,21 ms). Ölçümde Safe Browsing `mock` kipindeydi; örnek bağlantı kara listede olduğu için dış API'ye gidilmedi. Çağrılar farklı işler yapar; bu değerler protokollerin eşdeğer iş yükünde hız sıralaması değildir. K1-08, aynı modelle ayrı bir koşuda 200 sıralı gRPC çağrısı için p50 2,4 ms ve p95 3,8 ms ölçtü. 20 paralel çağrıda hata görülmedi. [Gerçek model ölçüm kaydı](../services/ml-service/reports/demo-messages-v1.md#gecikme-docker-testsbenchpy) Ayrıntılar ve diğer sonuçlar [§4'tedir](protocol-comparison.md#4-gecikme-ölçümü).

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
| 6 katmanlı SOA tasarımı | §2'deki tablolar ve diyagramlar, [`soa-layers.md`](soa-layers.md); bir isteğin katmanlar boyunca beş servisteki izi: [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt) | Var; SOA4 slaytlarındaki tanımlarla karşılaştırıldı |
| gRPC ile iletişim | [grpcurl](evidence/grpc/03-classify-15-demo.txt), [ML logları](evidence/grpc/04-server-log.txt), [Gateway/ML eşleşmesi](evidence/grpc/05-gateway-real-model.txt) | Gerçek `v1.0` ile doğrulandı |
| SOAP ile iletişim | [Zarflar](evidence/soap/02-create-complaint.txt), [Fault](evidence/soap/05-fault-invalid-request.txt), [SoapUI koşusu](evidence/soap/11-soapui-testrunner.txt), [gateway üzerinden ihbar akışı](evidence/soap/17-gateway-complaint-flow.txt), [gerçek kipte ihbarın zarfları](evidence/frontend/new-panel/04-ihbar-soap-zarfi.png) | WSDL, SoapUI, Fault ve çalışan SOAP akışı doğrulandı |
| Node.js/Vue.js ile yazılmış API | [`auth-flow.txt`](evidence/gateway/05-auth/auth-flow.txt), [`error-mapping.md`](evidence/gateway/10-error-mapping/error-mapping.md), [canlı kip ekran görüntüsü](evidence/frontend/new-panel/01-analiz-sonucu.png), [tarayıcı ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) | Vue ön yüzü ve gerçek Express Gateway doğrulandı |
| En az bir hazır API | [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt), [`10-live-analysis-steps.txt`](evidence/gateway/10-live-analysis-steps.txt) | Canlı Google çağrısı (HTTP 200); gerçek `v1.0` ile yeniden doğrulandı |
| Mimariye uygun API | [`10-live-analysis-steps.txt`](evidence/gateway/10-live-analysis-steps.txt): `steps[]` ve `familyNotified`; [ORT-04 canlı ön yüz ve analiz kaydı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875271062): MongoDB kaydı ve bağımlılık kesintisi | Gerçek `v1.0` ve canlı Safe Browsing ile doğrulandı |

### 10.1 İster ↔ kanıt denetimi

2026-12-27'de her ister için raporda en az bir gerçek çağrı kanıtına atıf olduğu ve atıf yapılan dosyaların depoda bulunduğu denetlendi. Altı isterin altısında var. Kanıtın hangi kipte alındığı aşağıdadır; `stub` ya da `mock` ile alınan kanıtların gerçek kipteki karşılığı da gösterilmiştir.

| İster | Gerçek çağrı kanıtı | Kip | Not |
|---|---|---|---|
| 6 katmanlı SOA tasarımı | `request-tracing.txt` | `stub` model | Tasarım isteri; çağrı izi katman sınırlarını gösterir. Gerçek kipte iz: `05-gateway-real-model.txt` |
| gRPC ile iletişim | `03`, `04`, `05` (`evidence/grpc/`) | `real`, `v1.0` | – |
| SOAP ile iletişim | `02`–`06`, `11`–`16`, `17` (`evidence/soap/`) | SOAP yolunda sahte kip yok | `17` alınırken model `stub` idi; SOAP akışı modelden bağımsızdır. Gerçek kipte: `04-ihbar-soap-zarfi.png` (`evidence/frontend/new-panel/`) ve ORT-04 (#64) |
| Node.js/Vue.js ile yazılmış API | `01-analiz-sonucu.png` (`evidence/frontend/new-panel/`), Gateway ağ kaydı, `auth-flow.txt` | Ekran ve ağ kaydı: `real`, `live`, `VITE_USE_MOCKS=false` | – |
| En az bir hazır API | `01-live-match.txt`, `10-live-analysis-steps.txt` | `live` | `01` alınırken model `stub` idi; `10` aynı yolu `real` ile gösterir |
| Mimariye uygun API | `10-live-analysis-steps.txt` | `real`, `live` | – |

## 11. Sonuç ve sınırlar

Altı ders isteri, çalışan tek bir sistemde karşılandı. Sekiz konteyner altı katmana eşlendi. Gateway üç protokolü gerçek bir ihtiyaç için kullanıyor: Python'daki modele gRPC, kurum servisine SOAP, diğer servislere REST. Bağlantı denetimi Google Safe Browsing'e dayanıyor. `POST /api/v1/messages/analyze` akışı bu parçaların mimaride nerede durduğunu tek istekte gösteriyor.

Katmanları ayırmanın karşılığı, değişikliğin tek yerde kalmasıdır. Model yenilenirse sözleşme, ön yüz ve ihbar süreci aynı kalır. Google'ın yerine başka bir sağlayıcı gelirse yalnız link-check değişir. Yardımcı bir servis çökerse analiz yine tamamlanır (§9.1).

Bilinen sınırlar:

- Kurum servisi bir benzetimdir, gerçek bir kuruma ihbar gitmez.
- Model, testteki 24 dolandırıcılık mesajının 17'sini yakaladı (0,71). Hedef 0,85'ti (§3.3).
- Safe Browsing v4 kullanımdan kaldırılıyor ve ticari kullanıma kapalı (§6).
- Adres kurallarının kurum ve bahis listeleri elle tutuluyor (§6.1).
- Gateway tek kopya çalışıyor. Durursa ön yüz hiçbir servise ulaşamaz.
- Oturum belirteçleri tarayıcının `localStorage` alanında tutuluyor ([Kişi 5'in girdisi](report/soa-k5.md)).
- Süreler tek makinede ölçüldü; sistemin tamamına yük testi yapılmadı.

## Kaynakça

1. Karasoy, O., Ballı, S. (2022). Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods. *Arabian Journal for Science and Engineering*, 47(8), 9361–9377. <https://doi.org/10.1007/s13369-021-06187-1>
2. Google. Safe Browsing APIs (v4). <https://developers.google.com/safe-browsing/v4> (erişim: 27.12.2026)

## Ek A. Teslimden önce kalanlar

| İş | Kimden | Bağlı olduğu iş |
|---|---|---|
| §3'teki model metninin çapraz okuması | Kişi 1 | K1-12, ORT-06 |
| Gerçek kiplerle (`real`, `live`) son kanıt koşusu | Kişi 2 | ORT-05 (`v1.0-rc1`) |

Bu ek teslim sürümünde kaldırılır.

### ORT-07 demo girdisi

1. Demo öncesinde `GET /health` çıktısında `status: ok`, `modes.modelBackend: real`, `modes.safeBrowsingMode: live` ve beş servisin de `up` olduğunu doğrula. Ön yüzü `VITE_USE_MOCKS=false` ile derle. Tarayıcıda sahte kip uyarısının görünmediğini ve ağ sekmesinde isteklerin gateway'in `/api/v1` uçlarına gittiğini kaydet.
2. M-SAFE için [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt) dosyasındaki Google test adresli SMS'i, kanıttaki örnek gönderenle analiz et. İlk istekte bu URL için geçerli bir kara liste veya önbellek kaydı bulunmadığında `riskLevel: high`, `links[].verdict: malicious` ve `links[].source: safe_browsing` beklenir. Kayıt geçerliyken tekrarda `source: blacklist` beklenir. Teknik ayrıntıda `classify`, `link_check`, `reported_number`, `persist` ve `notify` adımlarını göster. Mesajın etiketi ve tetikleyicileri model çıktısına bağlıdır.
3. [K1-08 mesaj setindeki](../services/ml-service/reports/demo-messages-v1.md) aşağıdaki örnekleri belirtilen gönderenleriyle kullan. Seviyeler 40/70 eşiklerine dayanır. `k108-demo-09` metnindeki adres bozuk yazılmıştır (`hxxps`, `[.]`). #261'den beri gateway bu adresi de okur, link-check'e sorar ve uyarı ekler (`main` ad2e86a ile 2026-12-27'de denendi). `notify` yüksek riskte çalışır. [Beş mesajın #261 öncesindeki Gateway çıktısı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875136857)

| Mesaj | Beklenen etiket | riskLevel | links[].source | steps[].name |
|---|---|---|---|---|
| `k108-demo-01` | `normal` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-05` | `advertisement` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-09` | `fraud` | `high` | `safe_browsing` (`verdict: clean`, `warning` dolu); 30 dakika içinde tekrarda `cache` | `classify`, `link_check`, `reported_number`, `persist`, `notify` |
| `M-SAFE` | `fraud` (v1.0 koşusu) | `high` | İlk çağrı `safe_browsing`, tekrar `blacklist` | `classify`, `link_check`, `reported_number`, `persist`, `notify` |
