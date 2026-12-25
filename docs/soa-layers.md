# 6 katmanlı SOA tasarımı

> **Durum: son hal (K2-11).** Gerçekte kurulan sisteme göre yazıldı. Katman adları ve sırası hocanın verdiği kesin adlardır ([`decisions.md`](decisions.md) §13.1); bu belgede başka katman adı kullanılmaz.
>
> Slayt karşılaştırması tamamlandı (§3). §7'deki altı isterin kanıtı bağlı.

**Girdiler:**
- 1\. satır: Kişi 5 ([`frontend/screens.md`](frontend/screens.md) §1 ve §7).
- ml-service satırları: Kişi 1 ([`grpc-contract.md`](grpc-contract.md)).
- SOAP, family ve bildirim satırları: Kişi 3 ([`notification-contract.md`](notification-contract.md) §8.2 ve #76'daki notlar).
- MongoDB, stats, education ve admin satırları: Kişi 4 (#76'daki not).

## 1. Katman tablosu

| Katman | Bizdeki karşılığı | Teknoloji | Protokol | Port | Depo klasörü | Sahibi |
|---|---|---|---|---|---|---|
| **1. İşletme alanı** | İş alanı: **dolandırıcılıktan korunma** (şüpheli mesajı tanımak, yakını uyarmak, ihbar etmek). Dört aktör ve kullandıkları **Vue panelleri** (§1.1): kullanıcı, aile üyesi (`guardian`), admin, kurum. Ön yüz yalnızca gateway REST API'sine bağlanır, arka uç servisleriyle doğrudan konuşmaz. | Vue 3, Vite, Vuetify 4, Pinia, Vue Router 5, axios; nginx ile sunulur | HTTP / REST JSON (`/api/v1`) ve kökte `GET /health` | 5173 (ön yüz), 8080 (çağırdığı gateway) | `frontend/` | Kişi 5 |
| **2. İş prosesi** | Gateway'deki üç süreç (§1.2): **mesaj analizi**, **ihbar** (durum eşitleme dahil), **aile uyarısı** | Node.js 24, Express 5 | REST / JSON | 8080 | `gateway/src/modules/messages/`, `gateway/src/modules/complaints/`, `gateway/src/clients/` | Kişi 2 (analiz, ihbar), Kişi 3 (durum eşitleme işi, SOAP istemcisi) |
| **3. İş hizmeti** | **ClassifierService** (`contracts/proto/classifier.proto`), **ComplaintService** (`contracts/wsdl/complaint.wsdl`), **family**, **notifications**, **stats**, **education** ve **admin** REST hizmetleri (`contracts/openapi/gateway.yaml`) | Python 3.11 + grpcio 1.86; `soap` 1.14.2 + Express 5 (SOAP 1.1 document/literal); Node.js/Express 5 | gRPC / HTTP/2; SOAP / XML over HTTP (`/complaint`, WSDL `/complaint?wsdl`); REST / JSON | 50051; 8001; 8080 | `services/ml-service/`, `services/complaint-soap/`, `gateway/src/modules/{family,notifications,stats,education,admin}/` | Kişi 1 (Classifier), Kişi 3 (Complaint, family, notifications), Kişi 4 (stats, education, admin) |
| **4. Altyapı hizmetleri** | **auth / JWT** (kayıt, giriş, belirteç yenileme, `<module>:<action>` izinleri), **link-check** (`POST /internal/link-check`), **notification gönderimi** (`POST /internal/notifications`, okundu uçları; e-posta ve uygulama içi), **audit kaydı** (`audit_logs`, `writeAuditLog`) | Node.js/Express 5, JWT (HS256), bcryptjs, Nodemailer 10 | REST / JSON; dahili REST; SMTP | 8080; 3001 ve 3002 (yalnız iç ağ); 1025 (yalnız iç ağ) | `gateway/src/modules/auth/`, `gateway/src/middleware/`, `gateway/src/lib/audit.js`, `services/link-check/`, `services/notification/` | Kişi 2 (auth, link-check, audit), Kişi 3 (notification) |
| **5. Bileşen gerçekleme** | Hizmetleri uygulayan kod: **Python modeli ve ml-service kodu** (TF-IDF + Logistic Regression, kalıp eşleştirici), **Node modülleri** (gateway modülleri ve istemcileri, link-check, notification, complaint-soap), **packages/db-models** (ortak Mongoose modelleri, `recordAnalysisStats` ve stats pipeline üreticileri) | Python 3.11, scikit-learn; Node.js, resmî `mongodb` sürücüsü, Mongoose | Süreç içi çağrılar (ağ protokolü yok); Mongo sürücüsü | – | `services/ml-service/app/`, `gateway/src/`, `services/*/src/`, `packages/db-models/` | Kişi 1, Kişi 2, Kişi 3, Kişi 4 |
| **6. Operasyonel bileşenler** | **MongoDB** (24 koleksiyon), **model dosyası** (`model.joblib`), **konteynerler** (Docker Compose), **Mailpit**, **Google Safe Browsing** (hazır API), **kurum sistemi** (complaint-soap'ın kendi kayıtları, `institution_complaints`; **gerçek bir kuruma bağlı olmayan bir benzetim**) | MongoDB 7.0, Docker Compose, Mailpit 1.34, Google Safe Browsing Lookup API v4 | MongoDB wire protocol; HTTPS (Safe Browsing); SMTP ve web arayüzü (Mailpit) | 27017; 443 (dış); 1025 ve 8025 | `db/`, `docker-compose.yml`, `services/ml-service/models/` | Kişi 4 (MongoDB), Kişi 1 (model), Kişi 2 (compose, Safe Browsing), Kişi 3 (Mailpit, kurum) |

Veri erişimi bugün şöyle: gateway, link-check, notification ve complaint-soap MongoDB'ye resmî `mongodb` sürücüsüyle bağlanır. Gateway, `packages/db-models` paketinden iki parça kullanır: analiz istatistiği yazan yardımcı (`createStatsRecorder`) ve stats uçlarının pipeline üreticileri. Diğer üç Node servisi bu paketi kullanmaz. complaint-soap yalnız kendi `institution_complaints` koleksiyonuna, kendi veritabanı kullanıcısıyla yazar. ml-service Python'dadır, MongoDB'ye `pymongo` ile bağlanır.

### 1.1 Aktörler ve panelleri (1. İşletme alanı)

| Aktör | İhtiyacı | Vue panelleri (`frontend/src/views/`) |
|---|---|---|
| Kullanıcı (`role: user`) | Mesajı kontrol etmek, geçmişe bakmak, ihbar etmek, bildirimleri ve tercihlerini yönetmek | `AnalyzeView`, `HistoryView`, `HistoryDetailView`, `ComplaintsView`, `ComplaintDetailView`, `NotificationsView`, `EducationListView`, `EducationDetailView`, `SettingsView`, `FamilyView` |
| Aile üyesi (`guardian`; ayrı bir uygulama rolü değil, aile grubundaki üyelik rolü) | Korunan kişinin yüksek riskli mesajlarından haberdar olmak | `FamilyView` (uyarı listesi, `GET /family-alerts`), `FamilyInviteView` (daveti kabul), `NotificationsView` |
| Admin (`role: admin`) | İstatistikleri izlemek, geri bildirimleri onaylamak, risk eşiklerini ayarlamak | `AdminStatsView`, `AdminFeedbackView`, `AdminSettingsView` |
| Kurum | İhbarı almak ve durumunu ilerletmek | Vue paneli yok. Kurum, complaint-soap'ın arkasındaki benzetimdir. Durum zamanlayıcıyla ya da `services/complaint-soap/scripts/advance-status.js` ile elle ilerler; SoapUI ile de denenir. |

### 1.2 Süreçler ve giriş uçları (2. İş prosesi)

| Süreç | Gateway'deki giriş ucu | Çağırdığı hizmetler (sırayla) |
|---|---|---|
| Mesaj analizi | `POST /api/v1/messages/analyze` | ClassifierService (gRPC) → link-check (dahili REST) → `reported_numbers` sorgusu → kayıt (`messages`, `analysis_results`, istatistik) → yüksek riskte aile uyarısı |
| İhbar | `POST /api/v1/complaints` | ComplaintService `CreateComplaint` (SOAP). Ardından gateway'de 60 sn'lik eşitleme işi açık ihbarlar için `GetComplaintStatus` çağırır. Durum değişince notification `COMPLAINT_STATUS_CHANGED` olayını gönderir. |
| Aile uyarısı | Ayrı bir ucu yok. Mesaj analizi yüksek risk bulduğunda tetiklenir. | notification `HIGH_RISK_DETECTED` (dahili REST). Alıcıları (korunan kişinin guardian üyeleri) notification servisi belirler. Guardian uyarıları `GET /api/v1/family-alerts` ile görür. |

## 2. Bileşen ↔ katman tablosu

Birden çok katmana düşen bileşende hangi parçanın hangi katmanda olduğu ayrıca yazılmıştır.

**Konteynerler (8, [`decisions.md`](decisions.md) §1):**

| Konteyner | Katman(lar) | Hangi parçası |
|---|---|---|
| `frontend` | 1. İşletme alanı | Vue panelleri |
| `gateway` | 2. İş prosesi; 3. İş hizmeti; 4. Altyapı hizmetleri; 5. Bileşen gerçekleme | messages ve complaints orkestrasyonu (2); family, notifications, stats, education ve admin REST hizmetleri (3); auth, izin ara katmanı ve audit (4); modüllerin kodu ve istemciler (5) |
| `ml-service` | 3. İş hizmeti; 5. Bileşen gerçekleme | `ClassifierService` arayüzü (3); Python modeli ve kalıp eşleştirici kodu (5) |
| `link-check` | 4. Altyapı hizmetleri; 5. Bileşen gerçekleme | `POST /internal/link-check` (4); kara liste, önbellek ve Safe Browsing istemcisi kodu (5) |
| `notification` | 4. Altyapı hizmetleri; 5. Bileşen gerçekleme | `POST /internal/notifications` ve okundu uçları (4); şablon, alıcı ve e-posta kodu (5) |
| `complaint-soap` | 3. İş hizmeti; 5. Bileşen gerçekleme; 6. Operasyonel bileşenler | `ComplaintService` SOAP arayüzü (3); servis kodu (5); kurum sistemi benzetimi ve `institution_complaints` (6) |
| `mongo` | 6. Operasyonel bileşenler | MongoDB 7.0, 24 koleksiyon |
| `mailpit` | 6. Operasyonel bileşenler | Geliştirme ve demo SMTP sunucusu |

**Gateway modülleri (8, `gateway/src/modules/`):**

| Modül | Katman | Sahibi |
|---|---|---|
| `messages` | 2. İş prosesi (mesaj analizi orkestrasyonu, aile uyarısını tetikleme) | Kişi 2 |
| `complaints` | 2. İş prosesi (ihbar ve durum eşitleme) | Kişi 2 (SOAP istemcisi `gateway/src/clients/complaintSoapClient.js`, Kişi 3) |
| `family` | 3. İş hizmeti | Kişi 3 |
| `notifications` | 3. İş hizmeti (bildirim merkezi; okundu işaretini notification servisine iletir) | Kişi 3 |
| `stats` | 3. İş hizmeti | Kişi 4 |
| `education` | 3. İş hizmeti | Kişi 4 |
| `admin` | 3. İş hizmeti (geri bildirim onayı, risk eşikleri) | Kişi 4 |
| `auth` | 4. Altyapı hizmetleri | Kişi 2 |

**Diğer parçalar:** `gateway/src/middleware/` (JWT doğrulama, izin denetimi, `X-Request-Id`) ve `gateway/src/lib/audit.js` 4. katmandadır. `gateway/src/clients/` (gRPC, link-check, notification ve SOAP istemcileri) ile `packages/db-models/` 5. katmandadır. Model dosyası, MongoDB ve compose tanımı 6. katmandadır.

## 3. Ders slaytıyla karşılaştırma

Kaynak: YZM 3219, Doç. Dr. Müge Özçevik, SOA4 slaytları, s. 24 (katman şekli) ve s. 25–30 (her sayfada bir katman). Tanımlar kısaltılarak alındı. Karşılaştırma tarihi: 2026-12-25.

| Katman | Slayttaki tanım | Eşleme tanımla örtüşüyor mu? |
|---|---|---|
| 1. İşletme alanı (s. 25) | Ortak yetenekleri ve işlevleri paylaşan, üst düzey bir iş hedefi için iş birliği yapan iş süreçlerini içeren işlevsel etki alanı. Örnek: krediler, sigorta, bankacılık | **Evet, düzeltmeyle.** Tanım bir iş alanını anlatır; eşlememizde yalnız aktörler ve paneller vardı. §1'e iş alanımız eklendi: dolandırıcılıktan korunma. Aktörler ve Vue panelleri slaytta geçmez; bu alanın kullanıcıya açılan yüzü olarak burada tutulur ([`decisions.md`](decisions.md) §13.1) |
| 2. İş prosesi (s. 26) | İyi tanımlanmış, iri taneli süreçler. Çok sayıda ince taneli işlem ek yük ve verimsizlik doğurur | **Evet.** Üç iri taneli süreç var: mesaj analizi, ihbar, aile uyarısı. Ön yüz analizin adımlarını tek tek çağırmaz, tek istek gönderir |
| 3. İş hizmeti (s. 27) | İşin, daha fazla parçalanamayana kadar küçük alt işlemlere ayrılması; ince taneli. Arayüzler WSDL ile dışa açılır | **Evet.** Sınıflandırma ve ihbar kaydı süreçlerden ayrılmış hizmetlerdir. WSDL'i yalnız ComplaintService kullanır; ClassifierService'in sözleşmesi `.proto`, REST hizmetlerininki OpenAPI'dir |
| 4. Altyapı hizmetleri (s. 28) | Tek bir iş koluna özgü olmayan, birden fazla iş kolunda kullanılabilen servisler: teknik hizmet (kimlik ve olay yönetimi gibi), erişim, yönetim ve izleme, etkileşim servisleri | **Evet.** auth kimlik yönetimine, notification olay bildirimine, audit kaydı yönetim ve izlemeye karşılık gelir. link-check de başka bir iş alanında olduğu gibi kullanılabilir |
| 5. Bileşen gerçekleme (s. 29) | Servis işlevselliğini uygulayan, birlikte çalıştığı bileşenlerden yalıtılabilen özerk yazılım birimleri | **Evet.** Her servis ayrı konteynerde çalışan kendi kodudur; gateway modülleri ve `packages/db-models` de bu katmandadır |
| 6. Operasyonel bileşenler (s. 30) | CRM ve ERP sistemleri, veritabanı sistemleri ve uygulamaları, diğer paket uygulamalar | **Evet.** MongoDB veritabanı sistemidir; Mailpit ve Google Safe Browsing hazır alınan yazılımlardır; kurum sistemi benzetimi CRM/ERP gibi dış bir iş sisteminin yerini tutar. Model dosyası ve konteynerler slaytta geçmez, çalışma ortamının parçası olarak eklendi |

**Ad farkı.** Slayt 6. katmana "Operasyonel sistemler" der. Bu belge, hocanın verdiği ad olan "Operasyonel bileşenler"i kullanır ([`instructor-answers.md`](instructor-answers.md)).

## 4. Katman diyagramı ve dağıtım görünümü

Kaynak dosyalar ve PNG çıktıları `docs/diagrams/` altındadır:
- [`soa-layers.mmd`](diagrams/soa-layers.mmd) → [`soa-layers.png`](diagrams/soa-layers.png)
- [`deployment.mmd`](diagrams/deployment.mmd) → [`deployment.png`](diagrams/deployment.png)

Bantlar hocanın sırasıyla yukarıdan aşağıya dizilir; oklar çağrının yönünü, etiketler protokolü ve portu gösterir.

### 4.1 Katmanlar arası çağrılar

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
    sync["Durum eşitleme<br/>60 sn'lik iş"]
    alert["Aile uyarısı<br/>HIGH_RISK_DETECTED"]
  end
  subgraph L3["3. İş hizmeti"]
    direction LR
    classifier["ClassifierService<br/>ml-service"]
    complaintSvc["ComplaintService<br/>complaint-soap"]
    restSvc["family · notifications · stats<br/>education · admin<br/>REST hizmetleri"]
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
    institution["Kurum sistemi<br/>(benzetim)"]
  end

  actors --> vue
  vue -- "REST/JSON :8080" --> analyze
  vue -- "REST/JSON :8080" --> complain
  vue -- "REST/JSON :8080" --> restSvc
  vue -- "REST/JSON :8080" --> auth
  analyze -- "gRPC :50051" --> classifier
  analyze -- "dahili REST :3001" --> linkcheck
  analyze --> alert
  alert -- "dahili REST :3002<br/>HIGH_RISK_DETECTED" --> notify
  complain -- "SOAP/XML :8001<br/>CreateComplaint" --> complaintSvc
  sync -- "SOAP/XML :8001<br/>GetComplaintStatus" --> complaintSvc
  sync -- "dahili REST :3002<br/>COMPLAINT_STATUS_CHANGED" --> notify
  restSvc -- "dahili REST :3002<br/>FAMILY_INVITE, okundu" --> notify
  analyze --> audit
  complain --> audit
  auth --> audit
  classifier --> pyCode
  complaintSvc --> nodeCode
  restSvc --> nodeCode
  linkcheck --> nodeCode
  notify --> nodeCode
  nodeCode --> dbModels
  nodeCode -- "MongoDB :27017" --> mongo
  linkcheck -- "HTTPS" --> gsb
  notify -- "SMTP :1025" --> mailpit
  pyCode --> modelFile
  complaintSvc --> institution
  institution -- "MongoDB :27017" --> mongo
  dbModels -- "MongoDB :27017" --> mongo
  pyCode -- "MongoDB :27017" --> mongo

  %% Invisible links keep the six bands stacked in the instructor's order.
  L1 ~~~ L2
  L2 ~~~ L3
  L3 ~~~ L4
  L4 ~~~ L5
  L5 ~~~ L6
  audit ~~~ pyCode
  audit ~~~ nodeCode
  linkcheck ~~~ dbModels
  alert ~~~ classifier
  alert ~~~ restSvc
  dbModels ~~~ mongo
  pyCode ~~~ modelFile
```

notification'a dört yoldan çağrı gelir, hepsi dahili REST 3002 üzerindendir:
- aile uyarısı (`HIGH_RISK_DETECTED`);
- aile daveti (`FAMILY_INVITE`, family modülü);
- ihbar durum eşitlemesi (`COMPLAINT_STATUS_CHANGED`);
- notifications modülünün okundu uçları.

`packages/db-models` paketini yalnız gateway kullanır (istatistik). Node modüllerinin diğer okuma ve yazmaları sürücüyle doğrudan MongoDB'ye gider. complaint-soap kendi kayıtlarını kurum sistemi olarak yazar.

### 4.2 Dağıtım görünümü (docker-compose.yml)

```mermaid
flowchart TB
  browser["Tarayıcı, grpcurl, SoapUI, mongosh<br/>(ana makine)"]
  subgraph net["Compose ağı (default)"]
    direction TB
    frontend["frontend · nginx<br/>127.0.0.1:5173 → 5173"]
    gateway["gateway · Express<br/>127.0.0.1:8080 → 8080"]
    subgraph inner["Arka uç servisleri"]
      direction LR
      ml["ml-service · gRPC<br/>127.0.0.1:50051 → 50051"]
      lc["link-check<br/>3001, yalnız iç ağ"]
      nt["notification<br/>3002, yalnız iç ağ"]
      soap["complaint-soap · SOAP<br/>127.0.0.1:8001 → 8001"]
    end
    subgraph ops["Altyapı"]
      direction LR
      mongo[("mongo<br/>127.0.0.1:27017 → 27017")]
      mailpit["mailpit<br/>SMTP 1025 (iç ağ)<br/>web 127.0.0.1:8025 → 8025"]
    end
  end
  gsb["Google Safe Browsing<br/>HTTPS 443 (internet)"]

  browser -- "HTTP" --> frontend
  browser -- "REST" --> gateway
  gateway -- "gRPC" --> ml
  gateway -- "REST" --> lc
  gateway -- "REST" --> nt
  gateway -- "SOAP" --> soap
  gateway -- "Mongo" --> mongo
  ml -- "Mongo" --> mongo
  lc -- "Mongo" --> mongo
  nt -- "Mongo" --> mongo
  soap -- "Mongo" --> mongo
  nt -- "SMTP" --> mailpit
  lc -- "HTTPS" --> gsb
```

**Ana makineye açık portlar** (hepsi yalnız `127.0.0.1` üzerinde):

| Port | Ne için |
|---|---|
| 5173 | Ön yüz |
| 8080 | Gateway |
| 50051 | grpcurl ile deneme |
| 8001 | SoapUI ile deneme |
| 27017 | mongosh ve Compass |
| 8025 | Mailpit arayüzü |

**Yalnız iç ağda kalanlar:** 3001 (link-check), 3002 (notification), 1025 (Mailpit SMTP).

Tarayıcı yalnız 5173'teki sayfayı ve 8080'deki gateway'i çağırır. MongoDB portu ana makineye yalnız geliştirme araçları için açıktır. MongoDB'yi `db/docker-compose.mongo.yml` tanımlar ve kök compose dosyası onu `include` ile alır.

## 5. Mimariye uygun API

Hocanın cevabına göre "mimariye uygun API" ayrı bir iş değildir ([`decisions.md`](decisions.md) §13.2). Node.js/Vue.js ile yazılan API'nin ve hazır API'nin mimaride doğru katmana oturması demektir.

Gösterilecek örnek `POST /messages/analyze` akışıdır. Vue paneli (`AnalyzeView`) yalnızca bu gateway ucunu çağırır; arkadaki hiçbir servise doğrudan gitmez. Node.js API'si (gateway) iki katmana oturur:
- iş süreçleri (analiz, ihbar) 2. katmanda,
- family, notifications, stats, education ve admin uçları 3. katmanda.

Kimlik doğrulama ve audit 4. katmandadır.

Akışın adımları, yanıttaki `steps[].name` adlarıyla:

| Sıra | Adım (`steps[].name`) | Basamak | Katman | Bileşen | Protokol |
|---|---|---|---|---|---|
| 0 | – | Giriş | 1. İşletme alanı → 2. İş prosesi | `AnalyzeView` → gateway; JWT ile `messages:analyze` izni denetlenir (4. katman) | REST / JSON, 8080 |
| 1 | `classify` | İş hizmeti | 3. İş hizmeti | `ClassifierService.ClassifyMessage` (ml-service) | gRPC, 50051 |
| 2 | `link_check` | Altyapı hizmeti | 4. Altyapı hizmetleri | link-check (`POST /internal/link-check`) | Dahili REST, 3001 |
| 2a | (link-check'in içinde) | Hazır API | 6. Operasyonel bileşenler | Google Safe Browsing Lookup API v4. Önce kara liste ve önbellek denenir, sonuç yoksa buraya gidilir. | HTTPS |
| 3 | `reported_number` | İş prosesi | 2. İş prosesi | Gönderenin `reported_numbers` kaydına bakılır; varsa `recommendations`'a uyarı eklenir | MongoDB, 27017 |
| 4 | `persist` | İş prosesi | 2. İş prosesi → 6. Operasyonel bileşenler | `messages`, `analysis_results`, istatistik (`recordAnalysisStats`) ve `audit_logs` kaydı | MongoDB, 27017 |
| 5 | `notify` | Altyapı hizmeti | 4. Altyapı hizmetleri | Yüksek riskte notification (`HIGH_RISK_DETECTED`) | Dahili REST, 3002 |

Dört basamak bu sırayla ilerler:
1. iş prosesi (gateway orkestrasyonu),
2. iş hizmeti (ClassifierService),
3. altyapı hizmeti (link-check ve notification),
4. hazır API (Google Safe Browsing).

İş prosesi hiçbir dış servise doğrudan bağlanmaz; her dış bağımlılık kendi katmanındaki hizmetin arkasında durur. `riskLevel`, `persist` adımından önce gateway'de hesaplanır (bkz. §6). Çalışmayan adım `steps[]` listesine girmez: metinde bağlantı yoksa `link_check`, gönderen yoksa `reported_number`, risk yüksek değilse `notify` görünmez.

Akışın sıra diyagramı [`analysis-flow.md`](analysis-flow.md) dosyasındadır; katılımcılar orada da katmanlarıyla yazılıdır.

### ORT-03 e-postasına eklenecek paragraf

> Projemiz "Dolandırıcılık Kalkanı"nda 6 katmanı şöyle eşledik:
>
> - **İşletme alanı:** kullanıcı, aile üyesi, admin ve kurum aktörleri ile Vue panelleri.
> - **İş prosesi:** gateway'deki mesaj analizi, ihbar ve aile uyarısı süreçleri.
> - **İş hizmeti:** gRPC ile ClassifierService, SOAP ile ComplaintService, REST ile aile, bildirim, istatistik, eğitim ve yönetim (admin) hizmetleri.
> - **Altyapı hizmetleri:** kimlik doğrulama/JWT, link kontrolü, bildirim gönderimi, denetim kaydı.
> - **Bileşen gerçekleme:** Python modeli ve Node.js modülleri.
> - **Operasyonel bileşenler:** MongoDB, model dosyası, konteynerler, Mailpit, Google Safe Browsing ve kurum sistemi simülasyonu.
>
> "Mimariye uygun API" örneği olarak POST /messages/analyze akışını gösteriyoruz: iş prosesi (gateway) → iş hizmeti (ClassifierService, gRPC) → altyapı hizmeti (link-check) → hazır API (Google Safe Browsing). Bu eşlemenin dersteki katman tanımlarına uygun olup olmadığını onaylar mısınız?

## 6. Tasarım kararları

| Karar | Gerekçe |
|---|---|
| ML için gRPC | Sınıflandırıcı Python'da, gateway Node.js'te. `.proto` iki dil için de tipli istemci ve sunucu kodu üretir. Alanlar ve `Label` enum'u sözleşmede sabittir. Standart `grpc.health.v1` ile sağlık denetimi hazır gelir. Gateway her analizde bu servisi çağırır; HTTP/2 üzerinde ikili kodlama bu sık iç çağrıya uygundur. |
| Kurum servisi için SOAP | Kamu kurumlarının ihbar sistemleri çoğunlukla WSDL ile tanımlı SOAP servisleridir; benzetim bu biçimi taklit eder. WSDL, operasyonları (`CreateComplaint`, `GetComplaintStatus`) ve `ComplaintFault` hata sözleşmesini makinece okunur biçimde verir; SoapUI ile sözleşmeden doğrudan denenebilir. Servis gerçek bir kuruma bağlı değildir. |
| link-check ayrı bir altyapı hizmeti | Bağlantı denetimi tek bir iş sürecine ait değildir. Kendi verisi (`blacklisted_domains`, `link_checks` önbelleği) ve dış bağımlılığı (Safe Browsing anahtarı ve kotası) vardır. Ayrı serviste olunca anahtar yalnız orada durur. Çöktüğünde analiz `verdict: unknown` ile sürer, gateway etkilenmez. Hazır API de bu hizmetin arkasında kalır. Servis iç ağdadır, ana makineye açık değildir. |
| `riskLevel` yalnız gateway'de hesaplanır | Eşikler (`risk.mediumThreshold`, `risk.highThreshold`) iş kuralıdır, admin `settings` üzerinden değiştirir. ml-service yalnız `risk_score` verir. Eşik değişince modeli yeniden eğitmek ya da ml-service'i yeniden başlatmak gerekmez. Bağlantı `malicious` ise skoru eşiğe çekmek de aynı yerde yapılır. Seviye tek yerde hesaplandığı için ekranlar, istatistikler ve bildirimler aynı değeri görür. |
| `notifications` kaydını ve `readAt` alanını yalnız notification servisi yazar | Alıcıyı, şablonu, kanal tercihini, yinelenen kayıt korumasını (`dedupeKey`) ve yeniden denemeyi tek servis yönetir; iki yazan olursa bu kurallar ikiye bölünür. Gateway okundu isteğini dahili uca iletir ve `notifications` koleksiyonunu yalnız okur ([`decisions.md`](decisions.md) §13.3). Bu kural kodda ve veritabanında uygulanır: `gateway_rw` kullanıcısının `fs_gateway` rolü `notifications` koleksiyonunda yalnız `find` yetkisine sahiptir ([yetki matrisi](nosql/authz.md) §2; K4-11, #168). |

## 7. İzlenebilirlik tablosu (6 SOA isteri)

Altı isterin kanıtı da alındı; hangi kanıtın hangi kipte alındığı [`soa-report.md`](soa-report.md) §10.1'de. Tablo ORT-08 kanıt tablosuna girdi olarak iletilir.

| İster | Katman ve bileşen | Dosya yolu | Uç ya da operasyon | Kanıt | Sahibi |
|---|---|---|---|---|---|
| 6 katmanlı SOA tasarımı | Altı katmanın tamamı | `docs/soa-layers.md`, `docs/diagrams/` | – | Bu belge, §4'teki diyagramlar | Kişi 2 |
| gRPC ile iletişim | 3. İş hizmeti: ClassifierService (ml-service) ← gateway | `contracts/proto/classifier.proto`, `services/ml-service/app/server.py`, `gateway/src/clients/classifierClient.js` | `fraudshield.v1.ClassifierService/ClassifyMessage`, `grpc.health.v1.Health/Check` | [Gerçek modelin grpcurl çıktısı](evidence/grpc/03-classify-15-demo.txt) ve [ML logları](evidence/grpc/04-server-log.txt). Gateway üzerinden alınan ayrı koşunun [aynı `message_id` değerli Gateway ve ML logları](https://github.com/aarda20056-dot/fraudshield/blob/7f0472a6f2a226e68c63ec18c374b20152fb80b1/docs/evidence/grpc/05-gateway-real-model.txt) (#215) | Kişi 1 (sunucu), Kişi 2 (istemci) |
| SOAP ile iletişim | 3. İş hizmeti: ComplaintService (complaint-soap) ← gateway | `contracts/wsdl/complaint.wsdl`, `services/complaint-soap/src/`, `gateway/src/clients/complaintSoapClient.js` | `CreateComplaint`, `GetComplaintStatus`, `ComplaintFault` | [`docs/evidence/soap/`](evidence/soap/README.md): WSDL, iki operasyonun istek ve yanıt zarfları, iki Fault, SoapUI koşusu (`11`–`16`). Gateway ile complaint-soap loglarının `X-Request-Id` eşleşmesi: [`request-tracing.txt`](evidence/gateway/11-request-tracing/request-tracing.txt) (K2-10). [Gerçek kip REST uçtan uca koşusu](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7887737959): SOAP zarfı, durum eşitlemesi, 502 ve yeniden deneme | Kişi 3 (servis, istemci), Kişi 2 (ihbar akışı) |
| Node.js/Vue.js ile yazılmış API | 2. İş prosesi ve 3. İş hizmeti: gateway; 1. İşletme alanı: Vue panelleri | `contracts/openapi/gateway.yaml`, `gateway/src/`, `frontend/src/` | `/api/v1/*` (Swagger UI `/api/v1/docs`), `GET /health` | [`auth-flow.txt`](evidence/gateway/05-auth/auth-flow.txt) (auth akışı), [`08-stats-api/`](evidence/mongo/08-stats-api/) (stats uçları); gerçek kipte ön yüz (`VITE_USE_MOCKS=false`): [ekran görüntüsü](evidence/frontend/real-gateway/S4-canli-kip.png) ve [tarayıcı ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) | Kişi 2 (gateway, sözleşme), Kişi 5 (ön yüz), Kişi 3 ve Kişi 4 (modüller) |
| En az bir hazır API | 6. Operasyonel bileşenler: Google Safe Browsing, 4. katmandaki link-check'in arkasında | `services/link-check/src/` | Safe Browsing Lookup API v4 `threatMatches:find`; içte `POST /internal/link-check` | [`01-live-match.txt`](evidence/safe-browsing/01-live-match.txt): `SAFE_BROWSING_MODE=live`, Google test adresi için `verdict: malicious`, `source: safe_browsing` ve tekrarında blacklist. Aynı yol [gerçek v1.0 model ve canlı Safe Browsing ile yeniden doğrulandı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875271062) | Kişi 2 |
| Mimariye uygun API | 2 → 3 → 4 → 6: gateway → ClassifierService → link-check → Safe Browsing | `gateway/src/modules/messages/`, `docs/analysis-flow.md` | `POST /api/v1/messages/analyze` | §5'teki adım tablosu, [`analysis-flow.md`](analysis-flow.md); [gerçek model ve canlı link-check ile tarayıcı analizi](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875271062): `steps[]`, `familyNotified`, MongoDB kaydı ve link-check kesintisinde HTTP 200 | Kişi 2 |

Kurum ihbar servisi (complaint-soap) gerçek bir kuruma bağlı değildir. Kurum tarafını taklit eden bir benzetimdir, kayıtlarını kendi koleksiyonunda tutar.
