# complaint-soap

Kurum ihbar servisi (Kişi 3). SOAP 1.1, document/literal wrapped; sözleşme [`contracts/wsdl/complaint.wsdl`](../../contracts/wsdl/complaint.wsdl), örnek zarflar [`docs/soap-examples.md`](../../docs/soap-examples.md).

> **Durum: K3-10.** İhbarlar `fraudshield` veritabanındaki `institution_complaints` koleksiyonuna yazılır; kurum tarafı başka koleksiyon kullanmaz. Durum zamanlayıcısı ve elle ilerletme betiği vardır. Gateway'deki SOAP istemcisi `gateway/src/clients/complaintSoapClient.js` (K3-08), durum eşitleme işi `gateway/src/jobs/complaintStatusSync.js`. SoapUI projesi ve kanıt paketi: [`soapui/`](soapui/), [`docs/evidence/soap/`](../../docs/evidence/soap/).

| | |
|---|---|
| Port | 8001 (`PORT`) |
| SOAP ucu | `POST /complaint` |
| WSDL | `GET /complaint?wsdl` |
| Sağlık | `GET /health` → 200 `{"status":"ok","service":"complaint-soap","mongo":"up"}`; MongoDB'ye ulaşılamazsa 503 ve `"mongo":"down"` |
| Servis / port / operasyonlar | `ComplaintService` / `ComplaintPort` / `CreateComplaint`, `GetComplaintStatus` |

## Davranış

