# REST, SOAP ve gRPC: protokol karşılaştırması (K3-11)

> **Durum: taslak (Kişi 3).** SOA raporuna girecek bölüm; derleyen Kişi 2'dir ([`decisions.md`](decisions.md) §9). Katman adları hocanın kesin adlarıdır ([`decisions.md`](decisions.md) §13.1).
>
> Üç çağrının `MODEL_BACKEND=real` ölçümü 2026-12-26'da alındı (§4.1). Henüz kapanmayan nokta:
> - Seçim gerekçeleri (§7) Kişi 1 ve Kişi 2 ile **gözden geçirilecek**; teknik doğruluk onayı PR'da verilir.

Bu bölüm genel protokol bilgisini tekrar etmez. Her ölçüt projedeki bir dosyaya ya da uca dayanır; sayılar bu depodaki betiklerle alınmış gerçek ölçümlerdir. Betikler, ham örnekler ve sonuç dosyaları [`protocol-comparison/`](protocol-comparison/) klasöründedir (Ek A, Ek B).

## 1. Projede hangi protokol nerede kullanılıyor

| Protokol | Kim kimi çağırıyor | Sözleşme | Uç |
|---|---|---|---|
| REST / JSON | Vue ön yüzü → gateway | [`contracts/openapi/gateway.yaml`](../contracts/openapi/gateway.yaml) | `http://localhost:8080/api/v1/...`, kökte `GET /health` |
| REST / JSON (dahili) | gateway → link-check, gateway → notification | [`notification-contract.md`](notification-contract.md), link-check README | `POST /internal/link-check` (3001), `POST /internal/notifications` (3002), yalnız iç ağ |
| gRPC / Protobuf | gateway → ml-service | [`contracts/proto/classifier.proto`](../contracts/proto/classifier.proto) | `fraudshield.v1.ClassifierService/ClassifyMessage`, 50051 |
| SOAP 1.1 / XML | gateway → complaint-soap (kurum benzetimi) | [`contracts/wsdl/complaint.wsdl`](../contracts/wsdl/complaint.wsdl) | `http://localhost:8001/complaint`, WSDL `?wsdl`; `CreateComplaint`, `GetComplaintStatus` |

Ön yüz yalnızca REST konuşur. gRPC ve SOAP gateway'in arkasındadır; gateway hatalarını REST hata gövdesine çevirir ([`api-conventions.md`](api-conventions.md) §6).

## 2. Karşılaştırma tablosu

| Ölçüt | REST (gateway) | SOAP (ComplaintService) | gRPC (ClassifierService) |
|---|---|---|---|
| **1. Veri biçimi** | Metin, JSON (UTF-8). Ör. `POST /api/v1/messages/analyze` gövdesi `{"text", "sender", "channel"}` | Metin, XML zarfı (`soap:Envelope` › `soap:Body` › `CreateComplaint`), document/literal wrapped. Ör. [`samples/complaint-request.soap.xml`](protocol-comparison/samples/complaint-request.soap.xml) | İkili, Protobuf (alan numarası + tür + değer). Ör. `ClassifyRequest {message_id=1, text=2, sender=3, channel=4}` |
| **2. Sözleşme** | OpenAPI 3 ([`gateway.yaml`](../contracts/openapi/gateway.yaml), 107 KB, 8 modül). `redocly lint` ve `npm run test:contracts` CI'da denetler | WSDL 1.1 + XSD ([`complaint.wsdl`](../contracts/wsdl/complaint.wsdl), 11,5 KB). Alan kısıtları XSD'de (`[a-f0-9]{24}`, 1-2.000 karakter) | `.proto` ([`classifier.proto`](../contracts/proto/classifier.proto), 2,2 KB). Kural: alan numarası değişmez, silinmez, yalnız eklenir |
| **3. Taşıma** | HTTP/1.1. Ön yüz → gateway 8080; dahili REST link-check 3001, notification 3002 | HTTP/1.1 POST, `Content-Type: text/xml`, `SOAPAction: "urn:fraudshield:complaint:v1/<operasyon>"`, 8001 | HTTP/2, şifresiz (`createInsecure`, yalnız iç ağ), 50051 |
| **4. Hata modeli** | HTTP durum kodu + tek gövde `{code, message, details, requestId}` ([`api-conventions.md`](api-conventions.md) §5) | HTTP 500 + `soap:Fault` › `detail` › `ComplaintFault {code, message}`; kodlar `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` (`soap:Client`), `INTERNAL_ERROR` (`soap:Server`) | gRPC durum kodu + metin: `INVALID_ARGUMENT`, `UNAVAILABLE`, `INTERNAL`; istemci tarafında `DEADLINE_EXCEEDED` (2 sn) |
| **5. Akış (streaming) desteği** | Yok; istek-yanıt. Uzun süren iş (ihbar durumu) için gateway'de 60 sn'lik eşitleme işi var | Yok; SOAP 1.1 istek-yanıt. Durum değişimi kurumdan itilemez, gateway `GetComplaintStatus` ile yoklar | Protokol dört kipi destekler (unary, sunucu, istemci, çift yönlü akış); projede yalnız **unary** kullanılır (`rpc ClassifyMessage(...) returns (...)`) |
| **6. Tarayıcıdan kullanım** | Doğrudan: ön yüz axios ile çağırır, gateway CORS açar | Teknik olarak `fetch` + elle zarf ile mümkün, ama tarayıcıda WSDL istemcisi yok; projede ön yüz SOAP'a hiç gitmez | Tarayıcı HTTP/2 çerçevelerine ve trailer'lara erişemez; gRPC-Web vekili gerekir. Projede yok, ön yüz gateway üzerinden ulaşır |
| **7. Araç desteği** | curl, Swagger UI (`/api/v1/docs`, canlıda HTTP 200), redocly | SoapUI 5.10.1 ([`complaint-soapui-project.xml`](../services/complaint-soap/soapui/complaint-soapui-project.xml), "İhbar akışı ve Fault" test durumu), curl, Node `soap` 1.14.2 | grpcurl (sunucuda reflection açık, `services/ml-service/app/server.py`), `@grpc/proto-loader`, `grpc_tools.protoc` (`scripts/gen_proto.sh`) |
| **8. İleti boyutu** (aynı ihbar, §3) | İstek **300 B**, yanıt **92 B** | İstek **669 B**, yanıt **392 B** | İstek **220 B**, yanıt **52 B** |
| **9. Zaman aşımı** | Gateway → link-check 3 sn, → notification 2 sn ([`api-conventions.md`](api-conventions.md) §6) | 5 sn (`SOAP_TIMEOUT_MS`, [`complaintSoapClient.js`](../gateway/src/clients/complaintSoapClient.js)) → 504 `COMPLAINT_SERVICE_TIMEOUT` | Çağrı başına deadline 2 sn ([`classifierClient.js`](../gateway/src/clients/classifierClient.js)) → 504 `ML_TIMEOUT` |
| **10. İzlenebilirlik** | `requestId` gövdede ve `X-Request-Id` başlığında | Gateway `X-Request-Id` başlığını HTTP isteğine ekler, complaint-soap loglar ([`decisions.md`](decisions.md) §13.6) | Başlık yerine sözleşme alanı: `message_id`, iki tarafın logu bununla eşleşir (§13.5) |
| **11. Sözleşmeden istemci** | Elle yazılan axios çağrıları; OpenAPI'den kod üretilmiyor | Çalışma anında: `soap.createClientAsync(wsdl)` WSDL'den istemci kurar, kod üretimi yok | Çalışma anında: Node'da `loadSync(proto)`; Python'da derleme anında `protoc` ile `gen/` altına stub |

