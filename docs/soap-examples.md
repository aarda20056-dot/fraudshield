# SOAP örnek zarfları: ComplaintService (K3-01)

Sözleşme: [`contracts/wsdl/complaint.wsdl`](../contracts/wsdl/complaint.wsdl) (sahibi Kişi 3). Adlar [`decisions.md`](decisions.md) §5 ve §13 ile aynıdır.

| | |
|---|---|
| Ad alanı | `urn:fraudshield:complaint:v1` |
| Biçem | document/literal wrapped, SOAP 1.1 |
| Servis / port | `ComplaintService` / `ComplaintPort` (bağlama `ComplaintSoapBinding`, port tipi `ComplaintPortType`) |
| Adres | geliştirmede `http://localhost:8001/complaint`, compose ağında `http://complaint-soap:8001/complaint` |
| WSDL | `GET /complaint?wsdl` |
| HTTP başlıkları | `Content-Type: text/xml; charset=utf-8` ve `SOAPAction` (aşağıda) |

| Operasyon | SOAPAction | İstek öğesi | Yanıt öğesi |
|---|---|---|---|
| CreateComplaint | `urn:fraudshield:complaint:v1/CreateComplaint` | `CreateComplaint` | `CreateComplaintResponse` |
| GetComplaintStatus | `urn:fraudshield:complaint:v1/GetComplaintStatus` | `GetComplaintStatus` | `GetComplaintStatusResponse` |

Sarmalayıcı öğe adı operasyon adıyla aynıdır; `CreateComplaintRequest` diye bir öğe **yoktur**.

> **Zarfların kaynağı.** Aşağıdaki zarflar elle yazılmadı: WSDL, `soap` paketi (1.14.2) ile geçici bir sunucuda yayımlanıp aynı paketin WSDL'den ürettiği istemciyle çağrıldı; istemcinin `lastRequest` ve `lastResponse` alanları okunaklı olsun diye yalnızca girintilendi. WSDL ayrıca SoapUI 5.10.1'e hatasız aktarıldı ve iki operasyon için örnek istek üretildi (proje dosyası K3-03 ile `services/complaint-soap/soapui/` altına gelir). SoapUI ad alanı önekini farklı seçer (`soapenv:`, `urn:`), anlam aynıdır.

## 1. CreateComplaint

### İstek

```xml
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000051</clientReferenceNo>
      <reportedNumber>+905550000123</reportedNumber>
      <messageText>Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi http://guvenli-giris.example/dogrula adresinden giriniz. Acil!</messageText>
      <category>credential-request</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>
```

### Yanıt (HTTP 200)

```xml
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-7K2Q9XHB</complaintNo>
      <status>RECEIVED</status>
      <receivedAt>2026-12-09T09:20:01Z</receivedAt>
    </CreateComplaintResponse>
  </soap:Body>
</soap:Envelope>
```

Aynı `clientReferenceNo` ile yinelenen istek yeni kayıt açmaz; yanıt yukarıdakiyle aynı `complaintNo`, `status` ve `receivedAt` değerlerini taşır.

## 2. GetComplaintStatus

### İstek

```xml
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetComplaintStatus xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-7K2Q9XHB</complaintNo>
    </GetComplaintStatus>
  </soap:Body>
</soap:Envelope>
```

### Yanıt (HTTP 200)

```xml
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetComplaintStatusResponse xmlns="urn:fraudshield:complaint:v1">
      <status>IN_REVIEW</status>
      <updatedAt>2026-12-09T09:21:00Z</updatedAt>
    </GetComplaintStatusResponse>
  </soap:Body>
</soap:Envelope>
```

## 3. ComplaintFault

Bilinmeyen `complaintNo` ile GetComplaintStatus çağrısının yanıtı. HTTP durumu **500**'dür (SOAP 1.1 kuralı: Fault taşıyan yanıt 500 ile döner).

```xml
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <soap:Fault>
      <faultcode>soap:Client</faultcode>
      <faultstring>Bu numarayla kayıtlı ihbar yok.</faultstring>
      <detail>
        <ComplaintFault xmlns="urn:fraudshield:complaint:v1">
          <code>COMPLAINT_NOT_FOUND</code>
          <message>Bu numarayla kayıtlı ihbar yok.</message>
        </ComplaintFault>
      </detail>
    </soap:Fault>
  </soap:Body>
</soap:Envelope>
```

| `ComplaintFault.code` | `faultcode` | Ne zaman |
|---|---|---|
| `INVALID_REQUEST` | `soap:Client` | Zorunlu alan eksik ya da kısıta uymuyor (uzunluk, `complaintNo` deseni) |
| `COMPLAINT_NOT_FOUND` | `soap:Client` | GetComplaintStatus: bu numarayla kayıt yok |
| `INTERNAL_ERROR` | `soap:Server` | Beklenmeyen hata; iç ayrıntı (yığın izi, sorgu) taşınmaz |

`faultstring` ile `ComplaintFault.message` aynı Türkçe cümledir. Çağıran taraf davranışını yalnızca `ComplaintFault.code` değerine göre seçer.

## 4. curl ile deneme

Servis K3-03'te kurulur; komutlar o zaman çalışır. İstek gövdesi yukarıdaki zarflardan biri olarak `request.xml` dosyasına kaydedilir.

```bash
curl -s http://localhost:8001/complaint?wsdl

curl -s -X POST http://localhost:8001/complaint \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:fraudshield:complaint:v1/CreateComplaint"' \
  --data-binary @request.xml
```