**CreateComplaint**
- Alanlar doğrulanır; ihlalde `INVALID_REQUEST` (`soap:Client`) döner ve ileti hangi alanın neden reddedildiğini söyler. Kurallar WSDL'deki kısıtlardır; `clientReferenceNo` ve `category` desenleri veritabanı doğrulayıcısıyla (Kişi 4, `db/init/01-collections.js`) da aynıdır (#96):

  | Alan | Kural |
  |---|---|
  | `clientReferenceNo` | 24 karakterlik küçük harfli onaltılık kimlik, `[a-f0-9]{24}` (gateway'deki `messages` kaydının kimliği) |
  | `reportedNumber` | 1-254 karakter, satır sonu ve denetim karakteri yok |
  | `messageText` | 1-2000 karakter (kod noktası sayılır, Türkçe harfler bir karakterdir), yalnızca boşluk olamaz |
  | `category` | En çok 64 karakter, `scam_categories.slug` biçimi: küçük harf, rakam, tire (`[a-z0-9]+(-[a-z0-9]+)*`) |
  | `reporterId` | 1-64 karakter |
- `complaintNo` `CMP-<UTC yılı>-<8 karakter>` biçiminde rastgele üretilir (`crypto.randomInt`, A-Z ve 0-9). Belge sayılarak numara verilmez; benzersizliği `complaintNo_1` indeksi korur, çakışmada yeni numara üretilir (en çok 5 deneme).
- **Aynı `clientReferenceNo` ikinci kez gelirse yeni kayıt açılmaz:** var olan kaydın `complaintNo`, `status` ve `receivedAt` değerleri döner, ilk kayıt değişmez. Eşzamanlı iki istekte de `clientReferenceNo_1` benzersiz indeksi tek belge bırakır; ikinci istek yinelenen anahtar hatasını yakalayıp var olan kaydı okur.

**GetComplaintStatus**
- Kayıt varsa `status` ve `updatedAt`; yoksa `COMPLAINT_NOT_FOUND`. Biçimi bozuk numara `INVALID_REQUEST` alır.

**Durum zamanlayıcısı**
- `STATUS_STEP_SECONDS` (varsayılan 60) süresince aynı durumda kalan kayıt bir adım ilerler: `RECEIVED → IN_REVIEW → RESOLVED`. Kontrol aralığı adımın yarısıdır (1-10 sn). Bir turda aynı kayıt iki adım atlamaz. `RESOLVED` ve `REJECTED` son durumdur, dokunulmaz.
- `REJECTED` yalnızca elle verilir:

  ```bash
  docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX            # bir sonraki adım
  docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX REJECTED   # verilen durum
  ```
  Geri gidiş ve son durumdan değişiklik reddedilir (çıkış kodu 1). Betik kaydı yalnızca okuduğu durumdaysa günceller; araya zamanlayıcı girerse üzerine yazmaz.

**Hatalar**
- Bütün Fault'lar `src/fault.js` içindeki tek yardımcıdan geçer. Beklenmeyen her hata (MongoDB kesintisi dahil) `INTERNAL_ERROR` (`soap:Server`) olur; iç ayrıntı yanıtta yer almaz, yalnızca loga yazılır.

**Veri katmanı**
- Koleksiyona erişen tek dosya `src/repository.js`; resmî `mongodb` sürücüsünü kullanır. Kurum dış bir sistem olarak ele alındığı için servis `packages/db-models` paketine bağlanmaz (`docs/decisions.md` §13.7, #95). Belgenin kuralı Kişi 4'ün doğrulayıcısıdır (`db/init/01-collections.js`); servis yazmadan önce aynı kuralları kendisi denetler.
- Açılışta `complaintNo_1` ve `clientReferenceNo_1` benzersiz indeksleri `createIndexes` ile istenir. Kişi 4'ün init betiği çalışmış bir veritabanında bu bir şey değiştirmez; çalışmamış bir geliştirme ortamında tekrar kontrolünün dayandığı benzersizliği sağlar.

## Çalıştırma

```bash
npm ci             # depo kökünde: bağımlılıklar kök package-lock.json'dan (npm workspace)
cd services/complaint-soap
npm start          # http://localhost:8001
npm run lint
npm test           # 21 birim testi: gerçek HTTP ve WSDL istemcisi, bellekteki depo
npm run test:integration  # 5 test, gerçek MongoDB (aşağıya bakın)
npm run try:client # iki operasyon + Fault; ham zarfları basar
npm run advance-status -- CMP-2026-XXXXXXXX [REJECTED]
```

Compose ile: depo kökünde `docker compose up -d --build complaint-soap` (önce `mongo` sağlıklı olur). Servis `.env`'deki `MONGO_URI_COMPLAINT_SOAP` ile `complaint_soap_rw` kullanıcısı olarak bağlanır. Yerel `npm start` için `MONGO_URI` gerekir; servis veritabanına bağlanamazsa açılmaz.

**`STATUS_STEP_SECONDS`.** Compose değeri `.env`'den alır (`STATUS_STEP_SECONDS=60`, `.env.example`). Demo ve kanıtlar varsayılan 60 sn ile alınır; durum değişimi sahnede elle ilerletme betiğiyle tetiklenir. Geliştirirken kısa adım istenirse yalnız bu servis yeniden oluşturulur:

```bash
STATUS_STEP_SECONDS=5 docker compose up -d complaint-soap   # .env'deki değeri bu komut için ezer
docker compose exec complaint-soap printenv STATUS_STEP_SECONDS
```

Gateway'in eşitleme işi açık ihbarları 60 sn'de bir sorar (`docs/decisions.md` §5); kurum tarafındaki değişikliğin `complaints.statusHistory[]` ve `COMPLAINT_STATUS_CHANGED` bildirimine yansıması bu yüzden en çok bir tur (60 sn) sürer.

**Elle ilerletme (demo).** Betik konteynerde servisin kendi `MONGO_URI`'siyle çalışır; ayrıntılı kurallar yukarıda, *Durum zamanlayıcısı* altında.

```bash
docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX            # RECEIVED → IN_REVIEW → RESOLVED
docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX REJECTED   # yalnız elle
# CMP-2026-XXXXXXXX: RECEIVED → IN_REVIEW (2026-12-14T20:27:37Z)       başarı: çıkış kodu 0
# Değiştirilmedi: REJECTED son durumdur, değiştirilemez                 ret: çıkış kodu 1
```

Sonuç GetComplaintStatus ile okunur (aşağıda *curl ile deneme*); örnek koşu [`docs/evidence/soap/07-advance-status.txt`](../../docs/evidence/soap/07-advance-status.txt).

**Entegrasyon testleri** ayrı bir veritabanında çalışır; adresteki veritabanı test başında ve sonunda boşaltılır, `fraudshield` verilirse test baştan durur. Aynı veritabanına Kişi 4'ün doğrulayıcısı kurulmuşsa belgelerin ondan geçtiği de denenir.

```bash
TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/fraudshield_k3_test?authSource=admin" npm run test:integration
```

Denenenler: benzersiz indeksler, aynı referansla eşzamanlı 10 istekte tek belge, Kişi 4'ün `$jsonSchema` doğrulayıcısı, zamanlayıcı turu, `advance-status` betiği (REJECTED ve son durum).

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8001` | Dinlenen port |
| `HOST` | `0.0.0.0` | Dinlenen adres |
| `WSDL_PATH` | `../../contracts/wsdl/complaint.wsdl` | Yayımlanan sözleşme dosyası |
| `LOG_LEVEL` | `info` | `debug` ham SOAP zarflarını da yazar (`messageText` kısaltılmış) |
| `MONGO_URI` | (zorunlu) | Compose'da `.env`'deki `MONGO_URI_COMPLAINT_SOAP` (kullanıcı `complaint_soap_rw`) |
| `STATUS_STEP_SECONDS` | `60` | Durumun bir adım ilerleme süresi. Demo 60 ile yapılır, değişim elle ilerletmeyle tetiklenir; geliştirmede kısaltılabilir (ör. `5`, yukarıya bakın) |

## curl ile deneme

```bash
curl -s "http://localhost:8001/complaint?wsdl" | head -5

cat > create.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000051</clientReferenceNo>
      <reportedNumber>+905550000123</reportedNumber>
      <messageText>Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz.</messageText>
      <category>credential-request</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>
XML

curl -s -X POST http://localhost:8001/complaint \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:fraudshield:complaint:v1/CreateComplaint"' \
  -H 'X-Request-Id: demo-1' \
  --data-binary @create.xml
```

Yanıttaki `complaintNo` ile `GetComplaintStatus`:

```bash
cat > status.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetComplaintStatus xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-XXXXXXXX</complaintNo>
    </GetComplaintStatus>
  </soap:Body>
</soap:Envelope>
XML

curl -s -X POST http://localhost:8001/complaint \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:fraudshield:complaint:v1/GetComplaintStatus"' \
  -H 'X-Request-Id: demo-2' \
  --data-binary @status.xml
# <GetComplaintStatusResponse …><status>RECEIVED</status><updatedAt>2026-12-14T20:27:33Z</updatedAt></GetComplaintStatusResponse>
```

Aynı `create.xml` ikinci kez gönderilince aynı numara döner. Bilinmeyen numara (`CMP-2026-00000000`) ve eksik alan HTTP 500 ile `ComplaintFault` zarfı döndürür (`COMPLAINT_NOT_FOUND`, `INVALID_REQUEST`). Başlıklarıyla ham örnekler: [`docs/evidence/soap/`](../../docs/evidence/soap/).

## SoapUI

Hazır proje: [`soapui/complaint-soapui-project.xml`](soapui/complaint-soapui-project.xml) (SoapUI 5.10.1; *File → Import Project*). WSDL çalışan servisten (`http://localhost:8001/complaint?wsdl`) SoapUI'ın kendi içe aktarıcısıyla alındı; hatasız aktarıldı ve iki operasyon için örnek istek üretildi. Projede gizli değer yoktur.

Test takımı *ComplaintService (K3-10)*; her durum kendi başına koşabilir. `clientReferenceNo` her koşuda test durumunun kurulum betiğinde yeniden üretilir, proje art arda çalıştırılabilir.

| Test durumu | Adımlar | Doğrulamalar |
|---|---|---|
| 1 Geçerli CreateComplaint | CreateComplaint | SOAP Response, Schema Compliance, Not SOAP Fault, `complaintNo` deseni `^CMP-[0-9]{4}-[A-Z0-9]{8}$`, `status = RECEIVED`, `receivedAt` var, Response SLA |
| 2 Eksik alan (category yok) | CreateComplaint | SOAP Fault, Schema Compliance, `faultcode = soap:Client`, `ComplaintFault.code = INVALID_REQUEST`, iletide alan adı, Response SLA |
| 3 Tekrarlanan clientReferenceNo | CreateComplaint → complaintNo aktar → aynı referansla CreateComplaint | ilk adım 1'deki gibi; ikincide Schema Compliance, Not SOAP Fault, aynı `complaintNo`, Response SLA |
| 4 Geçerli GetComplaintStatus | CreateComplaint → complaintNo aktar → GetComplaintStatus | Schema Compliance, Not SOAP Fault, `status = RECEIVED`, `updatedAt` var, Response SLA |
| 5 Bilinmeyen complaintNo | GetComplaintStatus (`CMP-2026-00000000`) | SOAP Fault, Schema Compliance, `faultcode = soap:Client`, `ComplaintFault.code = COMPLAINT_NOT_FOUND`, Response SLA |

Yanıt süresi sınırı proje özelliği `responseSlaMs` (varsayılan 2000 ms); komut satırında `-PresponseSlaMs=500` ile değiştirilir. *Schema Compliance* yanıtları (Fault ayrıntısı dahil) WSDL'deki XSD'ye göre denetler.

Komut satırından (servis açıkken, depo kökünde):

```text
& "C:\Program Files\SmartBear\SoapUI-5.10.1\bin\testrunner.bat" -r services\complaint-soap\soapui\complaint-soapui-project.xml   # Windows PowerShell (cmd'de baştaki & olmadan)
<SoapUI>/bin/testrunner.sh -r services/complaint-soap/soapui/complaint-soapui-project.xml                                        # Linux/macOS
```

Son koşu (2026-12-14, compose yığınına karşı): 5 test durumu, 9 adım, 39 doğrulama, 0 hata ([`docs/evidence/soap/11-soapui-testrunner.txt`](../../docs/evidence/soap/11-soapui-testrunner.txt)). Git Bash'ten boşluklu yoldaki `testrunner.bat` doğrudan çağrılamıyor; kanıt betiği bunu PowerShell üzerinden yapar.

Sıfırdan denemek için: *File → New SOAP Project*, *Initial WSDL* = `http://localhost:8001/complaint?wsdl`.

## Kanıt paketi

```bash
# depo kökünde, yığın ayaktayken; klasör verilmezse geçici klasöre yazar
bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
SOAPUI_TESTRUNNER='<testrunner yolu>' bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap   # SoapUI koşusuyla
node services/complaint-soap/scripts/evidence-complaint-flow.mjs > docs/evidence/soap/17-gateway-complaint-flow.txt   # gateway'den geçen gerçek ihbar (~1 dk)
ENV_FILE=.env bash services/complaint-soap/scripts/evidence-db-users.sh docs/evidence/mongo/k3-10-service-users  # DB kullanıcıları
```

`evidence-soap.sh` WSDL'i, iki operasyonun ve iki Fault'un ham zarflarını `curl -v` başlıklarıyla, elle ilerletmeyi, bu koşunun loglarını (`X-Request-Id` ile süzülmüş), `/health` yanıtlarını ve SOAP yolundaki sahte yol taramasını yazar. `evidence-complaint-flow.mjs` gateway'den gerçek bir ihbar açar, elle ilerletir ve gateway, complaint-soap ve notification loglarını aynı `requestId` ile yan yana yazar; `STATUS_STEP_SECONDS` 60 ya da üstü olmalıdır. `evidence-db-users.sh` servislerin hangi DB kullanıcısıyla bağlandığını ve yazma yetkisini veri değiştirmeden sınar; parolaları `.env`'den okur, dosyaya yazmaz. Dosya listesi ve bulgular: [`docs/evidence/soap/README.md`](../../docs/evidence/soap/README.md), [`docs/evidence/mongo/k3-10-service-users/README.md`](../../docs/evidence/mongo/k3-10-service-users/README.md). SoapUI arayüzünün ekran görüntüleri elle alınır.

## soap paketiyle ilgili bulgular (soap 1.14.2, denenerek doğrulandı)

Gateway'deki SOAP istemci modülü (K3-08) bu bulgulara dayanır; komut: `npm run try:client`.

- **Fault'un hata nesnesindeki yeri.** `client.XAsync()` Fault'ta reddeder; hata nesnesinin alanları `root`, `response`, `body`'dir:
  - `err.root.Envelope.Body.Fault` → `{faultcode, faultstring, detail: {ComplaintFault: {code, message}}}`
  - `err.response.status` → HTTP durumu (500), `err.body` → ham yanıt zarfı
  - `err.message` → `soap:Client: <faultstring>: {…detail JSON…}` (ayrıştırmak için kullanılmaz)
- **Ham zarflar.** Her çağrıdan sonra `client.lastRequest` ve `client.lastResponse` ham XML metnini taşır (Fault'ta da dolar). `rawSoapEnvelope {request, response}` buradan alınır. İstemci tekil olduğu için iki alan eşzamanlı çağrılarda karışabilir; K3-08'de çağrı başına okunacak biçimde ele alınır.
- **Sonuç tipleri.** `xsd:dateTime` alanları `Date` nesnesi olarak gelir; `status` ve `complaintNo` metindir. İstemci `pattern`/`enumeration` kısıtlarını **denetlemez**; sunucu tarafı da XSD'ye göre denetlemez, doğrulama `src/validation.js` içindedir.
- **Yalnızca boşluk olan öğe.** Paket `<messageText>   </messageText>` öğesini hiç gelmemiş sayar; servis bunu `zorunlu` diye reddeder.
- **Async metotlar.** Servis metodu Promise dönebilir; paket sonucu bekler, `Fault` taşıyan hatayı Fault zarfına çevirir.
- **Fault'un HTTP durumu.** Paket, `statusCode` verilmezse Fault'u HTTP 200 ile yollar. `src/fault.js` her Fault'a `statusCode: 500` koyar (SOAP 1.1 kuralı).
- **Fault ayrıntısının ad alanı.** Paket `detail` altındaki öğeyi ad alansız yazar; `src/fault.js` `ComplaintFault` öğesine `xmlns="urn:fraudshield:complaint:v1"` özniteliğini kendisi ekler.
- **Servis metodu imzası.** `(args, callback, headers, req)`; `X-Request-Id` başlığı `req.headers['x-request-id']` ile okunur.
- **Gövde ayrıştırıcı tuzağı.** Paket `/complaint` gövdesini akıştan ham okur. Uygulamaya genel `express.json()` ya da `express.text()` eklenmez (`src/app.js`); testlerdeki ham zarf isteği bunu sınar.
- **Bozuk XML.** Ayrıştırılamayan gövdede paket kendi Fault'unu döndürür (`faultcode: 500`, `faultstring: Invalid XML`); bu yanıt `ComplaintFault` ayrıntısı taşımaz. İstemci modülü `detail.ComplaintFault` yoksa hatayı `INTERNAL_ERROR` sayar.

## Loglar

pino, JSON satırları. Her operasyon `requestId` (gateway'in `X-Request-Id` başlığı), `operation` ve ilgili anahtarla (`clientReferenceNo` ya da `complaintNo`) loglanır. Mesaj metni `info` düzeyinde loglanmaz; `debug` düzeyindeki ham zarflarda `messageText` ilk 40 karakterle kısaltılır. Zamanlayıcı yalnızca bir kaydı ilerlettiği turda log yazar.