## 3. İleti boyutu ölçümü

**Veri.** [`sample-complaint.json`](protocol-comparison/sample-complaint.json): WSDL `CreateComplaint` öğesinin beş alanı (`clientReferenceNo`, `reportedNumber`, `messageText`, `category`, `reporterId`) ve `CreateComplaintResponse` öğesinin üç alanı. Mesaj metni [`soap-examples.md`](soap-examples.md) örneğidir: 119 karakter, Türkçe harfler yüzünden UTF-8'de 130 bayt.

**Yöntem** ([`measure-size.mjs`](protocol-comparison/measure-size.mjs)):
- JSON: `JSON.stringify`, boşluksuz.
- SOAP: gateway'in kullandığı `soap` 1.14.2 paketi istemciyi `complaint.wsdl` dosyasından kurar ve `CreateComplaint` çağrısını çalışan complaint-soap'a gönderir. İstek için istemcinin gerçekten gönderdiği zarf, yanıt için servisin döndürdüğü zarf ölçülür (elle yazılmış zarf değil).
- Protobuf: yalnızca ölçüm amaçlı geçici [`complaint-measure.proto`](protocol-comparison/complaint-measure.proto). Alanlar WSDL'deki gibi metin tutulur; enum ve `Timestamp` kullanılmaz ki üç biçim aynı bilgiyi taşısın. Kodlama `protobufjs` 7.6.6 ile yapılır, betik geri çözüp veriyi denetler.
- Yalnızca gövde sayılır; HTTP başlıkları ve HTTP/2 çerçeveleri dahil değildir. gzip (düzey 9) sütunu karşılaştırma içindir; projede sıkıştırma açık değildir.

**Sonuç** (2026-12-14, [`results/size.json`](protocol-comparison/results/size.json)):

| | JSON | SOAP zarfı | Protobuf |
|---|---|---|---|
| İstek (`CreateComplaint`), bayt | 300 | 669 | 220 |
| İstek, JSON'a oranı | 1,00 | 2,23 | 0,73 |
| İstek, gzip sonrası bayt | 242 | 409 | 195 |
| Yanıt (`CreateComplaintResponse`), bayt | 92 | 392 | 52 |
| Yanıt, JSON'a oranı | 1,00 | 4,26 | 0,57 |
| Yanıt, gzip sonrası bayt | 109 | 252 | 69 |
| Değerlerin dışındaki ek yük (istek), bayt | 91 | 460 | 11 |