## 5. Alan kısıtları

| Alan | XSD tipi | Kısıt |
|---|---|---|
| clientReferenceNo | `tns:ClientReferenceNo` | zorunlu, `[a-f0-9]{24}` (24 karakterlik küçük harfli onaltılık metin; gateway `messages` kaydının kimliğini koyar); tekrar anahtarı |
| reportedNumber | `tns:ReportedNumber` | zorunlu, 1-254 karakter (telefon, SMS başlığı ya da e-posta adresi) |
| messageText | `tns:MessageText` | zorunlu, 1-2.000 karakter |
| category | `tns:Category` | zorunlu, `[a-z0-9]+(-[a-z0-9]+)*`, en çok 64 karakter; `scam_categories.slug` değeri, tetikleyici yoksa `other` |
| reporterId | `tns:ReporterId` | zorunlu, 1-64 karakter; kişisel veri içermeyen kullanıcı kimliği |
| complaintNo | `tns:ComplaintNo` | `CMP-[0-9]{4}-[A-Z0-9]{8}` |
| status | `tns:ComplaintStatus` | `RECEIVED` · `IN_REVIEW` · `RESOLVED` · `REJECTED` |
| receivedAt, updatedAt | `xsd:dateTime` | UTC, ör. `2026-12-09T09:20:01Z` |

Servis (K3-05) bu kısıtları kendisi denetler (`soap` paketi isteği XSD'ye göre denetlemez); ihlal `INVALID_REQUEST` döner.

`clientReferenceNo` ve `category` desenleri WSDL'de, servis doğrulamasında ve veritabanı doğrulayıcısında (Kişi 4, `db/init/01-collections.js`) aynıdır (#96 kararı: WSDL daraltıldı, önceki sınır iki alanda da 1-64 karakterdi). Servis testlerinden biri WSDL'deki desenle servisteki desenin eşit kaldığını denetler.

## 6. Gateway ↔ kurum eşlemesi (Kişi 2 ile; ORT-02 toplantısına gider)

### Alanlar

| `complaints` (gateway, Kişi 2) | WSDL alanı | Yön | Not |
|---|---|---|---|
| `clientReferenceNo` | `CreateComplaint.clientReferenceNo` | gateway → kurum | İhbar edilen mesajın kimliği (`messages._id`, 24 karakterlik küçük harfli onaltılık metin); gateway kayıtta saklar, `failed` ihbar aynı değerle yeniden denenir |
| `reportedNumber` | `CreateComplaint.reportedNumber` | gateway → kurum | Mesajın `sender` değeri; alanı Kişi 2 yazar |
| – (`messages.text`) | `CreateComplaint.messageText` | gateway → kurum | `complaints` kaydında kopyası tutulmaz; kurum kendi kopyasını `institution_complaints.messageText` içinde saklar |
| `category` | `CreateComplaint.category` | gateway → kurum | En yüksek ağırlıklı tetikleyicinin `categorySlug` değeri, yoksa `other` |
| `userId` | `CreateComplaint.reporterId` | gateway → kurum | ObjectId'nin 24 karakterlik metni; kurum tarafında dizedir |
| `complaintNo` | `CreateComplaintResponse.complaintNo` | kurum → gateway | Kuruma ulaşılamadıysa `null` kalır |
| `status` | `CreateComplaintResponse.status`, `GetComplaintStatusResponse.status` | kurum → gateway | Aşağıdaki durum tablosuyla çevrilir |
| `statusHistory[].at` | `receivedAt`, `updatedAt` | kurum → gateway | `received` satırı `receivedAt`, kurumdan gelen sonraki satırlar (`in_review`, `resolved`, `rejected`) `updatedAt` değerini taşır. `pending` ve `failed` satırlarının zamanı gateway'in saatidir; `note` alanını da gateway yazar |
| `rawSoapEnvelope {request, response}` | – | – | İstemci modülünün döndürdüğü ham zarflar (`lastRequest`, `lastResponse`), XML metni olarak |

### Durumlar

| Kurum durumu (WSDL) | `complaints.status` | Kim yazar |
|---|---|---|
| – | `pending` | Gateway: kayıt açıldı, SOAP çağrısı henüz dönmedi |
| `RECEIVED` | `received` | Gateway: CreateComplaint başarılı |
| `IN_REVIEW` | `in_review` | Durum eşitleme işi (60 sn) |
| `RESOLVED` | `resolved` | Durum eşitleme işi |
| `REJECTED` | `rejected` | Durum eşitleme işi |
| – | `failed` | Gateway: kurum servisine ulaşılamadı, zaman aşımı ya da ComplaintFault |

Çeviri kuralı tektir: kurum durumu küçük harfe çevrilir. `pending` ve `failed` yalnızca gateway tarafında vardır.

### Hatalar (Kişi 2'nin hata eşleme tablosuyla aynı)

| Kurum tarafı | REST yanıtı | Kayıt |
|---|---|---|
| `ComplaintFault` (herhangi bir `code`) | 502 `COMPLAINT_FAULT`, `details.faultCode` | `failed` |
| Zaman aşımı (5 sn) | 504 `COMPLAINT_SERVICE_TIMEOUT` | `failed` |
| Servis kapalı | 502 `COMPLAINT_SERVICE_UNAVAILABLE` | `failed` |
