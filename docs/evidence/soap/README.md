# SOAP kanıt paketi (K3-10)

ComplaintService gerçek HTTP ve WSDL üzerinden çalışır; sahte kip yoktur (`docs/decisions.md` §11). Bu klasördeki metin kanıtları tek betikle üretilir:

```bash
# depo kökünden, compose yığını ayaktayken
bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
# SoapUI koşusunu da eklemek için testrunner yolunu verin (Windows örneği)
SOAPUI_TESTRUNNER='C:\Program Files\SmartBear\SoapUI-5.10.1\bin\testrunner.bat' \
  bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
```

Gateway üzerinden geçen gerçek ihbarı (`17`) ayrı betik üretir:

```bash
STATUS_STEP_SECONDS=60 docker compose up -d --build --wait
node services/complaint-soap/scripts/evidence-complaint-flow.mjs > docs/evidence/soap/17-gateway-complaint-flow.txt
```

`evidence-soap.sh` her koşuda yeni bir `clientReferenceNo` ile iki ihbar açar, servisleri durdurmaz, gizli değer okumaz. Her istek `X-Request-Id: k3-10-<zaman>-<adım>` taşır; `08` bu değerlerle süzülür.

| Dosya | İçerik |
|---|---|
| `01-wsdl.txt` | `curl -v "http://localhost:8001/complaint?wsdl"`: başlıklar, yayımlanan WSDL'in `contracts/wsdl/complaint.wsdl` ile aynı olduğu, gövde |
| `02-create-complaint.txt` | CreateComplaint: istek zarfı, `curl -v` başlıkları (`SOAPAction: "urn:fraudshield:complaint:v1/CreateComplaint"` dahil), ham yanıt zarfı, HTTP 200 |
| `03-create-duplicate.txt` | Aynı `clientReferenceNo` ikinci kez: aynı `complaintNo` döner, yeni kayıt açılmaz |
| `04-get-status.txt` | GetComplaintStatus: kayıtlı numara, `RECEIVED` |
| `05-fault-invalid-request.txt` | `category` eksik: HTTP 500, `soap:Client`, `ComplaintFault.code = INVALID_REQUEST` |
| `06-fault-not-found.txt` | Bilinmeyen numara: HTTP 500, `soap:Client`, `ComplaintFault.code = COMPLAINT_NOT_FOUND` |
| `07-advance-status.txt` | `scripts/advance-status.js` ile `RECEIVED → IN_REVIEW → REJECTED`; her adımdan sonra GetComplaintStatus yanıtı; son durumdan değişikliğin reddi (çıkış kodu 1) |
| `08-complaint-soap-logs.txt` | complaint-soap'ın bu koşudaki log satırları: her satırda gönderilen `X-Request-Id` (`requestId`) ve operasyon. SOAP'a doğrudan gidilen koşudur; gateway'den geçen ihbarın logları `17`'dedir |
| `09-health.txt` | Gateway kök `GET /health`, complaint-soap ve notification `GET /health` |
| `10-no-fake-path.txt` | SOAP yolundaki dosyalarda `mock`/`stub`/`fake`/`sahte` taraması |
| `11-soapui-testrunner.txt` | SoapUI 5.10.1 `testrunner`: 5 test durumu, 9 adım, 39 doğrulama, 0 hata |
| `12-soapui-suite.png` | SoapUI arayüzünde *ComplaintService (K3-10)* takımının koşusu: 5 test durumu FINISHED (yeşil) |
| `13-soapui-steps/` | `testrunner -a` dışa aktarımı: her adımın istek ve yanıt zarfı, başlıklar (SOAPAction, HTTP 500 Fault dahil), süre ve doğrulama durumu; 5 test durumu, 9 adım |
| `14-soapui-create.png` | SoapUI: *1 Geçerli CreateComplaint* adımı; istek, yanıt (`complaintNo` `CMP-2026-…`, `status` `RECEIVED`) ve 7 doğrulama yeşil |
| `15-soapui-fault.png` | SoapUI: *5 Bilinmeyen complaintNo* adımı; `soap:Fault`, `faultcode` `soap:Client`, `ComplaintFault.code` `COMPLAINT_NOT_FOUND`, 5 doğrulama yeşil |
| `16-soapui-get-status.png` | SoapUI: *4 Geçerli GetComplaintStatus* adımı; `status` ve `updatedAt`, 6 doğrulama yeşil |
| `17-gateway-complaint-flow.txt` | Gerçek ihbar: `POST /api/v1/complaints` → CreateComplaint, gateway ve complaint-soap logları aynı `requestId` ile; ham zarflar; elle ilerletmeden sonra `statusHistory[]` `received → in_review`; eşitleme turunun `requestId`'si gateway, complaint-soap ve notification loglarında |
| `18-technical-detail-panel.png` | Aynı ihbarın ön yüzdeki *Teknik ayrıntı* paneli: `complaintNo`, `statusHistory` ve ham istek/yanıt zarfı düz metin olarak |
| `k2-09-compose-retry.txt` | Kişi 2'nin denemesi (K2-09): servis kapalıyken 502 ve `failed`, açılınca aynı `clientReferenceNo` ile `received`, tekrarında 409 |

## Bulgular

`01`–`08` ve `11`–`16` 2026-12-14, `09`, `10`, `17` ve `18` 2026-12-16 koşusundandır.

- **SOAP gerçek:** WSDL 8001'den yayımlanıyor ve sözleşme dosyasıyla aynı; iki operasyon ve iki Fault ham zarf ve başlıklarla kayıtlı. Fault yanıtları HTTP 500 ile dönüyor (§13.7).
- **Gerçek ihbar akışı (`17`, `18`):** `POST /complaints` SOAP çağırıyor, `GET /complaints/:id` o çağrının ham zarflarını döndürüyor ve panel bunları HTML olarak yorumlamadan gösteriyor. `18`'de ön yüz `VITE_USE_MOCKS=false` ile derlendi, istekler `:8080/api/v1`'e gitti. Ekrandaki "Sahte kip etkin" rozeti SOAP'tan değil, yığındaki `MODEL_BACKEND=stub` ve `SAFE_BROWSING_MODE=mock` değerlerinden gelir.
- **Zaman damgası:** kurum zamanı (`receivedAt`, `updatedAt`) saniye duyarlıdır, gateway'inki milisaniye. Bu yüzden aynı saniyedeki `received` satırı (`…10.000Z`) `pending` satırından (`…10.312Z`) önceymiş gibi görünür; dizideki sıra doğrudur.
- **Demo kipi taraması (`10`):** complaint-soap'ta, gateway'in SOAP istemcisinde ve durum eşitleme işinde sahte yol yok. Gateway'in `complaints` modülünde `mocks/*.json` yanıtları hâlâ duruyor, ama çalışan gateway bunlara düşmez: `gateway/src/server.js` okuyucuyu ve yazıcıyı her zaman verir, bağlantı yoksa yazıcı 503 döner. Dosyaların kaldırılması modülün sahibi Kişi 2'ye aittir.
- **`/health` (`09`):** `services{}` içindeki beş anahtar da `up`; `complaintSoap` ve `notification` artık yoklanıyor (#158).
- **Durum zamanlayıcısı:** `07` `STATUS_STEP_SECONDS=5` ile alındı ve elle ilerletmeyi zamanlayıcıdan önce, art arda adımlarla gösterir. `17` varsayılan 60 ile alındı.

## Bu klasörde henüz olmayanlar

- Demo kipleriyle (`MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`) son koşu: gerçek model (K1-08) gelince, ORT-04 ve K3-12'de alınacak. SOAP yolu bu kiplerden etkilenmez.
