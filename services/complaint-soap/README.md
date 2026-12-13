# complaint-soap

Kurum ihbar servisi (Kişi 3). SOAP 1.1, document/literal wrapped; sözleşme [`contracts/wsdl/complaint.wsdl`](../../contracts/wsdl/complaint.wsdl), örnek zarflar [`docs/soap-examples.md`](../../docs/soap-examples.md).

> **Durum: K3-05.** İhbarlar `fraudshield` veritabanındaki `institution_complaints` koleksiyonuna yazılır; kurum tarafı başka koleksiyon kullanmaz. Durum zamanlayıcısı ve elle ilerletme betiği vardır. Gateway'deki SOAP istemcisi K3-08'de gelir.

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

Compose ile: depo kökünde `docker compose up -d --build complaint-soap` (önce `mongo` sağlıklı olur). Yerel `npm start` için `MONGO_URI` gerekir; servis veritabanına bağlanamazsa açılmaz.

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
| `STATUS_STEP_SECONDS` | `60` | Durumun bir adım ilerleme süresi; demo için kısaltın (ör. `5`) |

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

Yanıttaki `complaintNo` ile `GetComplaintStatus` çağrılır (gövde ve `SOAPAction` `docs/soap-examples.md` §2'deki gibi). Aynı `create.xml` ikinci kez gönderilince aynı numara döner. Bilinmeyen numara (`CMP-2026-00000000`) HTTP 500 ve `ComplaintFault` zarfı döndürür.

## SoapUI

Hazır proje: [`soapui/complaint-soapui-project.xml`](soapui/complaint-soapui-project.xml) (SoapUI 5.10.1; *File → Import Project*). WSDL çalışan servisten (`http://localhost:8001/complaint?wsdl`) SoapUI'ın kendi içe aktarıcısıyla alındı; hatasız aktarıldı ve iki operasyon için örnek istek üretildi. Projede gizli değer yoktur.

Her koşu `clientReferenceNo` değerini test kurulum betiğinde yeniden üretir; proje art arda çalıştırılabilir.

| Test adımı | Doğrulamalar |
|---|---|
| 1 CreateComplaint - yeni ihbar | SOAP Response, Schema Compliance, Not SOAP Fault, `complaintNo` deseni |
| 2 complaintNo aktar | Property Transfer: yanıttaki numara test durumunun `complaintNo` özelliğine |
| 3 GetComplaintStatus - kayıtlı numara | SOAP Response, Schema Compliance, Not SOAP Fault, `status = RECEIVED` |
| 4 CreateComplaint - aynı referans | SOAP Response, Not SOAP Fault, aynı `complaintNo` |
| 5 CreateComplaint - eksik alan | SOAP Fault, `ComplaintFault.code = INVALID_REQUEST` |
| 6 GetComplaintStatus - bilinmeyen numara | SOAP Fault, `ComplaintFault.code = COMPLAINT_NOT_FOUND` |

Komut satırından (servis açıkken): `"C:\Program Files\SmartBear\SoapUI-5.10.1\bin\testrunner.bat" -r services\complaint-soap\soapui\complaint-soapui-project.xml`. Son koşu (iki kez art arda): 6 adım, 15 doğrulama, 0 hata. *Schema Compliance* yanıtları WSDL'deki XSD'ye göre denetler.

Sıfırdan denemek için: *File → New SOAP Project*, *Initial WSDL* = `http://localhost:8001/complaint?wsdl`. Kanıt paketi (ekran görüntüleri, zarflar) K3-10'da bu projeyle alınır.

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