Yorum:
- Beş alanın değerleri toplam 209 bayttır. Protobuf bunun üzerine yalnız 11 bayt ekler (alan başına 1 baytlık etiket ve uzunluk; 130 baytlık metnin uzunluğu 2 bayt). JSON 91 bayt (anahtar adları, tırnaklar), SOAP zarfı 460 bayt (zarf, ad alanı bildirimleri, açılış ve kapanış etiketleri) ekler.
- Fark küçük iletilerde büyür: alındı yanıtında SOAP zarfı JSON'un 4,3 katıdır, çünkü sabit zarf yükü taşınan 37 baytlık veriyi gölgeler.
- gzip, SOAP'taki tekrarlanan etiketleri iyi sıkıştırır (669 → 409), ama 100 baytın altındaki JSON ve Protobuf yanıtlarını büyütür (gzip başlığı). Bu boyutlarda sıkıştırmanın yararı yoktur.
- İhbar verisinin büyük kısmı serbest metindir (`messageText`); hangi biçim seçilirse seçilsin bu 130 bayt aynen taşınır. Protobuf'un üstünlüğü kısa, çok alanlı iletilerde belirgindir.

## 4. Gecikme ölçümü

**Yöntem** ([`measure-latency.mjs`](protocol-comparison/measure-latency.mjs)): her hedefte 5 ısınma çağrısı, ardından **100 ardışık** çağrı (eşzamanlılık yok). Süre, istemcide `performance.now()` ile çağrının başından yanıtın tamamen okunmasına kadardır. p95 en yakın sıra yöntemiyle hesaplanır. Ham 100 değer her sonuç dosyasının `samplesMs` alanındadır.

İki ölçüm günü var. Kartın istediği üç çağrı 2026-12-26'da gerçek modelle, tek oturumda alındı (§4.1). Protokollerin taban maliyetini gösteren ek ölçümler 2026-12-14'ten, stub kipindendir (§4.2). İki günün değerleri birbirinden çıkarılmaz: arada kod, veri hacmi ve işletim sistemi yapısı değişti.

**Makine ve koşullar:**

| | 2026-12-26 (§4.1) | 2026-12-14 (§4.2) |
|---|---|---|
| Makine | Dizüstü, 13th Gen Intel Core i7-13700H (20 mantıksal çekirdek), 31,7 GiB bellek, Windows 11 Pro (10.0.26300) | Aynı makine, Windows 11 Pro (10.0.26200) |
| Çalışma ortamı | Docker Desktop (Engine 29.5.2), Compose yığını tek makinede; istemci host'ta Node.js 24.16.0, servislere `127.0.0.1` port yönlendirmesiyle ulaşır | Aynı |
| Kipler | `MODEL_BACKEND=real`, model `v1.0`, 70 kalıp; `SAFE_BROWSING_MODE=mock`; `STATUS_STEP_SECONDS=60` | `MODEL_BACKEND=stub`; `SAFE_BROWSING_MODE` yığında tanımlı değil (`null`); `STATUS_STEP_SECONDS=5` |
| Kod ve veri | `main` f6e3308, tam seed (`npm run seed -- --reset`) | Kayıtta yok |
| Hız sınırı | `ANALYZE_RATE_LIMIT=0`: varsayılan sınır (dakikada 30 analiz) 100 ardışık çağrıyı 429 ile keser | Sınır henüz yoktu |
| Arka plan | Aynı makinede ilgisiz başka konteynerler de çalışıyordu (üç ayrı projenin API ve veritabanları) | Aynı durum, iki ayrı proje |
| Tarih | 14:43 UTC civarı; ilk koşu esas alındı, ikinci koşu tekrar denetimi için | 20:23 UTC civarı (analyze 21:16); her hedef bir kez koşuldu |

### 4.1 Kartın istediği üç çağrı (`MODEL_BACKEND=real`, 2026-12-26)

