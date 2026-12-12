# 6 katmanlı SOA tasarımı (taslak)

> **Durum: taslak (K2-02, Aşama 0).** Son hali K2-11'de, gerçekte kurulan sisteme göre yazılır. Katman adları ve sırası hocanın verdiği kesin adlardır ([`decisions.md`](decisions.md) §13.1); bu belgede başka katman adı kullanılmaz.

**Girdiler:**
- 1\. satır: Kişi 5 ([`frontend/screens.md`](frontend/screens.md) §7).
- ml-service satırları: Kişi 1 (`docs/grpc-contract.md` §1, K1-01).
- SOAP, family ve bildirim satırları: `decisions.md` §13.1'den yazıldı; Kişi 3 K3-02'de denetledi, düzeltme gerekmedi ([`notification-contract.md`](notification-contract.md) §8.2).

## 1. Katman tablosu

| Katman | Bizdeki karşılığı | Teknoloji | Protokol | Depo klasörü | Sahibi |
|---|---|---|---|---|---|
| **1. İşletme alanı** | Aktörler ve ihtiyaç: **kullanıcı** (mesaj kontrolü, ihbar, bildirim tercihi), **aile üyesi** (`guardian`; uyarı takibi), **admin** (istatistik, geri bildirim onayı, risk eşikleri), **kurum** (ihbar alıcısı). Bu aktörlerin kullandığı **Vue panelleri**. Ön yüz yalnızca gateway REST API'sine bağlanır, arka uç servisleriyle doğrudan konuşmaz. | Vue 3, Vite, Vuetify 4, Pinia, Vue Router 5, Chart.js | HTTP / REST JSON (`/api/v1`, port 8080) ve kökte `GET /health` | `frontend/` | Kişi 5 |
| **2. İş prosesi** | Gateway'deki süreçler: **mesaj analizi** (`POST /messages/analyze` orkestrasyonu: sınıflandırma → link kontrolü → ihbar geçmişi → yazım → bildirim), **ihbar** (`POST /complaints` → kurum servisi), **aile uyarısı** (yüksek riskte `HIGH_RISK_DETECTED` → guardian üyeler) | Node.js, Express 5 | REST / JSON, 8080 | `gateway/src/modules/messages/`, `gateway/src/modules/complaints/`, `gateway/src/modules/family/` | Kişi 2 (analiz, ihbar), Kişi 3 (aile) |
| **3. İş hizmeti** | **ClassifierService** (gRPC, `contracts/proto/classifier.proto`), **ComplaintService** (SOAP, `contracts/wsdl/complaint.wsdl`), **family**, **stats** ve **education** REST hizmetleri (`contracts/openapi/gateway.yaml`) | Python 3.11 + grpcio; Node.js SOAP sunucusu; Node.js/Express | gRPC / HTTP/2, 50051; SOAP / XML over HTTP, 8001; REST / JSON, 8080 | `services/ml-service/`, `services/complaint-soap/`, `gateway/src/modules/{family,stats,education}/` | Kişi 1, Kişi 3, Kişi 3 ve Kişi 4 |
| **4. Altyapı hizmetleri** | **auth / JWT** (kayıt, giriş, belirteç, `<module>:<action>` izinleri), **link-check** (`POST /internal/link-check`), **notification gönderimi** (`POST /internal/notifications`; e-posta ve uygulama içi), **audit kaydı** (`audit_logs`, `writeAuditLog`) | Node.js/Express, JWT (HS256), bcryptjs, Nodemailer | REST / JSON, 8080; dahili REST 3001 ve 3002; SMTP 1025 | `gateway/src/modules/auth/`, `gateway/src/middleware/`, `services/link-check/`, `services/notification/` | Kişi 2 (auth, link-check, audit), Kişi 3 (notification) |
| **5. Bileşen gerçekleme** | Hizmetleri uygulayan kod: **Python modeli ve ml-service kodu** (TF-IDF + Logistic Regression, kalıp eşleştirici), **Node modülleri** (gateway modülleri, link-check, notification, complaint-soap), **packages/db-models** (ortak Mongoose modelleri) | Python 3.11, scikit-learn; Node.js, Mongoose | Süreç içi çağrılar (ağ protokolü yok); Mongo sürücüsü | `services/ml-service/app/`, `gateway/src/`, `services/*/`, `packages/db-models/` | Kişi 1, Kişi 2, Kişi 3, Kişi 4 |
| **6. Operasyonel bileşenler** | **MongoDB** (24 koleksiyon), **model dosyası** (`model.joblib`), **konteynerler** (Docker Compose), **Mailpit**, **Google Safe Browsing** (hazır API), **kurum sistemi** (complaint-soap'ın kendi kayıtları, `institution_complaints`; gerçek kuruma bağlı olmayan bir simülasyon) | MongoDB 7.0, Docker Compose, Mailpit, Google Safe Browsing Lookup API v4 | MongoDB wire protocol, 27017; HTTPS (Safe Browsing); SMTP 1025 ve web 8025 (Mailpit) | `db/`, `docker-compose.yml`, `services/ml-service/models/` | Kişi 4 (MongoDB), Kişi 1 (model), Kişi 2 (compose, Safe Browsing), Kişi 3 (Mailpit, kurum) |

## 2. Ders slaytıyla karşılaştırma

Eşlemenin dersteki katman tanımlarıyla örtüşüp örtüşmediği henüz denetlenmedi; slayttaki tanımlar depoda yok. Her satır slayttan alınan tanımla doldurulur. Örtüşmeyen satır çıkarsa ORT-03'e (hocaya sorular) soru olarak gider. Karşılaştırma bitene dek sütun **doğrulanacak** kalır.

| Katman | Slayttaki tanım | Eşleme tanımla örtüşüyor mu? |
|---|---|---|
| 1. İşletme alanı | doğrulanacak | doğrulanacak |
| 2. İş prosesi | doğrulanacak | doğrulanacak |
| 3. İş hizmeti | doğrulanacak | doğrulanacak |
| 4. Altyapı hizmetleri | doğrulanacak | doğrulanacak |
| 5. Bileşen gerçekleme | doğrulanacak | doğrulanacak |
| 6. Operasyonel bileşenler | doğrulanacak | doğrulanacak |

## 3. Katmanlar arası çağrılar (taslak diyagram)

Bantlar hocanın sırasıyla yukarıdan aşağıya dizilir; oklar çağrının yönünü, etiketler protokolü ve portu gösterir.

```mermaid
flowchart TB
  subgraph L1["1. İşletme alanı"]
    direction LR
    actors["Kullanıcı · Guardian · Admin · Kurum"]
    vue["Vue panelleri<br/>frontend :5173"]
  end
  subgraph L2["2. İş prosesi (gateway :8080)"]
    direction LR
    analyze["Mesaj analizi<br/>POST /messages/analyze"]
    complain["İhbar<br/>POST /complaints"]
    alert["Aile uyarısı<br/>HIGH_RISK_DETECTED"]
  end
  subgraph L3["3. İş hizmeti"]
    direction LR
    classifier["ClassifierService<br/>ml-service"]
    complaintSvc["ComplaintService<br/>complaint-soap"]
    restSvc["family · stats · education<br/>REST hizmetleri"]
  end
  subgraph L4["4. Altyapı hizmetleri"]
    direction LR
    auth["auth / JWT"]
    linkcheck["link-check"]
    notify["notification gönderimi"]
    audit["audit kaydı"]
  end
  subgraph L5["5. Bileşen gerçekleme"]
    direction LR
    pyCode["Python modeli ve<br/>ml-service kodu"]
    nodeCode["Node modülleri"]
    dbModels["packages/db-models"]
  end
  subgraph L6["6. Operasyonel bileşenler"]
    direction LR
    mongo[("MongoDB 7.0")]
    modelFile["model.joblib"]
    mailpit["Mailpit"]
    gsb["Google Safe Browsing"]
    institution["Kurum sistemi<br/>(simülasyon)"]
  end

  actors --> vue
  vue -- "REST/JSON :8080" --> analyze
  vue -- "REST/JSON :8080" --> complain
  vue -- "REST/JSON :8080" --> restSvc
  vue -- "REST/JSON :8080" --> auth
  analyze -- "gRPC :50051" --> classifier
  analyze -- "dahili REST :3001" --> linkcheck
  analyze --> alert
  alert -- "dahili REST :3002" --> notify
  complain -- "SOAP/XML :8001" --> complaintSvc
  analyze --> audit
  complain --> audit
  classifier --> pyCode
  complaintSvc --> nodeCode
  restSvc --> nodeCode
  linkcheck --> nodeCode
  notify --> nodeCode
  nodeCode --> dbModels
  linkcheck -- "HTTPS" --> gsb
  notify -- "SMTP :1025" --> mailpit
  pyCode --> modelFile
  complaintSvc --> institution
  dbModels -- "MongoDB :27017" --> mongo
  pyCode -- "MongoDB :27017" --> mongo
```

**Ana makineye açık portlar:** 5173 (ön yüz), 8080 (gateway), 50051 (grpcurl), 8001 (SoapUI), 27017 (mongosh, Compass), 8025 (Mailpit arayüzü). **Yalnız iç ağda kalanlar:** 3001 (link-check), 3002 (notification), 1025 (Mailpit SMTP).

## 4. Mimariye uygun API

Hocanın cevabına göre "mimariye uygun API" ayrı bir iş değildir ([`decisions.md`](decisions.md) §13.2). Node.js/Vue.js ile yazılan API'nin ve hazır API'nin mimaride doğru katmana oturması demektir. Gösterilecek örnek `POST /messages/analyze` akışıdır; dört basamağın her biri farklı bir katmandadır:

| Basamak | Katman | Bileşen | Protokol |
|---|---|---|---|
| 1 | 2. İş prosesi | Gateway orkestrasyonu (`POST /messages/analyze`); Vue paneli yalnız bu ucu çağırır | REST / JSON, 8080 |
| 2 | 3. İş hizmeti | `ClassifierService.ClassifyMessage` (ml-service) | gRPC, 50051 |
| 3 | 4. Altyapı hizmetleri | link-check (`POST /internal/link-check`) | Dahili REST, 3001 |
| 4 | 6. Operasyonel bileşenler (hazır API) | Google Safe Browsing Lookup API | HTTPS |

Gateway önce ML servisinden etiket ve risk skorunu alır, sonra mesajdaki bağlantıları link-check'e sorar. link-check önce kendi kara listesine ve önbelleğine bakar, sonuç yoksa Google Safe Browsing'e gider. Bilinen zararlı bir bağlantı risk skorunu yükseltir. Sonuç yüksek riskliyse gateway, aile uyarısı için notification servisini (altyapı hizmeti, dahili REST 3002) çağırır. Böylece iş prosesi hiçbir dış servise doğrudan bağlanmaz: her dış bağımlılık kendi katmanındaki hizmetin arkasında durur.

### ORT-03 e-postasına eklenecek paragraf

> Projemiz "Dolandırıcılık Kalkanı"nda 6 katmanı şöyle eşledik: İşletme alanı (kullanıcı, aile üyesi, admin ve kurum aktörleri ile Vue panelleri), İş prosesi (gateway'deki mesaj analizi, ihbar ve aile uyarısı süreçleri), İş hizmeti (gRPC ile ClassifierService, SOAP ile ComplaintService, REST ile aile, istatistik ve eğitim hizmetleri), Altyapı hizmetleri (kimlik doğrulama/JWT, link kontrolü, bildirim gönderimi, denetim kaydı), Bileşen gerçekleme (Python modeli ve Node.js modülleri), Operasyonel bileşenler (MongoDB, model dosyası, konteynerler, Mailpit, Google Safe Browsing ve kurum sistemi simülasyonu). "Mimariye uygun API" örneği olarak POST /messages/analyze akışını gösteriyoruz: iş prosesi (gateway) → iş hizmeti (ClassifierService, gRPC) → altyapı hizmeti (link-check) → hazır API (Google Safe Browsing). Bu eşlemenin dersteki katman tanımlarına uygun olup olmadığını onaylar mısınız?

## 5. Dağıtım karşılığı (docker-compose.yml)

| Compose servisi | Port (ana makine) | Katman(lar) | Sahibi |
|---|---|---|---|
| `frontend` | 5173 | 1. İşletme alanı | Kişi 5 |
| `gateway` | 8080 | 2. İş prosesi; 3. İş hizmeti (family, stats, education); 4. Altyapı hizmetleri (auth, audit) | Kişi 2, Kişi 3, Kişi 4 |
| `ml-service` | 50051 | 3. İş hizmeti; 5. Bileşen gerçekleme | Kişi 1 |
| `link-check` | – (iç ağ 3001) | 4. Altyapı hizmetleri | Kişi 2 |
| `notification` | – (iç ağ 3002) | 4. Altyapı hizmetleri | Kişi 3 |
| `complaint-soap` | 8001 | 3. İş hizmeti; 6. Operasyonel bileşenler (kurum sistemi) | Kişi 3 |
| `mongo` | 27017 (yalnız 127.0.0.1) | 6. Operasyonel bileşenler | Kişi 4 |
| `mailpit` | 8025 (SMTP 1025 iç ağda) | 6. Operasyonel bileşenler | Kişi 3 |

Ayrıntılı bileşen ↔ katman tablosu ve izlenebilirlik tablosu K2-11'de eklenir.
