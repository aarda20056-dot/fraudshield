# Dolandırıcılık Kalkanı: Servis Odaklı Mimari

**SOA Proje Raporu**

| | |
|---|---|
| Ders | YZM 3219 Servis Odaklı Mimari |
| Öğretim elemanı | Doç. Dr. Müge Özçevik |
| Sunum tarihi | 28.12.2026 |
| Anlatılan sürüm | [`v1.0-rc2`](https://github.com/aarda20056-dot/fraudshield/tree/v1.0-rc2) (27.12.2026) |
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

| 6 katmanlı SOA tasarımı | gRPC ile iletişim | SOAP ile iletişim | Node.js/Vue.js ile yazılmış API | En az bir hazır API | Mimariye uygun API |
|---|---|---|---|---|---|
| [§2](#2-6-katmanlı-soa-tasarımı) | [§3](#3-grpc-ile-iletişim) | [§4](#4-soap-ile-iletişim) | [§5](#5-nodejsvuejs-ile-yazılmış-api) | [§6](#6-hazır-api-google-safe-browsing) | [§7](#7-mimariye-uygun-api) |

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

Ayrıntılı katman tablosu, diyagramların kaynakları ve dersin SOA4 slaytlarıyla karşılaştırma [`soa-layers.md`](soa-layers.md) dosyasındadır.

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

Gateway'in istemcileri (gRPC, SOAP, link-check, notification) ile ortak `packages/db-models` paketi 5. katmanda; model dosyası ve Compose tanımı 6. katmandadır.

### 2.4 Öne çıkan tasarım kararları

- **Seviye tek yerde hesaplanır.** ml-service yalnız 0-100 arası bir puan verir. Düşük, orta ya da yüksek kararını gateway verir, çünkü eşikler admin panelinden değişebilen bir iş kuralıdır. Eşik değişince modeli yeniden eğitmek gerekmez.
- **link-check ayrı bir servistir.** Kendi verisi ve dış bağımlılığı vardır; Google anahtarı yalnız orada durur. Servis çökerse analiz yine tamamlanır.
- **Bildirimleri tek servis yazar.** Alıcı, şablon, tekrar koruması ve yeniden deneme kuralları notification servisindedir. Gateway `notifications` koleksiyonunu yalnız okur; bunu veritabanı rolü de zorunlu kılar ([`nosql/authz.md`](nosql/authz.md)).

## 3. gRPC ile iletişim

Gateway, mesajı Python ile yazılmış ml-service'e gRPC ile sınıflandırtır.

- **Sözleşme:** [`classifier.proto`](../contracts/proto/classifier.proto), `fraudshield.v1.ClassifierService/ClassifyMessage`. Alanların tam listesi: [`grpc-contract.md`](grpc-contract.md).
- **İstek:** `message_id`, `text`, `sender`, `channel`.
- **Yanıt:** etiket (`normal`, `advertisement`, `fraud`), risk puanı, olasılıklar, tetikleyiciler ve model sürümü.
- **Sağlık denetimi:** standart `grpc.health.v1.Health/Check`.

**Açılış.** `MODEL_BACKEND=real` kipinde model dosyası ve MongoDB'deki etkin kalıplar açılışta bir kez yüklenir. Biri eksikse servis açılmaz, sessizce `stub` kipine de düşmez ([deneme](evidence/grpc/01-startup-without-patterns.txt)); gateway bu durumda 503 `ML_UNAVAILABLE` döner.

**Neden gRPC?** Servis Python'da, gateway Node.js'tedir. Tek `.proto` dosyası iki dilde de aynı alanları ve etiketleri kullandırır. Bu çağrı her analizde yapılır; HTTP/2 üzerinde ikili kodlama böyle sık bir iç çağrıya uygundur.

**Gateway istemcisi** ([`classifierClient.js`](../gateway/src/clients/classifierClient.js)) her çağrıya 2 saniye süre tanır ve iki arızayı birbirinden ayırır. Bağlantı hiç kurulamadıysa servis kapalıdır (503 `ML_UNAVAILABLE`). Bağlantı var ama yanıt gelmiyorsa servis yavaştır (504 `ML_TIMEOUT`). İki durumda da veritabanına kayıt yazılmaz.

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

### 3.1 Veri seti ve model

- **Veri:** Temel veri, TurkishSMSCollection'daki 4.751 Türkçe SMS'tir [[1]](#kaynakça); lisansı belirtilmediği için depoya konmadı. Bu sette yalnız "spam" ve "normal" ayrımı olduğu için Kişi 1 ve Kişi 3, 2.526 spam mesajını elle `normal`, `advertisement` ya da `fraud` olarak yeniden etiketledi. Haber ve şikâyet kaynaklarından 107 gerçek dolandırıcılık örneği toplandı; 98 sentetik örnek yalnız eğitimde kullanıldı. Toplam 5.018 mesajın 2.289'u normal, 2.474'ü reklam, 255'i dolandırıcılıktır ([`dataset.md`](dataset.md)).
- **Etiketleme uyumu:** İki bağımsız ölçümde yüzde uyum %81,1 ve %92,0, Cohen kappa 0,067 ve −0,026 çıktı; 0,70'lik kappa hedefi tutmadı. Mesajların çoğu tek sınıfta olduğu için kappa sıfıra yaklaşır. Bu dengesizliği düzelten PABAK 0,72 ve 0,88'dir ([`labeling-summary.md`](../services/ml-service/reports/labeling-summary.md)).
- **Model:** TF-IDF ve Logistic Regression. Küçük ve dengesiz veriyle hızlı eğitilir, hangi kelimelerin `fraud` kararını etkilediği okunabilir. Docker'da 200 sıralı istekte p95 3,8 ms ölçüldü.

Model `v1.0`'ın test bölmesindeki (740 mesaj) sonucu ([`metrics-v1.json`](../services/ml-service/reports/metrics-v1.json)):

| Sınıf | Kesinlik | Duyarlılık | F1 | Mesaj |
|---|---|---|---|---|
| `normal` | 0,99 | 0,99 | 0,99 | 345 |
| `advertisement` | 0,98 | 0,98 | 0,98 | 371 |
| `fraud` | 0,77 | 0,71 | 0,74 | 24 |

Macro-F1 0,905 ile hedefi (en az 0,85) tuttu. `fraud` duyarlılığı 0,71'de (24 örneğin 17'si) kaldı ve 0,85 hedefini tutmadı; kaçan yedi mesajın altısı reklam sayıldı ([hata analizi](../services/ml-service/reports/error-analysis.md)). Kural tabanlı ilk sürüm aynı testte macro-F1 0,63 ve `fraud` duyarlılığı 0,08 almıştı.

### 3.2 Risk puanı ve tetikleyiciler

```text
risk_score = min(100, round(100 × P(fraud) + bonus))
bonus      = 20 × min(1, eşleşen kalıpların ağırlık toplamı)
```

6 kategoride 70 etkin kalıp vardır: aciliyet, bilgi isteme, ödül, kurum taklidi, şüpheli bağlantı ve para transferi. Eşleşen kalıplar metindeki karşılıkları ve kodlarıyla döner, ön yüz bunları vurgular. Doğrulama bölmesinde 40 eşiği 24 dolandırıcılık mesajının 19'unu, 70 eşiği 18'ini yakaladı; yanlış alarm 716 mesajda sırasıyla 4 ve 1'dir ([risk eşikleri](../services/ml-service/reports/risk-thresholds.md)).

Yöneticinin onayladığı kullanıcı geri bildirimleri yeniden eğitime girer. Yeni sürüm, testte eskisinden belirgin kötü değilse etkin yapılır; denemede `v1.1` bu kuralı geçemedi ve `v1.0` etkin kaldı.

### 3.3 Modelin sınırları

- Testte yalnız 24 `fraud` örneği var; tek bir mesaj duyarlılığı yaklaşık 4 puan değiştirir. Eğitimdeki `fraud` örneklerinin yaklaşık yarısı sentetiktir.
- Temel veri 2021'den geliyor. Bugün yaygın olan kargo, HGS ve icra dolandırıcılıkları elle eklendi, ama sayıları az.
- Model bazı gerçek banka bildirimlerini dolandırıcılık sayıyor. Bağlantı içeren kısa ve zararsız bir mesaj da orta risk alabiliyor ([son koşu notları](evidence/final-run/README.md#bilinmesi-gerekenler)).

## 4. SOAP ile iletişim

İhbar, `complaint-soap` servisine SOAP 1.1 ile iletilir. Önce WSDL yazıldı; servis ve gateway istemcisi aynı [`complaint.wsdl`](../contracts/wsdl/complaint.wsdl) dosyasından çalışır.

| Operasyon | Ne yapar | Dönen alanlar |
|---|---|---|
| `CreateComplaint` | İhbarı kaydeder | `complaintNo`, `status`, `receivedAt` |
| `GetComplaintStatus` | İhbarın son durumunu verir | `status`, `updatedAt` |

**Neden SOAP?** Benzetim, WSDL ile tanımlı bir kurum servisini örnek alır. WSDL operasyonları ve hata sözleşmesini makinenin okuyabileceği biçimde verir. SoapUI da doğrudan bu sözleşmeyle çalışır.

**Hatalar.** İki operasyonun hataları HTTP 500 ile `ComplaintFault {code, message}` olarak döner. Kodlar `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` ve `INTERNAL_ERROR`'dur. WSDL'de hiç tanımlı olmayan bir işlem adını ise SOAP kütüphanesi kendi hata metniyle ve yine HTTP 500 ile reddeder. Gateway zarfı WSDL'den ürettiği için bu duruma düşmez. `category` alanı eksik gönderilen gerçek bir isteğin yanıtı (okunması için satırlara bölündü, [ham kayıt](evidence/soap/05-fault-invalid-request.txt)):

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

**SoapUI.** 5 test durumu, 9 adım ve 39 doğrulama hatasız geçti ([çıktı](evidence/soap/11-soapui-testrunner.txt), [ekran](evidence/soap/14-soapui-create.png)). WSDL, iki operasyonun zarfları, tekrar denemesi ve Fault kayıtları [`evidence/soap/`](evidence/soap/README.md) klasöründe, servisin iç tasarımı [`report/soa-k3.md`](report/soa-k3.md) dosyasındadır.

**Uçtan uca kanıt.** Gerçek model ve canlı Safe Browsing ile, tarayıcıdan açılan bir ihbar kuruma iletildi (`received`), sonraki eşitleme turunda `in_review` oldu ve kullanıcıya bildirim gitti ([akış kaydı](evidence/e2e/06-tarayici-akisi-real-live.txt), 2026-12-27). İstek kimliğinin gateway, SOAP ve bildirim loglarında eşleştiği ayrı bir koşuda gösterildi ([log kaydı](evidence/soap/17-gateway-complaint-flow.txt)). Kullanıcı zarfları ihbar ayrıntısı sayfasında görür:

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
| Hız sınırı | Aynı adres ve e-postayla 15 dakikada 10 giriş denemesi, kullanıcı başına dakikada 30 analiz; aşılırsa 429 döner |

Roller veritabanından okunamazsa istek geçirilmez, 503 döner. Başkasının kaydında 403 yerine 404 dönmesi, kaydın var olduğunu da gizler. İzinlerin tam listesi: [`api-conventions.md`](api-conventions.md) §4.

### 5.3 Aile ve bildirim

Korunan kişi bir aile grubu kurar ve yakınını e-postayla davet eder. Yakını e-postadaki bağlantıyla daveti kabul edince `guardian` olur. Korunan kişinin analizlerinden biri yüksek riskli çıkarsa guardian'a haber gider.

Bildirimi ayrı bir Node.js servisi gönderir. Üç olay kabul eder: `HIGH_RISK_DETECTED`, `FAMILY_INVITE`, `COMPLAINT_STATUS_CHANGED`.

- Alıcıyı servis bulur, çağıran taraf belirlemez.
- Uygulama içi ve e-posta kanalları kullanıcının tercihine göre seçilir. Davet e-postası tercihe bakılmadan gider.
- Aynı olay ikinci kez gelirse yeni kayıt açılmaz.
- E-posta gönderilemezse en çok üç kez denenir.
- Şüpheli mesajın metni ve bağlantısı bildirime yazılmaz.

Guardian uyarıyı hem bildirimlerinde (`GET /notifications`) hem de Ailem ekranında (`GET /family-alerts`) görür:

![Guardian hesabında yakınının yüksek riskli mesaj uyarısı](screenshots/15-family-alerts.png)

*Guardian'ın Ailem ekranı: uyarıda risk puanı ve etiket var. Korunan kişi izin vermediği için mesajın metni görünmüyor (`v1.0-rc1`, gerçek model ve canlı Safe Browsing, 2026-12-27).*

Ayrıntılar: [`report/soa-k3.md`](report/soa-k3.md) §2 ve §3.

### 5.4 Ön yüz

Ön yüz Vue 3, Vuetify, Pinia ve Vue Router ile yazıldı; kullanıcı, aile üyesi ve yönetici ekranlarını sunar. HTTP çağrıları yalnız gateway'e gider, iş kuralları gateway ve ilgili servislerdedir. Ekranlar ve uç eşlemeleri: [Kişi 5'in girdisi](report/soa-k5.md) ve [`frontend/screens.md`](frontend/screens.md) §1.

**Oturum ve güvenlik.** Erişim belirtecinin süresi dolunca aynı anda gelen 401 yanıtları tek bir `POST /auth/refresh` çağrısını paylaşır; yenileme belirteci de geçersizse oturum temizlenir ve giriş ekranı "Oturumunuz sona erdi" iletisiyle açılır. `/admin/*` rotaları `user` rolüne `/403` ekranını gösterir. Kullanıcıdan ya da modelden gelen metin HTML olarak işlenmez; zararlı ve `unknown` bağlantılar tıklanamaz düz metin olarak gösterilir.

**Kip göstergesi ve hata dili.** Üst çubuktaki gösterge, ön yüz `VITE_USE_MOCKS=true` ile derlendiyse ya da `GET /health` yanıtında `stub` veya `mock` görürse "Sahte kip etkin" uyarısı verir. Gerçek kiplerde ve bütün servisler ayaktayken "Canlı kip" yazar. Gateway'in `{code, message, details, requestId}` hataları koda göre Türkçe metne çevrilir ve destek için `requestId` ile gösterilir.

**Canlı ön yüz kanıtı.** Mesaj, Google'ın zararlı sayılan test adresini taşır.

| Analiz sonucu | Teknik ayrıntı paneli |
|---|---|
| ![Mesaj Kontrol ekranında yüksek riskli sonuç](evidence/frontend/new-panel/01-analiz-sonucu.png) | ![Aynı analizin Teknik ayrıntı paneli](evidence/frontend/new-panel/02-teknik-ayrinti.png) |

*Solda puan, tetikleyici, bağlantı sonucu ve "Canlı kip" göstergesi; sağda aynı analizin beş adımı ve süreleri (gerçek model, canlı Safe Browsing, `main` ad2e86a, 2026-12-27).*

**Sözleşme denetimi.** Bütün ekranlar gerçek servislerle tarayıcıda dolaşıldı ve alınan her yanıt `gateway.yaml` şemasıyla karşılaştırıldı (`v1.0-rc1`, 2026-12-27). Sözleşmedeki 35 ucun 35'i çağrıldı; alan farkı, service worker'dan (sahte kipten) gelen yanıt ve yakalanmamış sayfa hatası çıkmadı ([sonuç](frontend/integration-diff.md), [ham çıktı](frontend/evidence/k5-08-integration.txt)). Öteki ekranlar: [`screenshots/`](screenshots/README.md).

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

Son satırda kural en az 40 ister; 75 puanı model verdi. Panelin bu uyarıyı nasıl gösterdiği [ekran görüntüsündedir](evidence/frontend/new-panel/03-adres-uyarisi.png). Kurum ve bahis markası listeleri elle tutulur; listede olmayan bir kurumun taklidi yakalanmaz. Kuralların tamamı: [`analysis-flow.md`](analysis-flow.md#adres-kuralları).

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

**Gerçek kipte aynı akış.** `MODEL_BACKEND=real` ve `SAFE_BROWSING_MODE=live` ile Google test adresli bir mesaj gateway üzerinden iki kez analiz edildi ([`10-live-analysis-steps.txt`](evidence/gateway/10-live-analysis-steps.txt)). İki yanıt da HTTP 200 döndü: `label: fraud`, `modelVersion: v1.0`, `riskScore: 100`, `riskLevel: high` ve `familyNotified: true`. `steps[]` beş adımı sırayla gösterdi:

| Adım | 1. analiz (ms) | 2. analiz (ms) |
|---|---|---|
| `classify` | 26 | 7 |
| `link_check` | 369 (`source: safe_browsing`) | 8 (`source: blacklist`) |
| `reported_number` | 3 | 2 |
| `persist` | 21 | 7 |
| `notify` | 27 | 15 |

İkinci analizde adres kara listede bulunduğu için Google'a gidilmedi; `link_check` süresi bu yüzden düştü.

## 8. Protokol karşılaştırması

Ön yüz gateway'e REST ile, gateway kurum benzetimine SOAP ile ve ml-service'e gRPC ile ulaşır. Ayrıntılı karşılaştırma: [`protocol-comparison.md`](protocol-comparison.md).

| Ölçüt | REST | SOAP | gRPC |
|---|---|---|---|
| Sözleşme ve taşıma | OpenAPI, HTTP/JSON | WSDL/XSD, HTTP/XML | `.proto`, HTTP/2 ve Protobuf |
| Hata | HTTP kodu ve `{code, message, details, requestId}` | SOAP Fault; gateway bunu REST hatasına eşler | gRPC durum kodu; gateway bunu REST hatasına eşler |
| Aynı örnek ihbar: istek / yanıt gövdesi | 300 / 92 bayt | 669 / 392 bayt | 220 / 52 bayt |
| Ölçülen çağrı: ortalama / p95 | Analizin tamamı: 15,18 / 20,73 ms | `GetComplaintStatus`: 2,41 / 3,21 ms | `ClassifyMessage`: 2,98 / 3,51 ms |

Boyutlar yalnız gövdelerdir; gRPC değeri, aynı ihbar alanlarıyla hazırlanmış örnek bir Protobuf şemasından hesaplandı ([yöntem](protocol-comparison.md#3-ileti-boyutu-ölçümü)). Süreler tek makinede, gerçek `v1.0` modeli ve `mock` Safe Browsing ile 100 ardışık çağrıda ölçüldü ([ölçüm](protocol-comparison.md#4-gecikme-ölçümü)). Çağrılar farklı işler yaptığı için bu süreler protokollerin hız sıralaması değildir.

## 9. Hata davranışı ve izlenebilirlik

### 9.1 Bir servis çökünce ne olur?

Aşağıdaki durumlar gerçek model ve canlı Safe Browsing ile, servisler durdurularak ya da dondurularak denendi ([kayıt](evidence/gateway/10-error-mapping/error-mapping-real.md)). `ComplaintFault` satırı taklit SOAP istemcisi kullanan bir gateway testiyle doğrulandı ([PR #186](https://github.com/aarda20056-dot/fraudshield/pull/186)).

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

Altı isterin her biri için çalışan sistemden alınmış kanıt vardır. Modelin ya da Safe Browsing'in sahte kipte (`stub`, `mock`) olduğu kayıtlar belirtilmiştir.

| İster | Kanıt | Alındığı kip |
|---|---|---|
| 6 katmanlı SOA tasarımı | §2, [`soa-layers.md`](soa-layers.md); bir isteğin beş servisteki [izi](evidence/gateway/11-request-tracing/request-tracing.txt) | İz `stub` modelle alındı; gerçek modelle gateway ve ml-service izi: [kayıt](evidence/grpc/05-gateway-real-model.txt) |
| gRPC ile iletişim | [`grpcurl` çağrıları](evidence/grpc/03-classify-15-demo.txt), [ml-service logu](evidence/grpc/04-server-log.txt), [gateway ile eşleşen `message_id`](evidence/grpc/05-gateway-real-model.txt), [demo makinesi](evidence/grpc/09-demo-machine-real-live.txt) | Gerçek model `v1.0` |
| SOAP ile iletişim | [Zarflar](evidence/soap/02-create-complaint.txt), [Fault](evidence/soap/05-fault-invalid-request.txt), [SoapUI](evidence/soap/11-soapui-testrunner.txt), [log eşleşmesi](evidence/soap/17-gateway-complaint-flow.txt), [tarayıcıdan ihbar](evidence/e2e/06-tarayici-akisi-real-live.txt) | SOAP yolunda sahte kip yok. Log eşleşmesinde model `stub`, tarayıcı akışında gerçek |
| Node.js/Vue.js ile yazılmış API | [Oturum akışı](evidence/gateway/05-auth/auth-flow.txt), [35 ucun sözleşme denetimi](frontend/integration-diff.md), [ekran](evidence/frontend/new-panel/01-analiz-sonucu.png) | Denetim ve ekran: gerçek model, canlı Safe Browsing |
| En az bir hazır API | [İlk canlı eşleşme](evidence/safe-browsing/01-live-match.txt), [gerçek modelle tekrar](evidence/gateway/10-live-analysis-steps.txt) | Canlı Safe Browsing; ilk kayıtta model `stub` |
| Mimariye uygun API | [`steps[]` kaydı](evidence/gateway/10-live-analysis-steps.txt), [tarayıcı akışının MongoDB kayıtları](evidence/e2e/06-tarayici-akisi-real-live.txt) | Gerçek model, canlı Safe Browsing |

### 10.1 Testler

`v1.0-rc2` etiketinde otomatik testlerin hepsi geçti ([CI koşusu](https://github.com/aarda20056-dot/fraudshield/actions/runs/52140030356)): gateway 613, ml-service 215, ön yüz 63, `db-models` 63, notification 38, complaint-soap 26, link-check 25, sözleşme 14 ve uçtan uca 13. ml-service'in 49 testi CI'da atlanır; bunlar depoda bulunmayan model dosyasını ya da Docker'da bir MongoDB'yi gerektirir. İkisinin de bulunduğu makinede takım 261 testle geçti ([son koşu](evidence/final-run/README.md)).

CI'daki uçtan uca testler `stub` ve `mock` kipindedir. Aynı 13 test, `v1.0-rc1`'in temiz kurulumunda gerçek model ve canlı Safe Browsing ile de geçti ([kurulum kaydı](https://github.com/aarda20056-dot/fraudshield/issues/65#issuecomment-8124238367)). `v1.0-rc2`'nin kodu ondan yalnız ön yüzdeki oturum iletisiyle ayrılır (§5.4).

## 11. Sonuç ve sınırlar

Altı ders isteri, çalışan tek bir sistemde karşılandı. Gateway üç protokolü gerçek bir ihtiyaç için kullanıyor: Python'daki modele gRPC, kurum servisine SOAP, diğer servislere REST. `POST /api/v1/messages/analyze` akışı bütün parçaların mimarideki yerini tek istekte gösteriyor.

Katmanları ayırınca değişiklik tek yerde kalıyor. Model yenilenirse sözleşme ve ön yüz aynı kalır; Google'ın yerine başka bir sağlayıcı gelirse yalnız link-check değişir.

Bilinen sınırlar:

- Kurum servisi bir benzetimdir, gerçek bir kuruma ihbar gitmez.
- Model, testteki 24 dolandırıcılık mesajının 17'sini yakaladı (0,71). Hedef 0,85'ti (§3.1).
- Safe Browsing v4 kullanımdan kaldırılıyor ve ticari kullanıma kapalı (§6).
- Adres kurallarının kurum ve bahis listeleri elle tutuluyor (§6.1).
- Gateway tek kopya çalışıyor. Durursa ön yüz hiçbir servise ulaşamaz.
- Oturum belirteçleri tarayıcının `localStorage` alanında tutuluyor ([Kişi 5'in girdisi](report/soa-k5.md)).
- Süreler tek makinede ölçüldü; sistemin tamamına yük testi yapılmadı.
- Son çapraz testlerde bulunan bazı küçük hatalar bu sürümde duruyor. Örneğin yalnız boşluktan oluşan bir adla kayıt 400 yerine 500 döndürüyor. Tam liste: [`README.md`](../README.md#bilinen-sorunlar-ve-kısıtlar).

## Kaynakça

1. Karasoy, O., Ballı, S. (2022). Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods. *Arabian Journal for Science and Engineering*, 47(8), 9361–9377. <https://doi.org/10.1007/s13369-021-06187-1>
2. Google. Safe Browsing APIs (v4). <https://developers.google.com/safe-browsing/v4> (27.12.2026)