| Çağrı | Protokol | Ne iş yapıyor | Ortalama | p50 | p95 | Sonuç dosyası |
|---|---|---|---|---|---|---|
| `POST /api/v1/messages/analyze` | REST | Orkestrasyon: `classify > link_check > reported_number > persist > notify`; her çağrı yeni `analysis_results` kaydı açar | **15,18 ms** | 14,31 ms | **20,73 ms** | [`latency-rest-analyze-real.json`](protocol-comparison/results/latency-rest-analyze-real.json) |
| `ClassifyMessage` | gRPC | Gerçek model (TF-IDF + Logistic Regression) ve kalıp taraması | **2,98 ms** | 2,86 ms | **3,51 ms** | [`latency-grpc-classify-real.json`](protocol-comparison/results/latency-grpc-classify-real.json) |
| `GetComplaintStatus` (gateway'in SOAP istemcisiyle) | SOAP | MongoDB'den bir ihbar kaydı okuma | **2,41 ms** | 2,31 ms | **3,21 ms** | [`soap-status.json`](protocol-comparison/results/2026-12-26/soap-status.json) |

300 çağrının hiçbiri hata vermedi. Ölçümden sonra atılan ayrı bir analiz çağrısının yanıtı `modelVersion: v1.0` idi; örnek mesajdaki bağlantı kara listeden (`source: blacklist`) `malicious` döndü. Kara listede bulunan bağlantı için Safe Browsing çağrılmaz, bu yüzden `mock` kipi bu ölçümü etkilemez. Kara listede olmayan bir bağlantının `live` kipteki ilk denetimi bu tabloda yoktur ve çok daha uzun sürer ([`soa-report.md`](soa-report.md) §6).

**Denetim koşuları** (aynı gün, aynı yığın):

| Çağrı | Koşu | Ortalama | p95 | Sonuç dosyası |
|---|---|---|---|---|
| `POST /messages/analyze` | `real`, ikinci koşu | 13,36 ms | 16,59 ms | [`rest-analyze-real-tekrar.json`](protocol-comparison/results/2026-12-26/rest-analyze-real-tekrar.json) |
| `ClassifyMessage` | `real`, ikinci koşu | 3,70 ms | 4,23 ms | [`grpc-classify-real-tekrar.json`](protocol-comparison/results/2026-12-26/grpc-classify-real-tekrar.json) |
| `GetComplaintStatus` | ikinci koşu | 2,42 ms | 2,92 ms | [`soap-status-tekrar.json`](protocol-comparison/results/2026-12-26/soap-status-tekrar.json) |
| `POST /messages/analyze` | `stub` | 15,23 ms | 29,51 ms | [`rest-analyze-stub.json`](protocol-comparison/results/2026-12-26/rest-analyze-stub.json) |
| `ClassifyMessage` | `stub` | 1,90 ms | 3,32 ms | [`grpc-classify-stub.json`](protocol-comparison/results/2026-12-26/grpc-classify-stub.json) |

Yorum:
- Gerçek model gRPC çağrısına ortalama ~1,1 ms ekler (1,90 → 2,98). Analiz ucunda bu fark görünmez: `real` koşuları 13,36 ve 15,18 ms, `stub` 15,23 ms; koşular arası oynama modelin payından büyüktür.
- Analiz süresinin yaklaşık beşte biri sınıflandırmadır (gRPC çağrısı ~3 ms, analiz ~15 ms). Kalanı orkestrasyonun öteki adımları, HTTP ve kimlik doğrulamadır.
- gRPC'nin ikinci koşusunda ortalamayı tek bir 35,95 ms'lik çağrı yükseltti (p50 2,96 ms). Bu yüzden ortalama ile p95 birlikte okunmalıdır.
- Kişi 1'in ayrı ölçümü (200 sıralı çağrı, p50 2,4 ms, p95 3,8 ms, [`demo-messages-v1.md`](../services/ml-service/reports/demo-messages-v1.md)) aynı düzeydedir; betik farklı olduğu için birebir kıyaslanmaz.

### 4.2 Ek ölçümler (stub kipi, 2026-12-14)

Aşağıdaki satırlar protokollerin bu yığındaki taban maliyetini göstermek için alınmıştır; §4.1 ile kıyaslanmaz.

| Çağrı | Protokol | Ne iş yapıyor | Ortalama | p95 | Sonuç dosyası |
|---|---|---|---|---|---|
| `GetComplaintStatus`, gateway'in SOAP istemcisiyle | SOAP | MongoDB'den bir ihbar kaydı okuma | 4,33 ms | 5,21 ms | [`latency-soap-status.json`](protocol-comparison/results/latency-soap-status.json) |
| `GetComplaintStatus`, hazır zarf + `fetch` | SOAP | Aynı çağrı, WSDL istemcisi olmadan | 3,55 ms | 4,55 ms | [`latency-soap-raw.json`](protocol-comparison/results/latency-soap-raw.json) |
| `GET /api/v1/users/me` | REST | JWT doğrulama, izin denetimi, MongoDB'den bir kullanıcı okuma | 3,62 ms | 4,74 ms | [`latency-rest-me.json`](protocol-comparison/results/latency-rest-me.json) |
| `GET /health` | REST | MongoDB ping, ml-service gRPC sağlık yoklaması ve complaint-soap `/health` isteği (paralel) | 5,24 ms | 6,85 ms | [`latency-rest-health.json`](protocol-comparison/results/latency-rest-health.json) |
| `ClassifyMessage`, **stub** | gRPC | Kural tabanlı sınıflandırıcı (`RuleBasedClassifier`), model yok | 1,86 ms | 2,50 ms | [`latency-grpc-classify-stub.json`](protocol-comparison/results/latency-grpc-classify-stub.json) |
| `POST /api/v1/messages/analyze`, **stub** | REST | Orkestrasyon (K2-08, #110) | 17,76 ms | 22,55 ms | [`latency-rest-analyze-stub.json`](protocol-comparison/results/latency-rest-analyze-stub.json) |

Yorum:
- WSDL istemcisi (`soap` paketi) çağrı başına ortalama ~0,8 ms ekler (4,33 − 3,55): zarfı nesneden kurmak ve yanıt XML'ini nesneye çözmek. Geri kalan süre HTTP gidiş-dönüşü ve servisin MongoDB'den kaydı okumasıdır.
- gRPC stub çağrısı ölçülenlerin en hızlısıdır, ama burada model hesaplaması neredeyse sıfırdır; stub değeri yalnız protokol ve süreç taban maliyeti için alt sınırdır. Gerçek modelin eklediği süre §4.1'dedir.
- Bütün değerler birkaç milisaniyedir ve tek makinede, aynı Docker ağında ölçülmüştür. Kullanıcının hissettiği süreyi protokol değil, arkadaki iş (model, Safe Browsing, veritabanı) belirler.

## 5. Hata modeli: aynı senaryo üç protokolde

### 5.1 Geçersiz istek: "mesaj metni boş"

Üç çıktı da çalışan servislerden [`capture-errors.mjs`](protocol-comparison/capture-errors.mjs) ile alınmıştır (2026-12-14, [`results/errors.json`](protocol-comparison/results/errors.json)).

**REST**: `POST /api/v1/messages/analyze`, gövde `{"text":"","channel":"sms"}`, gerçek gateway. Uç sahte yanıt dönse de gövde doğrulaması gerçektir (`gateway/src/modules/messages/schemas.js`, `text: z.string().min(1)`). Yanıt HTTP **400** ([`errors/rest-400-validation-error.json`](protocol-comparison/errors/rest-400-validation-error.json)):

```json
{
  "code": "VALIDATION_ERROR",
  "message": "İstek doğrulanamadı.",
  "details": { "issues": [ { "path": "text", "message": "Çok küçük: beklenen string >=1 karakter" } ] },
  "requestId": "11cdf146-421c-46ce-966f-576f89f73045"
}
```

Aynı `requestId` `X-Request-Id` yanıt başlığında da döner.

**SOAP**: `CreateComplaint`, `<messageText></messageText>`, gerçek complaint-soap. Yanıt HTTP **500**, `text/xml` ([`errors/soap-invalid-request.response.xml`](protocol-comparison/errors/soap-invalid-request.response.xml); okunaklılık için girintilendi):

```xml
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="urn:fraudshield:complaint:v1">
  <soap:Body>
    <soap:Fault>
      <faultcode>soap:Client</faultcode>
      <faultstring>İhbar doğrulanamadı: messageText: zorunlu.</faultstring>
      <detail>
        <ComplaintFault xmlns="urn:fraudshield:complaint:v1">
          <code>INVALID_REQUEST</code>
          <message>İhbar doğrulanamadı: messageText: zorunlu.</message>
        </ComplaintFault>
      </detail>
    </soap:Fault>
  </soap:Body>
</soap:Envelope>
```

**gRPC**: `ClassifyMessage`, `text: ""`, çalışan ml-service (stub kipinde; boş metin denetimi kipten bağımsızdır, `services/ml-service/app/server.py` `ClassifyMessage` içinde `predict` çağrısından önce yapılır). Yanıt ([`errors/grpc-invalid-argument.json`](protocol-comparison/errors/grpc-invalid-argument.json)):

```json
{ "code": 3, "codeName": "INVALID_ARGUMENT", "details": "text boş olamaz" }
```

Karşılaştırma:

| | REST | SOAP | gRPC |
|---|---|---|---|
| Taşıma düzeyi işaret | HTTP 400 | HTTP 500 (SOAP 1.1 kuralı: her Fault 500) | HTTP/2 200 + `grpc-status: 3` trailer'ı |
| Makinenin okuduğu kod | `code: VALIDATION_ERROR` | `ComplaintFault.code: INVALID_REQUEST` (+ `faultcode: soap:Client`) | durum kodu `INVALID_ARGUMENT` |
| Alan düzeyi ayrıntı | var: `details.issues[{path, message}]` | yalnız metin içinde (`messageText: zorunlu`) | yalnız metin (`details`) |
| İzleme kimliği | `requestId` gövdede ve başlıkta | gövdede yok, `X-Request-Id` başlığı | gövdede yok, `message_id` istekte |

Gateway alt servis hatalarını kullanıcıya tek biçimde iletir ([`api-conventions.md`](api-conventions.md) §6): gRPC `INVALID_ARGUMENT` → 400 `VALIDATION_ERROR`; herhangi bir `ComplaintFault` → 502 `COMPLAINT_FAULT` ve `details.faultCode`. Ön yüz yalnızca REST hata gövdesini bilir.

### 5.2 Ulaşılamayan servis

İki yanıt da çalışan yığından, ilgili konteyner durdurularak [`capture-unavailable.mjs`](protocol-comparison/capture-unavailable.mjs) ile alınmıştır (2026-12-16, `MODEL_BACKEND=stub`). Bu hataları gateway ürettiği için model kipinden bağımsızdır. Zaman aşımı dahil öteki alt servis hataları: [`error-mapping.md`](evidence/gateway/10-error-mapping/error-mapping.md) (K2-10).

complaint-soap kapalıyken `POST /api/v1/complaints` → HTTP **502**, 4,0 sn ([`errors/rest-502-complaint-service-unavailable.json`](protocol-comparison/errors/rest-502-complaint-service-unavailable.json)):

```json
{
  "code": "COMPLAINT_SERVICE_UNAVAILABLE",
  "message": "İhbar servisine şu an ulaşılamıyor. Daha sonra yeniden gönderebilirsiniz.",
  "details": { "complaintId": "6b22c0bde2ed640e6d9af7a5" },
  "requestId": "a39482c8-31d5-40e3-b1d6-fd3889a76c47"
}
```

İhbar kaydı `failed` oldu. Servis açılınca aynı `messageId` ile yinelenen istek 200 döndü ve **aynı** kayıt `received` oldu; `statusHistory`: `pending → failed → pending → received`. Yeniden deneme aynı `clientReferenceNo` ile yapılır ([`decisions.md`](decisions.md) §13.3).

ml-service kapalıyken (gRPC `UNAVAILABLE`) `POST /api/v1/messages/analyze` → HTTP **503**, 2,0 sn ([`errors/rest-503-ml-unavailable.json`](protocol-comparison/errors/rest-503-ml-unavailable.json)):

```json
{
  "code": "ML_UNAVAILABLE",
  "message": "Sınıflandırma servisine ulaşılamıyor.",
  "details": null,
  "requestId": "f51c9748-33ba-4b6a-ba46-be98c1405fb8"
}
```

Kullanıcının mesaj sayısı istekten önce ve sonra aynı kaldı (1 → 1); servis açılınca aynı istek 200 döndü. Kural gereği hiçbir koleksiyona yazılmaz ([`api-conventions.md`](api-conventions.md) §6). Buradaki fark protokolün değil iş kuralının sonucudur: ihbar kullanıcının isteğidir ve saklanır (502, yeniden denenebilir), analiz ise sınıflandırma olmadan anlamsızdır (503, kayıt yok).

## 6. Sözleşme ve araç deneyimi

**WSDL'den çalışma anında istemci (SOAP).** Gateway istemciyi derleme adımı olmadan kurar: `soap.createClientAsync('contracts/wsdl/complaint.wsdl', { endpoint })`; `CreateComplaintAsync` ve `GetComplaintStatusAsync` yöntemleri WSDL'deki operasyonlardan üretilir ([`complaintSoapClient.js`](../gateway/src/clients/complaintSoapClient.js)). Kolay yanı: sözleşme değişince yalnızca dosya değişir. Zor yanları projede yaşandı ve [`services/complaint-soap/README.md`](../services/complaint-soap/README.md) "soap paketiyle ilgili bulgular" bölümüne yazıldı: Fault'un hata nesnesindeki yeri (`err.root.Envelope.Body.Fault`), eşzamanlı çağrılarda `lastRequest`'in paylaşılması (ham zarf `request` olayı ve `exchangeId` ile ayrıldı), `xsd:dateTime`'ın `Date`'e çevrilmesi. Paket isteği XSD'ye göre doğrulamaz; kısıtlar serviste ayrıca yazıldı ve bir test WSDL desenleriyle servis desenlerinin eşit kaldığını denetler.

**.proto'dan yükleme ya da kod üretme (gRPC).** İki yol da kullanılıyor. Gateway (Node) `.proto`'yu çalışma anında yükler: `loadSync(proto, { keepCase: true, enums: String, defaults: true })` ([`classifierClient.js`](../gateway/src/clients/classifierClient.js)). ml-service (Python) `grpc_tools.protoc` ile `gen/` altına stub üretir (`services/ml-service/scripts/gen_proto.sh`), üretilen dosyalar git'e girmez. Dikkat isteyen nokta alan adlarıdır: `keepCase` verilmezse Node tarafında `risk_score` `riskScore` olur. Aynı tuzak bu bölümün ölçüm betiğinde de görüldü: `protobufjs` varsayılanında snake_case alanlar sessizce boş kodlandı; betiğe geri çözme denetimi bu yüzden eklendi.

**OpenAPI'den belge (REST).** Gateway sözleşmeyi Swagger UI ile `/api/v1/docs` adresinde sunar (canlı yığında HTTP 200). Sözleşme CI'da `redocly lint` ve `npm run test:contracts` ile denetlenir; ön yüzün sahte kipindeki (MSW) işleyicilerin sözleşmedeki uçları karşıladığını `frontend/scripts/check-mocks.mjs` denetler. OpenAPI'den istemci kodu üretilmiyor; ön yüz axios çağrılarını elle yazar.

**Elle deneme kolaylığı:**

| Araç | REST | SOAP | gRPC |
|---|---|---|---|
| curl | Tek satır: `curl localhost:8080/health` | Mümkün ama zarf dosyası ve iki başlık gerekir ([`soap-examples.md`](soap-examples.md) §4) | Kullanılamaz (ikili gövde, HTTP/2 trailer) |
| Grafik araç | Swagger UI (`/api/v1/docs`) | SoapUI 5.10.1: WSDL'i içe aktarınca iki operasyon için örnek istek kendiliğinden gelir; proje dosyası [`complaint-soapui-project.xml`](../services/complaint-soap/soapui/complaint-soapui-project.xml) | – |
| Komut satırı aracı | curl | curl | grpcurl: sunucuda reflection açık olduğu için `.proto` vermeden çağrılabilir; örnek komut [`grpc-contract.md`](grpc-contract.md) |
| Sözleşmeyi canlı servisten okuma | `/api/v1/docs` | `GET /complaint?wsdl` (11.546 bayt, depodaki dosyanın aynısı) | `grpcurl -plaintext localhost:50051 list` (reflection) |

Sonuç: Elle denemesi en kolay olan REST'tir. SOAP, SoapUI sayesinde arayüzden kolay; komut satırında zahmetli. gRPC'de grpcurl ve reflection olmadan deneme pratikte yapılamaz.

## 7. Seçim gerekçeleri ve 6 katmandaki yerleri

> **Taslak.** Kart, bu bölümün Kişi 1 (gRPC) ve Kişi 2 (REST, gateway) ile gözden geçirilmesini ister; gözden geçirme ve onay PR'da yapılır.

**ML için gRPC: ClassifierService, "3. İş hizmeti".** Gateway her analizde ml-service'i bir kez çağırır ve bu çağrı analiz yanıtının kritik yolundadır. Sözleşme küçüktür ve iki farklı dil arasındadır (Node istemci, Python sunucu): `.proto` her iki dil için tip güvenli kod verir. İleti ikilidir ve küçüktür (§3'teki ihbar örneğinde JSON'un %73'ü). Deadline (2 sn) ve durum kodları (`UNAVAILABLE`, `DEADLINE_EXCEEDED`, `INVALID_ARGUMENT`) gateway'in 503/504/400 eşlemesine doğrudan karşılık gelir. Tarayıcıdan erişim gerekmez, servis yalnız iç ağdadır. Python modeli ve ml-service kodu "5. Bileşen gerçekleme", model dosyası ve konteyner "6. Operasyonel bileşenler" katmanındadır.

**Kurum ihbarı için SOAP: ComplaintService, "3. İş hizmeti".** Karşı taraf bir kamu kurumunu temsil eder. Kurumlar arası entegrasyonda sözleşmenin tek, makinece okunur ve kesin tipli olması beklenir: WSDL operasyonları, XSD alan kısıtlarını ve `ComplaintFault` hata sözleşmesini tek dosyada verir; karşı taraf istemcisini bu dosyadan üretir (gateway çalışma anında üretir, SoapUI içe aktarır). Ek boyut (§3) ve birkaç milisaniyelik istemci yükü (§4.2) ihbar gibi seyrek bir işlemde önemsizdir. Kurum tarafı bir benzetimdir: complaint-soap'ın kodu "5. Bileşen gerçekleme", kurum sistemi ve `institution_complaints` "6. Operasyonel bileşenler" katmanındadır.

**Ön yüz için REST: gateway'deki iş prosesleri, "2. İş prosesi".** Ön yüz (Vue panelleri, "1. İşletme alanı") tarayıcıda çalışır; tarayıcının doğal konuştuğu dil HTTP ve JSON'dur, gRPC için ek vekil, SOAP için elle zarf gerekirdi. Ön yüz gateway'deki üç sürece (mesaj analizi `POST /api/v1/messages/analyze`, ihbar `POST /api/v1/complaints`, aile uyarısı) REST ile ulaşır. family, stats, education, admin ve notifications REST hizmetleri "3. İş hizmeti" katmanındadır. Hatalar tek gövdeyle (`{code, message, details, requestId}`) döner, Swagger UI ile belgelenir.

**Dahili REST: notification gönderimi ve link-check, "4. Altyapı hizmetleri".** Gateway bu iki servisi iç ağda dahili REST ile çağırır (`POST /internal/notifications`, `POST /internal/link-check`). İkisi de yan işlerdir: ulaşılamazlarsa analiz sürer (`familyNotified: false`, link `verdict: unknown`). Bunlar için gRPC'nin tip güvencesi ya da SOAP'ın resmî sözleşmesi gerekmedi; ekibin geri kalanıyla aynı araçlar (Express, curl) yeterli oldu.

Özetle: hangi protokolün seçildiğini ileti boyutu ya da gecikme değil, **karşı taraf** belirledi. Tarayıcı için REST, dil sınırını geçen sıcak yol için gRPC, kurumlar arası resmî sözleşme için SOAP.

## 8. Sınırlamalar

- **Kurum servisi benzetimdir.** complaint-soap gerçek bir kuruma bağlı değildir; aynı Docker ağında çalışır. Gerçek kurumda ağ gecikmesi, TLS, WS-Security gibi ek yükler olur; bunlar ölçülmedi. Durum ilerlemesi zamanlayıcıyla yapılır (`STATUS_STEP_SECONDS`, §4).
- **Uçlar farklı iş yapar; süreler birebir kıyaslanamaz.** `GetComplaintStatus` MongoDB'den bir kayıt okur, `ClassifyMessage` sınıflandırma yapar, `POST /messages/analyze` beş adımlık bir orkestrasyondur. Tablolar protokolleri değil, bu projedeki çağrıları karşılaştırır.
- **Tek makine, küçük örneklem.** Her koşu 100 çağrıdır; §4.1'in `real` ölçümü iki kez, ötekiler bir kez koşuldu; istemci ve servisler aynı dizüstü bilgisayarda, Windows üzerinde Docker Desktop port yönlendirmesiyle konuştu. Makinede ilgisiz başka konteynerler de çalışıyordu. Milisaniye altı farklar gürültü düzeyindedir.
- **Kipler.** §4.1 `MODEL_BACKEND=real` ve `SAFE_BROWSING_MODE=mock` ile, hız sınırı kapalıyken alındı; örnek mesajın bağlantısı kara listede olduğu için dış API'ye gidilmedi. §4.2 `MODEL_BACKEND=stub` iken alındı.
- **Boyut ölçümü yalnız gövdeyi kapsar.** HTTP/1.1 başlıkları (SOAP'ta `SOAPAction` dahil) ve HTTP/2 başlık sıkıştırması (HPACK) sayılmadı. Protobuf ölçümü projede kullanılmayan geçici bir `.proto` ile yapıldı; gerçek bir Protobuf sözleşmesi enum ve `Timestamp` kullanarak daha da küçük olurdu.
- **Ulaşılamayan servis süreleri (§5.2) tek denemedir**; gecikme ölçümü olarak okunmamalıdır.

## 9. ORT-06 sunumu için tek slayt özet

| | REST | SOAP | gRPC |
|---|---|---|---|
| Projede | Ön yüz → gateway; dahili link-check, notification | gateway → ComplaintService (kurum benzetimi) | gateway → ClassifierService (ml-service) |
| Katman | 2. İş prosesi, 3. İş hizmeti; dahili REST 4. Altyapı hizmetleri | 3. İş hizmeti | 3. İş hizmeti |
| Sözleşme | OpenAPI (`gateway.yaml`) | WSDL + XSD (`complaint.wsdl`) | `.proto` (`classifier.proto`) |
| Biçim / taşıma | JSON / HTTP 1.1 | XML zarfı / HTTP 1.1 | Protobuf (ikili) / HTTP/2 |
| Aynı ihbar, istek | 300 B | 669 B (×2,2) | 220 B (×0,7) |
| Gecikme, ort. / p95 (gerçek model) | analyze: 15,2 / 20,7 ms | GetComplaintStatus: 2,4 / 3,2 ms | ClassifyMessage: 3,0 / 3,5 ms |
| Geçersiz istek | 400 `VALIDATION_ERROR` | 500 Fault `INVALID_REQUEST` | `INVALID_ARGUMENT` |
| Neden | Tarayıcı doğal konuşur | Kurumlar arası resmî sözleşme | Diller arası, hızlı, tip güvenli sıcak yol |

## Ek A. Ham örnekler ve sonuç dosyaları

[`protocol-comparison/`](protocol-comparison/) klasörü:

| Dosya | İçerik |
|---|---|
| `sample-complaint.json` | Ölçümde kullanılan ihbar verisi |
| `complaint-measure.proto` | Yalnızca ölçüm amaçlı geçici Protobuf tanımı (sözleşme değil) |
| `samples/complaint-request.json`, `.soap.xml`, `.pb`, `.pb.hex.txt` | İstek: JSON, SOAP istemcisinin gönderdiği zarf, Protobuf ikili ve onaltılık dökümü |
| `samples/complaint-response.json`, `.soap.xml`, `.pb`, `.pb.hex.txt` | Yanıt: aynı dört biçim; SOAP zarfı servisin gerçek yanıtı |
| `errors/rest-400-validation-error.json` | §5.1 REST çıktısı (durum, başlıklar, gövde) |
| `errors/soap-invalid-request.request.xml`, `.response.xml` | §5.1 SOAP istek ve Fault zarfı |
| `errors/grpc-invalid-argument.json` | §5.1 gRPC istek ve durum |
| `errors/rest-502-complaint-service-unavailable.json`, `errors/rest-503-ml-unavailable.json` | §5.2 yanıtlar, kayıt durumu ve servis açılınca yeniden deneme |
| `results/size.json` | §3 boyutlar, makine bilgisi |
| `results/latency-*.json` | §4 istatistikler, koşullar ve 100 ham süre |
| `results/2026-12-26/*.json` | §4.1 SOAP ölçümü ve denetim koşuları (ikinci koşu, stub) |
| `results/errors.json` | §5.1 özet |

## Ek B. Yeniden üretme

Yığın ayaktayken (gateway 8080, complaint-soap 8001, ml-service 50051), depo kökünde `npm ci` sonrası:

```bash
node docs/protocol-comparison/measure-size.mjs
node docs/protocol-comparison/measure-latency.mjs soap-status   # ayrıca: soap-raw | rest-health | rest-me | rest-analyze | grpc-classify
node docs/protocol-comparison/capture-errors.mjs
node docs/protocol-comparison/capture-unavailable.mjs            # complaint-soap ve ml-service'i kısa süre durdurur, sonra açar
```

Gerçek model için `services/ml-service/models/v1.0/` (`model.joblib`, `metadata.json`) yerinde, `.env` içinde `MODEL_BACKEND=real` olmalı ve seed yüklenmelidir. `rest-analyze` için gateway'i `ANALYZE_RATE_LIMIT=0` ile başlatın; varsayılan sınır 100 çağrıyı keser. Sonuç `results/latency-<hedef>-real.json` dosyasına yazılır.

`GATEWAY_URL`, `COMPLAINT_SOAP_URL` ve `ML_SERVICE_ADDRESS` ortam değişkenleri varsayılan adresleri değiştirir. `capture-unavailable.mjs` yalnız yerel test yığınında koşar: konteyner durdurmadan önce `GATEWAY_URL`'in yerel adres (`localhost`, `127.0.0.1`, `::1`) olduğunu ve portunun durdurulacak projenin gateway konteynerinin yayımladığı portla aynı olduğunu denetler, tutmazsa hiçbir şeye dokunmadan çıkar. Proje adı `COMPOSE_PROJECT_NAME` (varsayılan `fraudshield`). `rest-me`, `rest-analyze`, `capture-errors.mjs` ve `capture-unavailable.mjs` her koşuda `@example.test` uzantılı geçici bir kullanıcı açar; e-posta ve parola rastgele üretilir, hiçbir dosyaya yazılmaz. `measure-size.mjs` ve `soap-*` hedefleri sabit `clientReferenceNo` kullanır, yeniden koşunca kurum tarafında yeni kayıt açılmaz.
