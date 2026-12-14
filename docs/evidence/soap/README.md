# SOAP kanıt paketi (K3-10)

ComplaintService gerçek HTTP ve WSDL üzerinden çalışır; sahte kip yoktur (`docs/decisions.md` §11). Bu klasördeki metin kanıtları tek betikle üretilir:

```bash
# depo kökünden, compose yığını ayaktayken
bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
# SoapUI koşusunu da eklemek için testrunner yolunu verin (Windows örneği)
SOAPUI_TESTRUNNER='C:\Program Files\SmartBear\SoapUI-5.10.1\bin\testrunner.bat' \
  bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
```

Betik her koşuda yeni bir `clientReferenceNo` ile iki ihbar açar, servisleri durdurmaz, gizli değer okumaz. Her istek `X-Request-Id: k3-10-<zaman>-<adım>` taşır; `08` bu değerlerle süzülür.

| Dosya | İçerik |
|---|---|
| `01-wsdl.txt` | `curl -v "http://localhost:8001/complaint?wsdl"`: başlıklar, yayımlanan WSDL'in `contracts/wsdl/complaint.wsdl` ile aynı olduğu, gövde |
| `02-create-complaint.txt` | CreateComplaint: istek zarfı, `curl -v` başlıkları (`SOAPAction: "urn:fraudshield:complaint:v1/CreateComplaint"` dahil), ham yanıt zarfı, HTTP 200 |
| `03-create-duplicate.txt` | Aynı `clientReferenceNo` ikinci kez: aynı `complaintNo` döner, yeni kayıt açılmaz |
| `04-get-status.txt` | GetComplaintStatus: kayıtlı numara, `RECEIVED` |
| `05-fault-invalid-request.txt` | `category` eksik: HTTP 500, `soap:Client`, `ComplaintFault.code = INVALID_REQUEST` |
| `06-fault-not-found.txt` | Bilinmeyen numara: HTTP 500, `soap:Client`, `ComplaintFault.code = COMPLAINT_NOT_FOUND` |
| `07-advance-status.txt` | `scripts/advance-status.js` ile `RECEIVED → IN_REVIEW → REJECTED`; her adımdan sonra GetComplaintStatus yanıtı; son durumdan değişikliğin reddi (çıkış kodu 1) |
| `08-complaint-soap-logs.txt` | complaint-soap'ın bu koşudaki log satırları: her satırda gönderilen `X-Request-Id` (`requestId`) ve operasyon |
| `09-health.txt` | Gateway kök `GET /health`, complaint-soap ve notification `GET /health` |
| `10-no-fake-path.txt` | SOAP yolundaki dosyalarda `mock`/`stub`/`fake`/`sahte` taraması |
| `11-soapui-testrunner.txt` | SoapUI 5.10.1 `testrunner`: 5 test durumu, 9 adım, 39 doğrulama, 0 hata |
| `12-soapui-suite.png` | SoapUI arayüzünde *ComplaintService (K3-10)* takımının koşusu: 5 test durumu FINISHED (yeşil) |
| `13-soapui-steps/` | `testrunner -a` dışa aktarımı: her adımın istek ve yanıt zarfı, başlıklar (SOAPAction, HTTP 500 Fault dahil), süre ve doğrulama durumu; 5 test durumu, 9 adım |
| `14-soapui-create.png` | SoapUI: *1 Geçerli CreateComplaint* adımı; istek, yanıt (`complaintNo` `CMP-2026-…`, `status` `RECEIVED`) ve 7 doğrulama yeşil |
| `15-soapui-fault.png` | SoapUI: *5 Bilinmeyen complaintNo* adımı; `soap:Fault`, `faultcode` `soap:Client`, `ComplaintFault.code` `COMPLAINT_NOT_FOUND`, 5 doğrulama yeşil |
| `16-soapui-get-status.png` | SoapUI: *4 Geçerli GetComplaintStatus* adımı; `status` ve `updatedAt`, 6 doğrulama yeşil |

## Bulgular (2026-12-14 koşusu)

- **SOAP gerçek:** WSDL 8001'den yayımlanıyor ve sözleşme dosyasıyla aynı; iki operasyon ve iki Fault ham zarf ve başlıklarla kayıtlı. Fault yanıtları HTTP 500 ile dönüyor (§13.7).
- **Demo kipi taraması (`10`):** complaint-soap'ta ve gateway'in SOAP istemcisinde (`gateway/src/clients/complaintSoapClient.js`) ya da durum eşitleme işinde (`gateway/src/jobs/complaintStatusSync.js`) sahte yol yok. Ancak **gateway'in `complaints` modülü main'de hâlâ `mocks/*.json` ile yanıt veriyor**: `POST /api/v1/complaints` SOAP çağırmıyor, `GET /complaints/:id` sabit `rawSoapEnvelope` döndürüyor. Modül Kişi 2'nin; gerçek akış PR #137 (K2-09) ile gelecek. O birleşene kadar ön yüzdeki "Teknik ayrıntı" paneli gerçek zarf gösteremez.
- **`/health` (`09`):** `services.complaintSoap = "up"` (gateway complaint-soap'ın `/health` ucunu yokluyor). `services.notification = null`: gateway bu anahtarı sabit `null` yazıyor (`gateway/src/routes/health.js`), notification'ın kendi ucu `GET /health` → 200 `{"status":"ok","service":"notification"}` ayakta. Gateway'in `NOTIFICATION_URL` ayarı zaten var (varsayılan `http://notification:3002`). Kişi 2'ye iletilecek: `services.notification` için `NOTIFICATION_URL` + `/health` yoklaması, complaint-soap'taki gibi (200 → `up`, değilse `down`). Aynı çıktıda `modes.modelBackend = "stub"` ve `safeBrowsingMode = null`; demo kipleri (§11) bu yığında açık değil.
- **Durum zamanlayıcısı:** bu yığında `STATUS_STEP_SECONDS=5` (varsayılan 60). `07` elle ilerletmeyi zamanlayıcıdan önce, art arda adımlarla gösterir.

## Bu klasörde henüz olmayanlar

- **Gateway ile complaint-soap loglarının aynı `requestId` ile eşleşmesi** ve gateway tarafındaki `complaints.statusHistory[]` değişimi: gateway'in gerçek ihbar akışı (PR #137) birleşince alınacak. complaint-soap tarafı `X-Request-Id`'yi zaten logluyor (`08`).
