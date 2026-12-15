# SOA raporu: Kişi 3 bölümleri (K3-12)

Kart: K3-12 (#36). Yazan Kişi 3; SOA raporunu Kişi 2 derler (K2-12, `docs/soa-report.md`). Bu dosya rapora taşınacak dört bölümü içerir: complaint-soap, notification servisi, family akışı, gateway SOAP istemcisi ve durum eşitleme işi.

Katman adları hocanın kesin adlarıdır ([`decisions.md`](../decisions.md) §13.1, [`soa-layers.md`](../soa-layers.md) §1). Her iddianın yanında kaynak dosya yazılıdır.

**Ana dalda henüz olmayanlar.** Bu belge `main` dalındaki koda göre yazıldı. Şu parçalar açık PR'larla gelir ve metinde yerinde belirtilir:

| PR | Getirdiği | Bu belgedeki etkisi |
|---|---|---|
| #137 (K2-09) | Gateway complaints modülünün gerçek akışı: `POST /complaints` → SOAP `CreateComplaint`, `complaints` kaydı, `failed` ve yeniden deneme | `main`'de `POST /complaints` hâlâ sahte yanıt döner (`gateway/src/modules/complaints/handlers.js`). §4'teki eşitleme işi `main`'de vardır ama ihbarı açan uç #137 ile gerçek olur |
| #154 (K3-09) | Gateway notifications modülü (`GET /notifications`, okundu uçlarının iletilmesi) ve gerçek `GET /family-alerts` | `main`'de iki uç da sahte yanıt döner |
| #156 (K3-10) | `docs/evidence/soap/` kanıt paketi (ham zarflar, Fault'lar, SoapUI koşusu, loglar) | Kanıt yolları bu PR birleşince geçerli olur |
| #161 (K2-10) | Gateway `/health` içinde `services.linkCheck`, `services.notification` ve `modes.safeBrowsingMode` | `main`'de bu üç alan `null` döner (`gateway/src/routes/health.js`) |

## 1. complaint-soap: kurum ihbar servisi (ComplaintService)

### 1.1 Katmandaki yeri

| Katman | Bu serviste karşılığı | Kaynak |
|---|---|---|
| 3. İş hizmeti | `ComplaintService` SOAP arayüzü: `CreateComplaint`, `GetComplaintStatus` | [`soa-layers.md`](../soa-layers.md) §2 tablosu, `complaint-soap` satırı |
| 5. Bileşen gerçekleme | Servis kodu: `services/complaint-soap/src/` | aynı satır |
| 6. Operasyonel bileşenler | Kurum sistemi benzetimi ve `institution_complaints` koleksiyonu | aynı satır; [`decisions.md`](../decisions.md) §13.1 |

Servis gerçek bir kuruma bağlı değildir. Hocanın cevabına göre SOAP servisini ekibin simüle etmesi kabul edilir ([`instructor-answers.md`](../instructor-answers.md), açık soru 3). Benzetim yalnızca kurumun iç işleyişindedir. Sözleşme, SOAP zarfı ve HTTP taşıması gerçektir (`contracts/wsdl/complaint.wsdl`, `wsdl:documentation`).

### 1.2 WSDL: sözleşme önce yazıldı

Sözleşme [`contracts/wsdl/complaint.wsdl`](../../contracts/wsdl/complaint.wsdl) dosyasıdır. Önce WSDL yazıldı (K3-01), servis ve istemci bu dosyadan çalışır:

- Servis WSDL'yi `WSDL_PATH` ile okur ve `GET /complaint?wsdl` adresinde yayımlar (`services/complaint-soap/src/config.js`).
- Gateway istemcisi aynı dosyadan `soap.createClientAsync` ile üretilir (`gateway/src/clients/complaintSoapClient.js`).
- SoapUI projesi WSDL'yi çalışan servisten içe aktarır (`services/complaint-soap/soapui/complaint-soapui-project.xml`).

| Öğe | Değer | Kaynak |
|---|---|---|
| Biçem | SOAP 1.1, document/literal wrapped | WSDL `soap:binding style="document"`, `soap:body use="literal"` |
| Ad alanı | `urn:fraudshield:complaint:v1` | WSDL `targetNamespace`; `decisions.md` §13.5 |
| Servis / port | `ComplaintService` / `ComplaintPort` | WSDL `wsdl:service` |
| Bağlama / port tipi | `ComplaintSoapBinding` / `ComplaintPortType` | WSDL |
| Adres | `POST /complaint` (port 8001); WSDL `GET /complaint?wsdl` | `services/complaint-soap/README.md` |
| SOAPAction | `urn:fraudshield:complaint:v1/<operasyon>` | WSDL `soap:operation`; `decisions.md` §13.7 |

**Operasyonlar** ([`decisions.md`](../decisions.md) §5):

| Operasyon | İstek alanları | Yanıt alanları | Olası Fault kodları |
|---|---|---|---|
| `CreateComplaint` | `clientReferenceNo`, `reportedNumber`, `messageText`, `category`, `reporterId` | `complaintNo`, `status`, `receivedAt` | `INVALID_REQUEST`, `INTERNAL_ERROR` |
| `GetComplaintStatus` | `complaintNo` | `status`, `updatedAt` | `COMPLAINT_NOT_FOUND`, `INVALID_REQUEST`, `INTERNAL_ERROR` |

Sarmalayıcı öğe adları operasyon adlarıyla aynıdır (`CreateComplaint`, `CreateComplaintResponse`). `CreateComplaintRequest` adlı öğe yoktur (`decisions.md` §13.7).

**Alan kısıtları** WSDL'deki XSD tiplerindedir. Servis aynı kuralları `src/validation.js` ile kendisi denetler, çünkü `soap` paketi sunucu tarafında XSD doğrulaması yapmaz (`services/complaint-soap/README.md`, "soap paketiyle ilgili bulgular"). `clientReferenceNo` (`[a-f0-9]{24}`) ve `category` (`[a-z0-9]+(-[a-z0-9]+)*`) desenleri üç yerde aynıdır: WSDL, servis doğrulaması ve Kişi 4'ün `$jsonSchema` doğrulayıcısı (`db/init/01-collections.js`; karar #96, `decisions.md` §13.7).

**Durumlar** WSDL'deki `ComplaintStatus` tipidir: `RECEIVED`, `IN_REVIEW`, `RESOLVED`, `REJECTED`.

### 1.3 ComplaintFault

Bütün hatalar tek yardımcıdan geçer: `services/complaint-soap/src/fault.js`. Her Fault `detail` altında WSDL'deki `ComplaintFault {code, message}` öğesini taşır.

| `code` | SOAP 1.1 `faultcode` | Ne zaman | Kaynak |
|---|---|---|---|
| `INVALID_REQUEST` | `soap:Client` | Eksik ya da kısıta uymayan alan; biçimi bozuk `complaintNo` | `src/service.js`, `src/fault.js` |
| `COMPLAINT_NOT_FOUND` | `soap:Client` | `GetComplaintStatus` için kayıt yok | `src/service.js` |
| `INTERNAL_ERROR` | `soap:Server` | Beklenmeyen her hata, MongoDB kesintisi dahil; iç ayrıntı yanıta girmez, yalnız loga yazılır | `src/service.js` (`operation` sarmalayıcısı) |

- Fault taşıyan yanıt HTTP 500 ile döner (SOAP 1.1 kuralı). `soap` paketi `statusCode` verilmezse 200 döndürdüğü için `fault.js` her Fault'a `statusCode: 500` koyar.
- Paket `detail` altındaki öğeyi ad alanı olmadan yazdığı için `fault.js` `ComplaintFault` öğesine `xmlns="urn:fraudshield:complaint:v1"` özniteliğini kendisi ekler.

Örnek Fault zarfı: [`docs/soap-examples.md`](../soap-examples.md) §3. Canlı Fault zarfları PR #156 ile `docs/evidence/soap/` altına gelir.

### 1.4 clientReferenceNo ile tekrar koruması (idempotency)

`clientReferenceNo`, ihbar edilen mesajın gateway'deki kimliğidir (`messages._id`, 24 karakterlik küçük harfli onaltılık metin; `decisions.md` §13.7, `soap-examples.md` §6).

Kural WSDL'de yazılıdır: aynı `clientReferenceNo` ile gelen ikinci `CreateComplaint` yeni kayıt açmaz, ilk kaydın `complaintNo`, `status` ve `receivedAt` değerlerini döndürür. Böylece çağıran taraf yanıtını alamadığı bir isteği aynı referansla güvenle yeniden deneyebilir.

Uygulama (`services/complaint-soap/src/service.js`, `createComplaint`):

1. Servis belgeyi doğrudan `insertOne` ile yazmayı dener.
2. `clientReferenceNo_1` benzersiz indeksi ikinci belgeyi reddeder (MongoDB hata kodu 11000).
3. Servis çakışan alanı `duplicateKeyField` ile bulur (`src/repository.js`). Alan `clientReferenceNo` ise var olan kaydı okuyup onu döndürür. Alan `complaintNo` ise yeni numara üretip yeniden dener (en çok 5 deneme).

Önce okuyup sonra yazmak yerine benzersiz indekse dayanıldığı için eşzamanlı iki istekte de tek belge kalır. Entegrasyon testi aynı referansla eşzamanlı 10 istek gönderir (`services/complaint-soap/test/mongo.integration.test.js`; README "Entegrasyon testleri").

Gateway tarafında bu kural `failed` ihbarın yeniden denenmesini sağlar: `failed` kayıt aynı `clientReferenceNo` ile yeniden gönderilir, kurumda ikinci kayıt açılmaz (`decisions.md` §13.3). Bu akış PR #137 ile gelir.

### 1.5 complaintNo üretimi

Biçim `CMP-<UTC yılı>-<8 karakter>`, karakterler A-Z ve 0-9 (`services/complaint-soap/src/complaint-no.js`). Numara belge sayılarak verilmez, çünkü eşzamanlı isteklerde aynı numara çıkabilir. Numara `crypto.randomInt` ile rastgele üretilir, benzersizliği `complaintNo_1` indeksi korur.

### 1.6 Durum zamanlayıcısı ve elle ilerletme

Kurum tarafında ihbarı inceleyen kimse yoktur. Bu yüzden durum bir zamanlayıcıyla ilerler (`services/complaint-soap/src/scheduler.js`, `src/status.js`):

```mermaid
stateDiagram-v2
  [*] --> RECEIVED: CreateComplaint
  RECEIVED --> IN_REVIEW: zamanlayıcı ya da elle
  IN_REVIEW --> RESOLVED: zamanlayıcı ya da elle
  RECEIVED --> REJECTED: yalnız elle
  IN_REVIEW --> REJECTED: yalnız elle
  RESOLVED --> [*]
  REJECTED --> [*]
```

- **Zamanlayıcı.** `STATUS_STEP_SECONDS` (varsayılan 60, `src/config.js`) süresince aynı durumda kalan kayıt bir adım ilerler. Kontrol aralığı adımın yarısıdır, en az 1 sn, en çok 10 sn (`tickMs`). Bir turda önce `IN_REVIEW → RESOLVED`, sonra `RECEIVED → IN_REVIEW` çalışır; yeni `updatedAt` sınırdan sonra kaldığı için aynı kayıt bir turda iki adım atlamaz (`src/repository.js`, `advanceDue`).
- **Elle ilerletme.** `services/complaint-soap/scripts/advance-status.js <complaintNo> [DURUM]`. Durum verilmezse bir sonraki adıma geçer. `REJECTED` yalnızca bu betikle verilir. Geri gidiş ve son durumdan değişiklik reddedilir, çıkış kodu 1 olur (`planTransition`). Betik kaydı yalnızca okuduğu durumdaysa günceller (`setStatus`, `{complaintNo, status: from}` süzgeci); araya zamanlayıcı girerse onun yazdığını ezmez.

Demoda ve provada beklemeden göstermek için betik kullanılır, `STATUS_STEP_SECONDS` 60'ta kalır (K3-12 kartı; komut [`docs/demo/k3-demo.md`](../demo/k3-demo.md)).

### 1.7 Veri katmanı ve kurum sınırı

complaint-soap kurumu dış bir sistem olarak temsil eder (`decisions.md` §13.7, karar #95):

- Yalnızca `institution_complaints` koleksiyonunu kullanır, `complaints` koleksiyonuna dokunmaz.
- Kendi veritabanı kullanıcısıyla (`complaint_soap_rw`) bağlanır.
- `packages/db-models` paketini kullanmaz. Koleksiyona erişen tek dosya `src/repository.js`'dir (resmî `mongodb` sürücüsü).
- Belge kuralı yine Kişi 4'ün doğrulayıcısı ve indeksleridir (`db/init/01-collections.js`).

Gateway ile kurum arasındaki tek bağ SOAP çağrısıdır. Gateway `institution_complaints` koleksiyonunu okumaz, kurum da `complaints` koleksiyonunu okumaz.

### 1.8 §13 kararlarından bu servise düşenler

| Karar | İçerik | Yer |
|---|---|---|
| §13.1 | ComplaintService 3. İş hizmeti; kurum sistemi 6. Operasyonel bileşenler | `decisions.md` |
| §13.3 | `complaintNo` biçimi; `STATUS_STEP_SECONDS` varsayılan 60; elle ilerletme betiği; `failed` kaydın aynı `clientReferenceNo` ile yeniden denenmesi; `rawSoapEnvelope {request, response}` | `decisions.md` |
| §13.5 | SOAP hata eşlemesi (Fault → 502 + `failed`, zaman aşımı → 504 + `failed`, servis kapalı → 502 `COMPLAINT_SERVICE_UNAVAILABLE` + `failed`); ad alanı; betiğin yolu; alan adı `rawSoapEnvelope` | `decisions.md` |
| §13.6 | `X-Request-Id` gateway'den complaint-soap'a taşınır ve loglanır; SOAP kanıtı bu eşleşmeye dayanır | `decisions.md` |
| §13.7 | Fault kodları ve `faultcode` eşlemesi, HTTP 500; sarmalayıcı öğe adları; SOAPAction; `clientReferenceNo` ve `category` desenleri; kurumun kendi veri katmanı | `decisions.md` |

### 1.9 Loglar ve izlenebilirlik

Her operasyon pino ile JSON satırı olarak `requestId` (gateway'in `X-Request-Id` başlığı), `operation` ve ilgili anahtarla (`clientReferenceNo` ya da `complaintNo`) loglanır (`src/service.js`). Mesaj metni `info` düzeyinde loglanmaz. `debug` düzeyindeki ham zarflarda `messageText` ilk 40 karakterle kısaltılır (`services/complaint-soap/README.md`, "Loglar").

### 1.10 Testler ve kanıt

| Ne | Komut ya da yol | Kaynak |
|---|---|---|
| Birim testleri (gerçek HTTP ve WSDL istemcisi, bellekteki depo) | `npm test -w services/complaint-soap` | README: 21 test |
| Entegrasyon testleri (gerçek MongoDB) | `npm run test:integration` (`TEST_MONGO_URI` ile) | README: 5 test |
| SoapUI projesi | `services/complaint-soap/soapui/complaint-soapui-project.xml` | README "SoapUI" |
| Örnek zarflar | [`docs/soap-examples.md`](../soap-examples.md) | `soap` paketinin ürettiği zarflar, yalnızca girintilendi |
| Canlı kanıt paketi | `docs/evidence/soap/` | PR #156 ile gelir |

## 2. notification servisi

### 2.1 Katmandaki yeri

| Katman | Karşılığı | Kaynak |
|---|---|---|
| 4. Altyapı hizmetleri | Notification gönderimi: `POST /internal/notifications` ve iki okundu ucu | [`soa-layers.md`](../soa-layers.md) §1, §2; [`decisions.md`](../decisions.md) §13.1 |
| 5. Bileşen gerçekleme | Şablon, alıcı ve e-posta kodu (`services/notification/src/`) | `soa-layers.md` §2 |
| 6. Operasyonel bileşenler | Mailpit (geliştirmede SMTP sunucusu) | `soa-layers.md` §1 |

Servis compose ağında yalnız iç ağdadır (port 3002, ana makineye açılmaz; `docker-compose.yml`, `services/notification/README.md`). Onu yalnızca gateway çağırır.

### 2.2 Neden ayrı bir servis

Bu bölüm koddan çıkan gerekçeleri özetler:

- Bildirimi üç ayrı süreç tetikler: analiz akışı, family modülü ve durum eşitleme işi (`decisions.md` §6). Alıcıyı bulma, kanal seçimi, şablon ve yeniden deneme bu üçünde tekrar yazılmaz, tek yerde durur.
- `notifications` koleksiyonunu yalnızca bu servis yazar, `readAt` dahil. `gateway_rw` bu koleksiyonu yalnız okur (`decisions.md` §6, §13.3; `notification-contract.md` §4).
- E-posta gönderimi yavaş ve hataya açıktır. Servis kayıtları yazıp 202 ile döner, e-postayı yanıttan sonra gönderir (`src/app.js`). Gateway'in bu çağrı için zaman aşımı 2 sn'dir (`gateway/src/clients/notificationServiceClient.js`, `NOTIFICATION_TIMEOUT_MS`). Servis kapalıysa analiz yine sürer ve `familyNotified: false` olur (`docs/api-conventions.md`, hata tablosu).

### 2.3 Olaylar

Gerçek liste `services/notification/src/events.js` içindeki `EVENT_PAYLOADS` nesnesidir. Üç olay vardır, başka olay kabul edilmez (400 `VALIDATION_ERROR`):

| Olay | Kim çağırır | `userId` kimdir | Payload alanları | Tekrar anahtarı |
|---|---|---|---|---|
| `HIGH_RISK_DETECTED` | Gateway analiz akışı, `riskLevel = high` olunca (`gateway/src/server.js`, `notify`; `gateway/src/modules/messages/analysis.js`) | Mesajı analiz ettiren, korunan kullanıcı | `messageId`, `riskScore`, `riskLevel`, `label` | `messageId` |
| `FAMILY_INVITE` | Gateway family modülü, davet yazıldıktan sonra (`gateway/src/modules/family/handlers.js`) | Daveti gönderen, grubun kurucusu | `groupId`, `email`, `token` | `token` |
| `COMPLAINT_STATUS_CHANGED` | Gateway durum eşitleme işi (`gateway/src/jobs/complaintStatusSync.js`) | İhbarın sahibi | `complaintId`, `complaintNo`, `status` (`in_review`, `resolved`, `rejected`) | `complaintId` + `status` |

Payload mesaj metni ve link taşımaz. Bilinmeyen payload alanı da 400 alır, böylece metin kayda sızamaz (`events.js`, `validateNotificationRequest`).

### 2.4 Alıcı çözümü ve kanallar

Alıcıyı çağıran taraf belirlemez, servis kendisi bulur (`services/notification/src/recipients.js`, `resolveRecipients`; `notification-contract.md` §3):

| Olay | Alıcı | Sorgu |
|---|---|---|
| `HIGH_RISK_DETECTED` | `userId`'nin `protected` üye olduğu gruplardaki `guardian` üyeler; birden çok grupta olan guardian bir kez sayılır | `family_groups.find({members: {$elemMatch: {userId, role: 'protected'}}})` (`src/repository.js`, `findGuardiansOf`) |
| `FAMILY_INVITE` | `payload.email` adresi | Bu adresle kayıtlı kullanıcı varsa `in_app` kaydı da açılır |
| `COMPLAINT_STATUS_CHANGED` | `userId`'nin kendisi | `users.findOne` |

**Kanallar:** `email` (Nodemailer, geliştirmede Mailpit) ve `in_app`. Kanal alıcının `users.preferences.notifications {email, inApp}` tercihine göre seçilir. Kapalı kanala kayıt açılmaz, tercih alanı yoksa iki kanal da açık sayılır (`enabledChannels`). İstisna: `FAMILY_INVITE` e-postası tercihe bakmadan gider, çünkü davetlinin hesabı olmayabilir.

Yanıt `202 {notificationIds[], recipientCount}` döner. `recipientCount`, en az bir kanal kaydı `failed` olmayan tekil alıcı sayısıdır (şablonu bulunamayan kanal `failed` yazılır; `src/notifier.js`). Gateway `familyNotified = recipientCount > 0` kuralını uygular (`decisions.md` §13.3; `gateway/src/server.js`).

### 2.5 Şablonlar

- 3 olay × 2 kanal = 6 Türkçe şablon (`decisions.md` §13.5). Dosya: `services/notification/templates/notification-templates.json`. Kişi 4'ün seed betiği bu dosyayı `notification_templates` koleksiyonuna yükler (`db/seed/README.md`).
- Servis şablonu her olayda `{eventType, channel}` ile koleksiyondan okur (`src/notifier.js`, `src/repository.js`, `findTemplate`). Metin mongosh ile değiştirilince kod değişmeden sonraki olayda yeni metin gider (`services/notification/README.md`, "Şablonlar").
- Şablon motoru kullanılmaz. Yalnız `{{ad}}` yer tutucusu kabul edilir; `{{{…}}}`, `{{#if}}` gibi yapılar şablonu geçersiz yapar ve o kanalın kaydı `failed` yazılır (`src/templates.js`; `notification-contract.md` §6).
- `title` ve `body` düz metin üretilir ve kayda yazılır. HTML kaçışı yalnızca e-postanın HTML gövdesi kurulurken bir kez yapılır (`notification-contract.md` §6).
- Şüpheli mesajın metni ve linki hiçbir şablona girmez. Uyarının kendisi zarar vermemelidir (`notification-contract.md` §6).

### 2.6 Kayıt ve tekrar anahtarı (dedupeKey)

Alıcı × kanal başına bir `notifications` belgesi yazılır (`src/notifier.js`, `channelRecord`). `in_app` doğrudan `sent`, `email` `queued` başlar.

```text
dedupeKey = <eventType>:<olay anahtarı>:<alıcı>:<channel>
```

Alıcı parçası `userId`'dir; hesabı olmayan davetlide e-posta adresidir (`src/recipients.js`, `dedupeKey`). Kayıt `updateOne` + `upsert` + `$setOnInsert` ile yazılır. `{dedupeKey: 1}` benzersiz indeksi eşzamanlı iki istekte de tek kayıt bırakır (`src/repository.js`, `insertNotificationOnce`; `db/init/01-collections.js`). Aynı olay ikinci kez gelirse yeni kayıt açılmaz, var olan kimlikler döner ve e-posta yeniden gitmez. Bu alan `decisions.md` §13.7 ile eklendi.

### 2.7 Yeniden deneme

Ayrı kuyruk yoktur. Durum kaydın üstündedir: `status`, `attempts`, `nextAttemptAt`, `lastError` (`services/notification/src/delivery.js`; `decisions.md` §6).

| Deneme | Ne zaman | Başarısızsa |
|---|---|---|
| 1. | Yanıt döndükten hemen sonra | `attempts: 1`, `nextAttemptAt` = şimdi + 1 dk, `queued` kalır |
| 2. | Zamanlayıcı turu, `nextAttemptAt` geçince | `attempts: 2`, `nextAttemptAt` = şimdi + 5 dk |
| 3. | Zamanlayıcı turu | `status: failed`, `nextAttemptAt: null`, `lastError` saklanır |

- Sabitler: `MAX_ATTEMPTS = 3`, `RETRY_DELAYS_MS = [60_000, 5 * 60_000]` (`delivery.js`).
- Zamanlayıcı turu 30 sn'de bir çalışır (`RETRY_INTERVAL_MS`, varsayılan 30000; `src/config.js`). Tur `status = queued` ve `nextAttemptAt <= şimdi` olan kaydı alır.
- Kayıt alınırken `nextAttemptAt` 2 dk ileri itilir (`LEASE_MS`). Böylece aynı kayıt iki turda birden gönderilmez (`claimDueEmail`). Sorgu `{nextAttemptAt: 1}` kısmi indeksini kullanır (`status = queued`; `services/notification/src/db.js`, `db/init/01-collections.js`).
- Alıcının adresi bulunamazsa kayıt hemen `failed` olur, çünkü yeniden denemek bir şey değiştirmez (`delivery.js`).

### 2.8 Okundu uçları

Gateway `notifications` koleksiyonuna yazamaz. Okundu isteğini oturumdaki kullanıcının kimliğiyle servise iletir (`decisions.md` §13.3):

- `PATCH /internal/notifications/:id/read {userId}` → 200 `{id, readAt}`. Kayıt yoksa, başkasınınsa ya da `in_app` değilse 404.
- `POST /internal/notifications/read-all {userId}` → 200 `{updatedCount}`.

Servis tarafı `main`'de vardır (`services/notification/src/app.js`). Gateway'in bu uçlara ileten notifications modülü PR #154 ile gelir.

### 2.9 Akış

```mermaid
sequenceDiagram
  participant GW as gateway
  participant NS as notification (3002)
  participant DB as MongoDB
  participant MP as Mailpit (SMTP 1025)
  GW->>NS: POST /internal/notifications {eventType, userId, payload}<br/>X-Request-Id
  NS->>DB: alıcı (users, family_groups) ve şablon (notification_templates)
  NS->>DB: notifications upsert (dedupeKey)
  NS-->>GW: 202 {notificationIds[], recipientCount}
  NS->>MP: 1. e-posta denemesi
  alt gönderim başarısız
    NS->>DB: attempts++, nextAttemptAt +1 dk / +5 dk
    loop 30 sn'lik tur
      NS->>DB: zamanı gelen queued kaydı al (nextAttemptAt kilidi)
      NS->>MP: yeniden dene (en çok 3)
    end
  end
```

### 2.10 Testler

| Ne | Komut | Kaynak |
|---|---|---|
| Birim testleri | `npm test -w services/notification` | README: 23 test |
| Entegrasyon testleri (gerçek MongoDB) | aynı komut, `TEST_MONGO_URI` ile | README: 4 test |
| `notification_rw` yetki denemesi | `docs/evidence/mongo/05-crud/04-notification-rw.txt` | Kişi 4 (K4-05) |

## 3. Family akışı

### 3.1 Katmandaki yeri

family REST hizmeti 3. İş hizmeti katmanındadır (`soa-layers.md` §2, gateway modülleri tablosu). Aile uyarısı süreci 2. İş prosesi katmanındadır (`soa-layers.md` §1.2). Kod: `gateway/src/modules/family/`, veri erişimi `gateway/src/data/mongoStore.js` (`familyGroups`).

### 3.2 Model

`family_groups` belgesi `members[]` ve `invites[]` dizilerini gömülü taşır (`decisions.md` §4, §13.3):

- `members[] {userId, role: protected | guardian, joinedAt}`. Grubu kuran `protected` olur, davetliler `guardian` olur. Bu bir üyelik rolüdür, JWT rolü (`user | admin`) değildir (`decisions.md` §3).
- `invites[] {email, token, role, expiresAt, acceptedAt}`. `acceptedAt` kabul edilene dek `null` kalır (`decisions.md` §13.5).
- Bir kullanıcı yalnızca bir grup kurabilir. Bunu `{ownerId: 1}` benzersiz indeksi korur (`db/init/01-collections.js`; `mongoStore.js`, `createForOwner`).

Her değişiklik tek belge üzerinde tek güncellemedir, işlem (transaction) gerekmez (`mongoStore.js`, `familyGroups` açıklaması). Sorguların kendisi NoSQL girdisindedir: [`docs/nosql/k3-input.md`](../nosql/k3-input.md).

### 3.3 Adımlar

```mermaid
sequenceDiagram
  actor K as Korunan (protected)
  actor G as Yakın (guardian)
  participant GW as gateway family modülü
  participant NS as notification
  participant MP as Mailpit
  K->>GW: POST /family-groups {name}
  GW-->>K: 201 (K protected üye)
  K->>GW: POST /family-groups/:id/invites {email}
  GW->>GW: invites[] içine $push (token, 7 gün)
  GW->>NS: FAMILY_INVITE {groupId, email, token}
  NS->>MP: davet e-postası (/family/invites/<token>)
  GW-->>K: 201 {email, role, expiresAt} (token yok)
  G->>MP: e-postadaki bağlantıyı açar
  G->>GW: POST /family-invites/:token/accept
  GW->>GW: tek atomik güncelleme: acceptedAt + members[] $push
  GW-->>G: 200 {groupId, groupName, role: guardian, joinedAt}
```

1. **Grup kurma.** `POST /family-groups {name}` → 201. Kurucu zaten grup kurduysa 409 `FAMILY_GROUP_ALREADY_EXISTS` (`handlers.js`, `createFamilyGroup`).
2. **Davet.** `POST /family-groups/:id/invites {email}`. Yalnızca kurucu davet gönderir (403 `FORBIDDEN`). Davet token'ı `crypto.randomBytes(32)` ile 64 onaltılık karakter üretilir ve 7 gün geçerlidir (`INVITE_TTL_MS`). Aynı adrese süresi dolmamış davet varsa 409 `FAMILY_INVITE_ALREADY_PENDING`. Kişi zaten üyeyse 409 `FAMILY_MEMBER_ALREADY_EXISTS` (`handlers.js`, `inviteFamilyMember`).
3. **Davet e-postası.** Davet `invites[]` içine yazıldıktan sonra gateway `FAMILY_INVITE` olayını gönderir. notification servisi e-postayı `payload.email` adresine yollar. Bağlantı `<FRONTEND_BASE_URL>/family/invites/<token>` biçimindedir (`services/notification/src/notifier.js`; `decisions.md` §13.7).
4. **Geri alma.** notification olayı kabul etmezse davet `$pull` ile geri silinir ve istek 502 `NOTIFICATION_SERVICE_UNAVAILABLE` ile biter. Yarım davet kalmaz (`handlers.js`; `docs/api-conventions.md`, hata tablosu).
5. **Token ile kabul.** `POST /family-invites/:token/accept`. Gateway önce nedeni okur, sonra tek atomik güncelleme yapar: süzgeç token'ın açık olmasını ve kullanıcının henüz üye olmamasını ister; güncelleme `acceptedAt` yazar ve kullanıcıyı `guardian` olarak `members[]` içine ekler. Aynı token iki kez kabul edilse de tek üye eklenir (`handlers.js`, `acceptFamilyInvite`; `mongoStore.js`, `acceptInvite`). Ret nedenleri:

   | Durum | Yanıt |
   |---|---|
   | Token yok ya da süresi dolmuş | 404 `NOT_FOUND` |
   | Davet daha önce kabul edilmiş | 409 `FAMILY_INVITE_ALREADY_ACCEPTED` |
   | Oturumdaki kullanıcının e-postası davetteki adres değil | 403 `FAMILY_INVITE_EMAIL_MISMATCH` |
   | Kullanıcı zaten üye | 409 `FAMILY_MEMBER_ALREADY_EXISTS` |

6. **Üye çıkarma.** `DELETE /family-groups/:id/members/:userId` → 204. Kurucu başkasını, üye kendini çıkarabilir. Kurucu gruptan çıkamaz (409 `FAMILY_OWNER_CANNOT_LEAVE`). Grubun üyesi olmayan istek sahibi 404, üye olup yetkisi yetmeyen 403 alır (`handlers.js`; `decisions.md` §13.7).

Token hiçbir yanıtta ve hiçbir log satırında yer almaz. Yalnızca davet e-postası taşır (`handlers.js`, baş yorum; notification servisi de token'ı loglamaz, `services/notification/src/app.js`).

### 3.4 Guardian uyarısı

1. Korunan kullanıcı bir mesajı analiz ettirir. `riskLevel = high` çıkarsa gateway `HIGH_RISK_DETECTED` olayını gönderir (`gateway/src/modules/messages/analysis.js`, `notify` adımı).
2. notification servisi korunan kişinin gruplarındaki guardian üyeleri bulur ve her biri için tercihe göre `in_app` ve `email` kaydı yazar (§2.4).
3. Gateway `familyNotified = recipientCount > 0` yazar ve analiz yanıtında döner (`analysis.js`).
4. Guardian uyarıyı iki yerden görür:
   - Bildirim merkezi (`GET /notifications`): ön yüz bu ucu 30 sn'de bir yoklar (`notification-contract.md` §8.3). Gateway tarafı PR #154 ile gelir.
   - `GET /family-alerts`: `notifications` koleksiyonundan değil, korunan üyelerin `messages` kayıtlarından okunur (`analysis.riskLevel = high`, guardian'ın `joinedAt` değerinden sonrakiler). Böylece iki kanalı da kapatmış guardian da uyarıyı görür (`decisions.md` §13.7). `main`'de bu uç hâlâ sahte yanıt döner (`gateway/src/modules/family/handlers.js`, `listFamilyAlerts`); gerçek hali PR #154 ile gelir.
5. Mesaj metni guardian'a varsayılan olarak gösterilmez. Yalnızca korunan kişinin `users.preferences.shareMessageText = true` tercihiyle `GET /family-alerts` yanıtına eklenir. Bildirim kaydı ve e-posta metni hiç taşımaz (`decisions.md` §4, §13.3).

## 4. Gateway SOAP istemcisi ve 60 sn'lik durum eşitleme işi

### 4.1 Katmandaki yeri

İhbar süreci ve durum eşitleme 2. İş prosesi katmanındadır. `gateway/src/clients/` altındaki istemciler 5. Bileşen gerçekleme katmanındadır (`soa-layers.md` §1, §2 "Diğer parçalar").

### 4.2 SOAP istemcisi: `gateway/src/clients/complaintSoapClient.js`

- **WSDL'den üretilir.** İstemci `soap.createClientAsync(contracts/wsdl/complaint.wsdl)` ile kurulur, elle zarf yazılmaz. Uç adresi WSDL'deki `soap:address` değerinden değil ortam değişkeninden gelir: `COMPLAINT_SOAP_URL` + `/complaint`, `setEndpoint` ile. Sahte yol yoktur (dosyanın baş yorumu; WSDL `wsdl:service` açıklaması).
- **Tembel kurulum.** İstemci ilk çağrıda kurulur, açılışta kurulmaz. Yalnızca başarılı kurulum saklanır, başarısız kurulum bir sonraki çağrıda yeniden denenir.
- **Operasyonlar.** `createComplaint(data, {requestId})` → `{complaintNo, status, receivedAt, rawSoapEnvelope}`; `getComplaintStatus(complaintNo, {requestId})` → `{status, updatedAt, rawSoapEnvelope}`.
- **İzlenebilirlik.** `requestId` her çağrıda `X-Request-Id` HTTP başlığı olarak gider. complaint-soap bunu loglar (`decisions.md` §13.6).
- **Ham zarflar.** `rawSoapEnvelope {request, response}` o çağrının XML metnidir, hatalarda da doldurulur. İstek zarfı istemcinin `request` olayından çağrı başına bir `exchangeId` ile alınır. Ortak `client.lastRequest` alanı kullanılmaz, çünkü eşzamanlı çağrılarda karışır. Bu zarflar `GET /complaints/:id` yanıtında döner (`decisions.md` §13.3); o uç PR #137 ile gerçek olur.
- **Zaman aşımı** 5 sn (`SOAP_TIMEOUT_MS`).
- **Tipli hatalar.** Hepsi `ComplaintSoapError` sınıfından türer ve `rawSoapEnvelope` taşır:

  | Hata | Ne zaman | REST karşılığı (`decisions.md` §13.5, `soap-examples.md` §6) |
  |---|---|---|
  | `ComplaintFaultError` (`faultCode`) | Servis `ComplaintFault` döndü. `ComplaintFault` ayrıntısı olmayan Fault (paketin kendi "Invalid XML" yanıtı gibi) `INTERNAL_ERROR` sayılır | 502 `COMPLAINT_FAULT` + `failed` |
  | `ComplaintTimeoutError` | 5 sn içinde yanıt yok | 504 `COMPLAINT_SERVICE_TIMEOUT` + `failed` |
  | `ComplaintServiceUnavailableError` | Bağlantı yok ya da SOAP olmayan HTTP yanıtı | 502 `COMPLAINT_SERVICE_UNAVAILABLE` + `failed` |

  REST eşlemesini ve `failed` kaydı Kişi 2'nin complaints modülü yazar (PR #137).

### 4.3 Durum eşitleme işi: `gateway/src/jobs/complaintStatusSync.js`

Gateway açılırken `COMPLAINT_SOAP_URL` ve `MONGO_URI` varsa iş başlar. Biri yoksa iş kapalı kalır ve bu loglanır (`gateway/src/server.js`).

```mermaid
sequenceDiagram
  participant J as eşitleme işi (60 sn)
  participant DB as MongoDB (complaints)
  participant CS as complaint-soap
  participant NS as notification
  J->>DB: açık ihbarlar (received, in_review), en az yakın zamanda sorulan önce, en çok 100
  loop her ihbar, sırayla
    J->>CS: GetComplaintStatus {complaintNo}<br/>X-Request-Id = turun kimliği
    CS-->>J: {status, updatedAt}
    J->>DB: lastSyncedAt yaz
    alt durum değişti
      J->>DB: status + statusHistory[] $push (yalnız hâlâ eski durumdaysa)
      J->>NS: COMPLAINT_STATUS_CHANGED (aynı X-Request-Id)
    end
  end
```

- **Aralık** 60 sn (`SYNC_INTERVAL_MS`). Bir tur sürerken yeni tur başlamaz.
- **Hangi ihbarlar.** `status` `received` ya da `in_review` olan ve `complaintNo` taşıyan kayıtlar. Sıra `lastSyncedAt` artan, hiç sorulmamış olan önce; bir turda en çok 100 (`SYNC_BATCH_SIZE`). Sorulan her ihbara `lastSyncedAt` yazılır. Böylece açık ihbar sayısı bir turu aşsa da hepsi sırayla sorulur (`mongoStore.js`, `listOpenForSync`, `markSynced`).
- **Kurum servisi korunur.** İstekler tek tek gönderilir, aynı anda değil.
- **Durum çevirisi.** Kurum durumu küçük harfe çevrilir: `RECEIVED → received`, `IN_REVIEW → in_review`, `RESOLVED → resolved`, `REJECTED → rejected` (`STATUS_FROM_INSTITUTION`; `soap-examples.md` §6).
- **Yazma.** Değişiklik yalnızca kayıt hâlâ okunan durumdaysa yazılır. Arada başka bir yerden yapılan değişiklik ezilmez (`mongoStore.js`, `applyStatusChange`). `statusHistory[].at` gateway'in saati değil, kurumun `updatedAt` değeridir (`soap-examples.md` §6). `note` alanına `GetComplaintStatus: <KURUM_DURUMU>` yazılır.
- **Bildirim.** Durum değişince ihbarın sahibine `COMPLAINT_STATUS_CHANGED` gider. Bildirim başarısız olursa eşitleme durmaz, yalnız loglanır.
- **Hatalar.**
  - Bir ihbar için Fault gelirse (`COMPLAINT_NOT_FOUND` gibi) o ihbar atlanır, diğerleri sürer.
  - Kuruma ulaşılamazsa (bağlantı yok, zaman aşımı) tur durur ve loglanır. Hiçbir ihbar burada `failed` yapılmaz. Sonraki tur yeniden dener.
- **İzlenebilirlik.** Her turun kendi `requestId` değeri vardır. Aynı değer `GetComplaintStatus` çağrısında ve bildirimde `X-Request-Id` olarak gider, üç servisin logu bununla eşleşir.

Testler: `gateway/test/complaintStatusSync.test.js` (eşitleme, sıralama, Fault, ulaşılamayan kurum, eşzamanlı değişikliğin ezilmemesi, `statusHistory[].at`).

### 4.4 Uçtan uca gecikme

Kurumda durum değiştikten sonra kullanıcının görmesi üç gecikmenin toplamıdır:

| Halka | En çok | Kaynak |
|---|---|---|
| Kurum zamanlayıcısı (elle ilerletmede yok) | `STATUS_STEP_SECONDS` + kontrol aralığı (60 + 10 sn) | `scheduler.js` |
| Gateway eşitleme turu | 60 sn | `complaintStatusSync.js` |
| Ön yüzün bildirim yoklaması | 30 sn | `notification-contract.md` §8.3 |

E-posta Mailpit'e eşitleme turunda hemen düşer; uygulama içi bildirim en geç bir sonraki yoklamada görünür.

## 5. Kişi 3 bileşenlerinin katman özeti (rapor tablosu için)

| Bileşen | Katman | Protokol / port | Kaynak |
|---|---|---|---|
| İhbar ve aile uyarısı süreçleri, durum eşitleme işi | 2. İş prosesi | – | `soa-layers.md` §1.2 |
| ComplaintService (`complaint-soap`) | 3. İş hizmeti | SOAP 1.1 / HTTP, 8001 | `soa-layers.md` §1 |
| family REST hizmeti, notifications REST hizmeti | 3. İş hizmeti | REST / JSON, 8080 | `soa-layers.md` §2 |
| notification gönderimi | 4. Altyapı hizmetleri | Dahili REST, 3002; SMTP 1025 | `soa-layers.md` §1 |
| complaint-soap ve notification kodu, gateway istemcileri | 5. Bileşen gerçekleme | – | `soa-layers.md` §2 |
| Mailpit, kurum sistemi (`institution_complaints`, benzetim) | 6. Operasyonel bileşenler | SMTP 1025, web 8025; MongoDB 27017 | `soa-layers.md` §1 |

## 6. Açık kalanlar

- Canlı kanıt paketi (zarflar, Fault'lar, SoapUI, eşleşen loglar) PR #156 ile gelir. Gerçek ihbarda gateway ve complaint-soap loglarının aynı `requestId` ile görünmesi ve `statusHistory[]` değişimi #137 birleşince alınır.
- `GET /health` içindeki `services.notification` ve `modes.safeBrowsingMode` PR #161 ile dolar.
- Gateway notifications modülü ve gerçek `GET /family-alerts` PR #154 ile gelir.
