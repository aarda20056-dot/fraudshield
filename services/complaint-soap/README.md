# complaint-soap

Kurum ihbar servisi (Kişi 3). SOAP 1.1, document/literal wrapped; sözleşme [`contracts/wsdl/complaint.wsdl`](../../contracts/wsdl/complaint.wsdl), örnek zarflar [`docs/soap-examples.md`](../../docs/soap-examples.md).

> **Durum: iskelet (K3-03).** WSDL, SOAP zarfı ve HTTP taşıması gerçektir; yalnızca yanıttaki veri sabittir. Kayıt (`institution_complaints`), doğrulama ve durum zamanlayıcısı K3-05'te gelir. Bu aşamada MongoDB kullanılmaz.

| | |
|---|---|
| Port | 8001 (`PORT`) |
| SOAP ucu | `POST /complaint` |
| WSDL | `GET /complaint?wsdl` |
| Sağlık | `GET /health` → `{"status":"ok","service":"complaint-soap"}` |
| Servis / port / operasyonlar | `ComplaintService` / `ComplaintPort` / `CreateComplaint`, `GetComplaintStatus` |

## Sabit yanıtlar (iskelet)

| Çağrı | Yanıt |
|---|---|
| `CreateComplaint` (her gövde) | `complaintNo: CMP-2026-STUB0001`, `status: RECEIVED`, `receivedAt: 2026-01-01T09:00:00Z` |
| `GetComplaintStatus {complaintNo: CMP-2026-STUB0001}` | `status: RECEIVED`, `updatedAt: 2026-01-01T09:00:00Z` |
| `GetComplaintStatus` (başka her numara) | `ComplaintFault {code: COMPLAINT_NOT_FOUND}`, HTTP 500 |

Ön yüzdeki MSW sahteleri ve gateway testleri bu alan adlarını kullanır.

## Çalıştırma

```bash
cd services/complaint-soap
npm ci
npm start          # http://localhost:8001
npm test           # 7 test: gerçek HTTP, WSDL'den üretilen istemci, ham zarf
npm run try:client # iki operasyon + Fault; ham zarfları basar
```

Compose ile: depo kökünde `docker compose up -d --build complaint-soap`.

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8001` | Dinlenen port |
| `HOST` | `0.0.0.0` | Dinlenen adres |
| `WSDL_PATH` | `../../contracts/wsdl/complaint.wsdl` | Yayımlanan sözleşme dosyası |
| `LOG_LEVEL` | `info` | `debug` ham SOAP zarflarını da yazar |

## curl ile deneme

```bash
curl -s "http://localhost:8001/complaint?wsdl" | head -5

cat > request.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetComplaintStatus xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-STUB0001</complaintNo>
    </GetComplaintStatus>
  </soap:Body>
</soap:Envelope>
XML

curl -s -i -X POST http://localhost:8001/complaint \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:fraudshield:complaint:v1/GetComplaintStatus"' \
  -H 'X-Request-Id: demo-1' \
  --data-binary @request.xml
```

`complaintNo` değerini `CMP-2026-00000000` yapınca aynı komut HTTP 500 ve `ComplaintFault` zarfı döndürür. `CreateComplaint` için gövde ve `SOAPAction` `docs/soap-examples.md` §1'deki gibidir.

## SoapUI

Hazır proje: [`soapui/complaint-soapui-project.xml`](soapui/complaint-soapui-project.xml) (SoapUI 5.10.1; *File → Import Project*). WSDL çalışan servisten (`http://localhost:8001/complaint?wsdl`) SoapUI'ın kendi içe aktarıcısıyla alındı; hatasız aktarıldı ve iki operasyon için örnek istek üretildi. Projede gizli değer yoktur.

| Test adımı | Doğrulamalar |
|---|---|
| CreateComplaint - geçerli | SOAP Response, Schema Compliance, Not SOAP Fault, `complaintNo` deseni |
| GetComplaintStatus - bilinen numara | SOAP Response, Schema Compliance, Not SOAP Fault |
| GetComplaintStatus - bilinmeyen numara | SOAP Fault, `COMPLAINT_NOT_FOUND` |

Komut satırından (servis açıkken): `"C:\Program Files\SmartBear\SoapUI-5.10.1\bin\testrunner.bat" -r services\complaint-soap\soapui\complaint-soapui-project.xml`. Son koşu: 3 adım, 9 doğrulama, 0 hata. *Schema Compliance* yanıtları WSDL'deki XSD'ye göre denetler.

Sıfırdan denemek için: *File → New SOAP Project*, *Initial WSDL* = `http://localhost:8001/complaint?wsdl`. Tam test projesi (eksik alan, tekrarlanan `clientReferenceNo`) K3-10'da bu dosyaya eklenir.

## soap paketiyle ilgili bulgular (soap 1.14.2, denenerek doğrulandı)

Gateway'deki SOAP istemci modülü (K3-08) bu bulgulara dayanır; komut: `npm run try:client`.

- **Fault'un hata nesnesindeki yeri.** `client.XAsync()` Fault'ta reddeder; hata nesnesinin alanları `root`, `response`, `body`'dir:
  - `err.root.Envelope.Body.Fault` → `{faultcode, faultstring, detail: {ComplaintFault: {code, message}}}`
  - `err.response.status` → HTTP durumu (500), `err.body` → ham yanıt zarfı
  - `err.message` → `soap:Client: <faultstring>: {…detail JSON…}` (ayrıştırmak için kullanılmaz)
- **Ham zarflar.** Her çağrıdan sonra `client.lastRequest` ve `client.lastResponse` ham XML metnini taşır (Fault'ta da dolar). `rawSoapEnvelope {request, response}` buradan alınır. İstemci tekil olduğu için iki alan eşzamanlı çağrılarda karışabilir; K3-08'de çağrı başına okunacak biçimde ele alınır.
- **Sonuç tipleri.** `xsd:dateTime` alanları `Date` nesnesi olarak gelir; `status` ve `complaintNo` metindir. İstemci `pattern`/`enumeration` kısıtlarını **denetlemez**; doğrulama servis tarafının işidir (K3-05).
- **Fault'un HTTP durumu.** Paket, `statusCode` verilmezse Fault'u HTTP 200 ile yollar. `src/fault.js` her Fault'a `statusCode: 500` koyar (SOAP 1.1 kuralı).
- **Fault ayrıntısının ad alanı.** Paket `detail` altındaki öğeyi ad alansız yazar; `src/fault.js` `ComplaintFault` öğesine `xmlns="urn:fraudshield:complaint:v1"` özniteliğini kendisi ekler.
- **Servis metodu imzası.** `(args, callback, headers, req)`; `X-Request-Id` başlığı `req.headers['x-request-id']` ile okunur.
- **Gövde ayrıştırıcı tuzağı.** Paket `/complaint` gövdesini akıştan ham okur. Uygulamaya genel `express.json()` ya da `express.text()` eklenmez (`src/app.js`); testlerdeki ham zarf isteği bunu sınar.
- **Bozuk XML.** Ayrıştırılamayan gövdede paket kendi Fault'unu döndürür (`faultcode: 500`, `faultstring: Invalid XML`); bu yanıt `ComplaintFault` ayrıntısı taşımaz. İstemci modülü `detail.ComplaintFault` yoksa hatayı `INTERNAL_ERROR` sayar.

## Loglar

pino, JSON satırları. Her operasyon `requestId` (gateway'in `X-Request-Id` başlığı), `operation` ve ilgili anahtarla (`clientReferenceNo` ya da `complaintNo`) loglanır. Mesaj metni `info` düzeyinde loglanmaz.
