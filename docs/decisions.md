# Ortak sözlük ve kararlar (v2) — tüm kartlar buna uyar

> **Değişiklik kuralı (ORT-02 ile donduruldu).** Bu dosyada ve `contracts/` altındaki sözleşmelerde ad, uç, alan ya da enum değişikliği yalnızca şöyle yapılır:
> 1. Bu dosyaya (ve gerekiyorsa ilgili sözleşme dosyasına) PR açılır; PR başlığı `[ORT-02]` ya da ilgili kart kimliğiyle başlar.
> 2. Değişiklikten etkilenen her kişi PR'ı onaylar (sahipler §1 ve §3'teki tablolarda).
> 3. Birleştirildiği gün ekip kanalında duyurulur.
>
> Sohbette verilen karar bu dosyaya işlenene kadar geçerli sayılmaz. Çelişki olursa §13 geçerlidir. Enum değerlerinin tek tablosu: [`enums.md`](enums.md).

Kural: kod, klasör, uç, alan, koleksiyon, enum adları **İngilizce**. Arayüz metinleri, belgeler ve kart açıklamaları Türkçe. Mongo ve JSON alanları camelCase (Python betikleri dahil); yalnızca .proto alanları snake_case.

## 1. Depo, servisler, portlar
| Klasör | Servis (compose adı) | Port | Sahibi |
|---|---|---|---|
| frontend/ | frontend (Vue 3) | 5173 | Kişi 5 |
| gateway/ | gateway (Node/Express) | 8080 | Kişi 2 (çekirdek) |
| services/ml-service/ | ml-service (Python gRPC) | 50051 | Kişi 1 |
| services/link-check/ | link-check (Node REST, dahili) | 3001 | Kişi 2 |
| services/notification/ | notification (Node REST, dahili) | 3002 | Kişi 3 |
| services/complaint-soap/ | complaint-soap (Node SOAP) | 8001 | Kişi 3 |
| packages/db-models/ | ortak Mongoose modelleri | – | Kişi 4 |
| db/ | init, seed, aggregation ve kanıt betikleri | 27017 (mongo:7.0) | Kişi 4 |
| contracts/ | proto/classifier.proto, wsdl/complaint.wsdl, openapi/gateway.yaml | – | K1 / K3 / K2 |
| docs/ | belgeler | – | herkes |

Ayrıca mailpit (1025/8025). docker-compose.yml ve CI: Kişi 2. Depo iskeleti, README, .env.example, dal kuralı (`k<no>/<kart-id>-kisa-ad`): ORT-01 (tek yer).
Gateway modülleri `gateway/src/modules/<ad>/` altında ve sahipli: auth, messages, complaints (Kişi 2); family, notifications (Kişi 3); stats, education, admin (Kişi 4).

## 2. gRPC (sahibi Kişi 1; Kişi 2 istemciyi bu adlarla yazar)
`package fraudshield.v1; service ClassifierService { rpc ClassifyMessage(ClassifyRequest) returns (ClassifyResponse); }` + standart `grpc.health.v1`.
- ClassifyRequest: message_id, text, sender, channel
- ClassifyResponse: label (enum LABEL_UNSPECIFIED=0, LABEL_NORMAL, LABEL_ADVERTISEMENT, LABEL_FRAUD), risk_score (0-100), probabilities, triggers[] {term, category, weight, pattern_code}, model_version
- Gateway etiketi küçük harfe çevirir: `normal | advertisement | fraud`. Etiketleme dosyaları ve Mongo da bu üç değeri kullanır.
- riskLevel **yalnızca gateway'de** hesaplanır, 3 bant: low 0-39, medium 40-69, high 70-100. Eşikler `settings` koleksiyonundan okunur.
- ML servisi kapalıysa gateway 503 `ML_UNAVAILABLE` döner; bekleyen kayıt ya da sonradan yeniden analiz yok.

## 3. REST (taban /api/v1; sözleşme dosyasının sahibi Kişi 2, modülü yazan sütunda)
| Grup | Uçlar | Yazan |
|---|---|---|
| auth | POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET, PATCH /users/me; GET /users/me/devices | Kişi 2 |
| messages | POST /messages/analyze {text, sender, channel}; GET /messages (page, limit, label, riskLevel, from, to, q); GET /messages/:id; POST /messages/:id/feedback {isCorrect, suggestedLabel, note} | Kişi 2 |
| complaints | POST /complaints {messageId} (tekrarında 409); GET /complaints; GET /complaints/:id | Kişi 2 (SOAP istemci modülü Kişi 3'ten) |
| family | POST /family-groups; GET /family-groups/mine; POST /family-groups/:id/invites {email}; POST /family-invites/:token/accept; DELETE /family-groups/:id/members/:userId; GET /family-alerts | Kişi 3 |
| notifications | GET /notifications; PATCH /notifications/:id/read; POST /notifications/read-all; GET, PUT /users/me/notification-preferences | Kişi 3 |
| stats (admin) | GET /stats/summary, /stats/weekly-by-category, /stats/top-reported-numbers, /stats/malicious-domains | Kişi 4 |
| education | GET /education-contents; GET /education-contents/:slug | Kişi 4 |
| admin | GET /admin/feedback?status=pending; PATCH /admin/feedback/:id {status: approved|rejected}; GET, PUT /admin/settings | Kişi 4 |

- Hata gövdesi: `{code, message, details, requestId}`. Sayfalama: page, limit. Kodlar: 400, 401, 403, 404, 409, 429, 502, 503, 504.
- AnalysisResult: `{id, label, riskScore, riskLevel, modelVersion, triggers[{term, category, weight}], links[{url, verdict, source, warning?}], recommendations[], familyNotified, steps[{name, durationMs}], createdAt}`. Ön yüz vurgulamayı `triggers[].term` değerini metinde arayarak yapar.
- JWT: erişim 15 dk + yenileme belirteci. Ön yüz 401'de bir kez /auth/refresh dener.
- Uygulama rolleri (JWT `role`): `user | admin`. "Aile üyesi" ayrı bir rol değildir; aile grubundaki üyelik rolüdür.

## 4. Aile modeli (tek akış)
Kullanıcı grup kurar (kendisi `protected`), e-postayla davet eder → `family_groups.invites[]` içinde tek kullanımlık token → davetli mevcut hesabıyla (yoksa kayıt olup) kabul eder → `members[] {userId, role: protected|guardian, joinedAt}`. Guardian varsayılan olarak yalnızca risk özetini görür; mesaj metnini ancak korunan kişinin `users.preferences.shareMessageText = true` tercihiyle görür.

## 5. SOAP (sahibi Kişi 3)
ComplaintService, WSDL `contracts/wsdl/complaint.wsdl`. Operasyonlar: `CreateComplaint {clientReferenceNo, reportedNumber, messageText, category, reporterId} → {complaintNo, status, receivedAt}`, `GetComplaintStatus {complaintNo} → {status, updatedAt}`. Hata: SOAP Fault `ComplaintFault {code, message}`.
- Kurum tarafı durumları: RECEIVED, IN_REVIEW, RESOLVED, REJECTED. Kurum kendi koleksiyonuna (`institution_complaints`) ve kendi DB kullanıcısıyla yazar.
- Gateway tarafı `complaints.status`: pending | received | in_review | resolved | rejected | failed; geçmiş `complaints.statusHistory[]` içinde gömülü.
- Durum eşitleme: gateway'de 60 sn'lik iş (Kişi 3) açık ihbarlar için GetComplaintStatus çağırır, değişince COMPLAINT_STATUS_CHANGED bildirimi tetikler.

## 6. Bildirim (sahibi Kişi 3)
Dahili uç `POST /internal/notifications {eventType, userId, payload}`. Olaylar: HIGH_RISK_DETECTED (gateway analiz akışı), FAMILY_INVITE (family modülü), COMPLAINT_STATUS_CHANGED (durum eşitleme işi). Alıcıyı bildirim servisi belirler (guardian üyeler), şablonu `notification_templates` koleksiyonundan okur, `notifications` kaydını **yalnızca o** yazar. Kanallar: `email` (Nodemailer → geliştirmede Mailpit), `in_app`. Durum: queued | sent | failed (+ readAt). Yeniden deneme: kayıt üstünde attempts/nextAttemptAt, en çok 3 deneme; ayrı kuyruk yok. Ön yüz 30 sn'de bir yoklar.

## 7. Link kontrol (sahibi Kişi 2)
Dahili uç `POST /internal/link-check {urls[]}`. Sıra: `blacklisted_domains` → `link_checks` önbelleği (TTL) → Google Safe Browsing. verdict: clean | malicious | unknown; source: blacklist | cache | safe_browsing. Safe Browsing "malicious" derse alan adı `blacklisted_domains`'e eklenir.

## 8. MongoDB — 24 koleksiyon, her birinin gerçek bir yazanı ya da okuyanı var
| Koleksiyon | Yazan | Okuyan / kullanım |
|---|---|---|
| users (gömülü preferences) | gateway auth | hepsi |
| roles | seed | gateway yetki ara katmanı (izinleri buradan okur) |
| family_groups (gömülü members[], invites[]) | gateway family | notification (alıcı seçimi) |
| devices | gateway auth (girişte upsert) | GET /users/me/devices, ayarlar ekranı |
| sessions (TTL) | gateway auth | yenileme belirteci |
| messages (gömülü analysis özeti, links[]; kanala göre polimorfik) | gateway messages | geçmiş ekranı |
| analysis_results (triggers, matchedPatternIds, steps) | gateway messages | detay ekranı, stats |
| link_checks (TTL önbellek) | link-check | link-check |
| scam_categories (ağaç) | seed | stats, education (ml-service kategoriyi scam_patterns.categorySlug alanından alır) |
| scam_patterns | seed (Kişi 1'in kalıp listesinden) | ml-service açılışta yükler; gateway pattern_code → matchedPatternIds eşler |
| reported_numbers | gateway complaints (upsert, sayaç) | analiz akışı (gönderen daha önce ihbar edilmiş mi), stats |
| blacklisted_domains | seed + link-check | link-check |
| complaints (gömülü statusHistory[]) | gateway complaints | ihbar ekranları |
| institution_complaints | complaint-soap | complaint-soap |
| notifications | notification | bildirim merkezi, family-alerts |
| notification_templates | seed | notification |
| user_feedback | gateway messages; admin onayı | ml-service yeniden eğitim |
| training_samples | ml-service betikleri (**tek aktarım: Kişi 1**) | eğitim |
| model_versions | ml-service | gateway (modelVersion), admin özeti |
| daily_stats (bucket) | gateway messages ($inc upsert) | stats |
| risk_events (time-series) | gateway messages | stats |
| audit_logs | gateway (giriş, ihbar, admin işlemleri) | admin |
| education_contents | seed | education uçları |
| settings (anahtar-değer) | admin settings ucu | gateway (risk eşikleri, 60 sn önbellek) |

GridFS (`evidence`) opsiyonel, sayıya dahil değil, yalnızca betikle kanıtlanır.
DB kullanıcıları: gateway_rw, link_check_rw, notification_rw, complaint_soap_rw (yalnız institution_complaints), ml_service (training_samples, model_versions yaz; user_feedback oku/güncelle; scam_patterns oku), analyst_ro, admin.
`$function` / `$accumulator` yalnızca mongosh kanıt betiklerinde; REST'e giden pipeline'lar yerleşik operatör kullanır.
Grafik ↔ pipeline eşlemesi: weekly-by-category, top-reported-numbers, malicious-domains ve summary uçlarının her biri bir pipeline'a ve ön yüzde bir grafiğe/kutucuğa karşılık gelir (4 = 4).

## 9. Tek sahipli işler (çift iş yok)
- Veri etiketleme: tek kart, **Kişi 1 ve Kişi 3** yapar (≈2.500 spam mesajı; 100 kalibrasyon mesajı havuzdan ayrılır, kalan ikiye bölünür: kişi başı ≈1.200 (bkz. §13.3); Cohen kappa ≥ 0,70). Diğerleri etiketlemez. Kılavuz `docs/labeling-guide.md`, sütunlar sample_id, text, label.
- training_samples aktarımı: yalnız Kişi 1. Kişi 4'ün seed betiği bu koleksiyona dokunmaz.
- Depo kurulumu: ORT-01. NoSQL raporu: Kişi 4. SOA raporu: Kişi 2 derler, Kişi 3 protokol karşılaştırmasını yazar. Demo senaryosu ve kanıt tablosu: ortak kartlar; kişisel kartlar yalnızca girdi verir.

## 10. Aşama kuralları
- Bir kartın teslim ölçütü, daha geç aşamadaki bir işe dayanamaz. Aşama 1 teslimleri yalnızca sahte veri/araçla (grpcurl, SoapUI, MSW, mongosh) doğrulanır.
- Aşama 2'de Kişi 4'ün teslimleri mongosh çıktısıdır; API üzerinden CRUD ve grafik kanıtı Aşama 3-4'tedir. stats uçları (Kişi 4) ön yüz panosundan (Kişi 5) **önce** biter.
- Uçtan uca entegrasyon günü Aşama 3'ün **sonundadır**.
- 6 katman tablosunun taslağı Aşama 0'da çıkar ve hocaya sorulur.

## 11. Demo gerçek teknolojiyle yapılır
Demo ve kanıtlar şu kiplerle alınır: `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live` (gerçek anahtar, Google'ın test adresi), `VITE_USE_MOCKS=false`, SOAP gerçek HTTP + WSDL. Gateway `/health` etkin kipleri gösterir; demo kontrol listesi hepsinin canlı olmasını şart koşar. Kanıt tablosunda her protokol için gerçek çağrı kanıtı zorunlu: grpcurl çıktısı + iki tarafın logu, SoapUI istek/yanıt/Fault görüntüsü, gerçek Safe Browsing eşleşmesi. Ön yüzde sonuç ve ihbar ekranlarında "Teknik ayrıntı" paneli: steps (gRPC, link, bildirim süreleri), modelVersion, link source, complaintNo, ham SOAP zarfı. Yedek demo videosu da gerçek servislerle kaydedilir.

## 12. Eşit iş yükü
Her kişi **tam 12 kart**: Aşama 0→2, 1→2, 2→3, 3→2, 4→2, 5→1. Her kartta 7-9 alt adım, kişi başı toplam 96-102. İster dışı işler (devre kesici, hız sınırı, BERTurk, ikinci hazır API, yük testi, Lighthouse, kuyruk) ayrı kart olmaz; en fazla bir kartın son alt adımı olarak "Opsiyonel:" diye yazılır. Ortak kartlar: 8 adet.

## 13. Ek kararlar (hocanın cevapları ve netleştirmeler) — önceki bölümlerle çelişirse bu bölüm geçerlidir

### 13.1 Hocanın 6 SOA katmanı (kesin adlar) ve bizdeki karşılığı
| Katman | Bizdeki karşılığı |
|---|---|
| 1. İşletme alanı | Aktörler ve ihtiyaç: kullanıcı, aile üyesi (guardian), admin, kurum; Vue panelleri |
| 2. İş prosesi | Gateway'deki süreçler: mesaj analizi (POST /messages/analyze orkestrasyonu), ihbar, aile uyarısı |
| 3. İş hizmeti | ClassifierService (gRPC), ComplaintService (SOAP), family, stats ve education REST hizmetleri |
| 4. Altyapı hizmetleri | auth/JWT, link-check, notification gönderimi, audit kaydı |
| 5. Bileşen gerçekleme | Hizmetleri uygulayan kod: Python modeli ve ml-service, Node modülleri, packages/db-models |
| 6. Operasyonel bileşenler | MongoDB, model dosyası, konteynerler, Mailpit, Google Safe Browsing, kurum sistemi |
"Servis katmanı / servis bileşenleri katmanı" gibi eski adlar kullanılmaz. Katman tanımlarının slayttaki açıklamalarıyla karşılaştırılması Kişi 2'nin 6 katman kartında "doğrulanacak" olarak kalır.

### 13.2 Hocanın diğer cevapları
- "Veri kümeleme" = aggregation pipeline (cluster kurulumu istenmiyor).
- "Mimariye uygun API" ayrı bir iş değil: Node.js/Vue.js API'sinin ve hazır API'nin mimaride doğru katmana oturması. Gösterilecek örnek: POST /messages/analyze akışı (iş prosesi → iş hizmeti → altyapı hizmeti → hazır API).
- "5 farklı veri modeli" = belge modelleme biçimleri (ekip yorumu; raporda bu başlıkla tablo): bire bir gömülü (users.preferences), bire çok gömülü (messages.links[], family_groups.members[]), bire çok referanslı (messages → users), çoka çok (analysis_results.matchedPatternIds ↔ scam_patterns), ağaç (scam_categories), bucket (daily_stats), polimorfik (messages, kanala göre), zaman serisi (risk_events), anahtar-değer (settings).
- Açık sorular ORT-03'te ders belgelerinden cevaplandı (2026-12-10); sonuç: `docs/instructor-answers.md`.

### 13.3 Sözleşme ayrıntıları
- `channel`: sms | whatsapp | email.
- Kipler: `MODEL_BACKEND=real|stub`, `SAFE_BROWSING_MODE=live|mock`, `VITE_USE_MOCKS=true|false`. Gateway `GET /health` kökte (/api/v1 dışında): `{status, modes{modelBackend, safeBrowsingMode}, modelVersion, services{}}`; MODEL_BACKEND compose'ta gateway'e de verilir. Ön yüzün sahte kipi ön yüzdeki göstergeden ve ağ sekmesinden doğrulanır. Swagger UI: /api/v1/docs.
- Yenileme belirteci istek gövdesinde, ömrü 7 gün. Sayfalama zarfı: `{items, page, limit, total}`.
- `steps[].name`: classify, link_check, reported_number, persist, notify. `roles` izin adları `<module>:<action>`.
- Risk birleştirme: link verdict `malicious` ise riskScore en az `risk.highThreshold` değerine (varsayılan 70) çekilir (bkz. §13.5); gönderen `reported_numbers`'ta varsa yalnızca `recommendations`'a uyarı eklenir. link-check'e ulaşılamazsa analiz sürer: verdict unknown, source null.
- Bildirim: `POST /internal/notifications` yanıtı `{notificationIds[], recipientCount}`; `familyNotified = recipientCount > 0`. Alıcı: HIGH_RISK_DETECTED → kullanıcının gruplarındaki guardian üyeler; FAMILY_INVITE → payload.email; COMPLAINT_STATUS_CHANGED → userId'nin kendisi. Okundu işareti: gateway `PATCH /internal/notifications/:id/read` ve `POST /internal/notifications/read-all` uçlarına iletir, readAt'i notification servisi yazar (gateway_rw notifications'ta yalnız okur). Bildirim kaydı ve e-posta mesaj metni taşımaz; metin yalnızca GET /family-alerts yanıtında shareMessageText açıksa eklenir.
- Aile: davetli `guardian` olur; `invites[] {email, token, role, expiresAt, acceptedAt}`. GET /family-alerts family modülündedir. `users.preferences {notifications{email, inApp}, shareMessageText}`; PUT /users/me/notification-preferences gövdesi `{email, inApp, shareMessageText}`.
- İhbar: `complaintNo` biçimi `CMP-<yıl>-<8 karakter>`; kurum tarafında durum zamanlayıcıyla ilerler (STATUS_STEP_SECONDS, varsayılan 60) ve demo için elle ilerletme betiği vardır. complaint-soap kapalıysa 502 `COMPLAINT_SERVICE_UNAVAILABLE`, kayıt `failed`; `failed` kayıt aynı clientReferenceNo ile yeniden denenebilir, diğer durumlarda 409. GET /complaints/:id yanıtında `rawSoapEnvelope {request, response}`. `complaints.reportedNumber` alanını Kişi 2 yazar.
- Stats: ortak parametreler `weeks` (varsayılan 8), `limit` (varsayılan 10). Kaynaklar: summary ← daily_stats; weekly-by-category ← risk_events; top-reported-numbers ← complaints + reported_numbers; malicious-domains ← messages.links[]. `recordAnalysisStats()` yardımcısı packages/db-models'te (Kişi 4), Kişi 2'nin messages modülü çağırır. `/admin/settings` anahtarları: risk.mediumThreshold (40), risk.highThreshold (70).
- Veritabanı adı `fraudshield`. `scam_patterns {code, categorySlug, type, pattern, weight, isActive}`; dışa aktarım dosyası services/ml-service/patterns/scam_patterns.json. `user_feedback` mesaj metninin kopyasını (messageText) taşır; ml_service kullandığı kayıtlara `usedInModelVersion` yazar. `audit_logs` admin DB kullanıcısıyla (mongosh/Compass) okunur. Koleksiyon sayımı: 23 collection + 1 timeseries (risk_events) = 24, `system.*` sayılmaz.
- Etiketleme: 100 kalibrasyon mesajı ≈2.500'lük havuzun içinden ayrılır, kalan ikiye bölünür (kişi başı ≈1.200). Kılavuz, bölüştürme ve kappa Kişi 1'in etiketleme kartında; Kişi 3'ün kartı yalnızca kendi payını izler ve ona bağlıdır.
- Klasörler: docs/evidence/{grpc,soap,safe-browsing,mongo}/, tests/e2e/, gateway/src/clients/complaintSoapClient.js, docs/decisions.md.

### 13.4 Ortak kart numaraları (kişi kartlarındaki atıflar buna göre)
ORT-01 proje açılışı · ORT-02 sözleşme toplantısı · ORT-03 hocaya sorular ve cevaplar · ORT-04 entegrasyon günü (Aşama 3 sonu) · ORT-05 kod dondurma · ORT-06 rapor gözden geçirme ve sunum · ORT-07 demo senaryosu, provası, yedek video · ORT-08 teslim paketi ve kanıt tablosu. Eski ORT-09/10/11 numaraları yoktur.

### 13.5 Son netleştirmeler
- Risk tabanı: link `malicious` ise riskScore en az `risk.highThreshold` değerine çekilir (sabit 70 değil; eşik değişirse taban da değişir).
- Adres kuralları (K3-15): Safe Browsing yalnız bildirilmiş adresleri bilir. Gateway adresin kendisine de bakar ve eşleşmede `links[].warning` yazar. Kurum taklidi, benzer harf, `@` hilesi ve bilinen bahis sitelerinde taban `risk.highThreshold`; IP adresi, kısaltılmış ya da bozuk yazılmış adres ve bahis sitesine benzeyen adlarda `risk.mediumThreshold`.
- gRPC kanıtında iki tarafın logu `message_id` ile eşleştirilir (proto alanı). `requestId` yalnızca REST hata gövdesi ve gateway logu içindir.
- SOAP hata eşlemesi (Kişi 2'nin tablosu): ComplaintFault → 502 + failed; zaman aşımı → 504 + failed; servis kapalı → 502 COMPLAINT_SERVICE_UNAVAILABLE + failed.
- `scam_categories` anahtar alanı `slug`; `scam_patterns.categorySlug` ve `education_contents.categorySlug` buna bağlanır. Etkinlik alanı her yerde `isActive`.
- Yenileme gövde alanı `refreshToken`. PATCH /users/me yalnız profil; tercihler yalnız PUT /users/me/notification-preferences ile yazılır.
- `notification_templates`: 3 olay × 2 kanal = 6 şablon. FAMILY_INVITE için in_app kaydı yalnızca davetlinin hesabı varsa açılır.
- `/stats/summary` yanıtı `{weeks, total, byLabel, byRiskLevel, fraudRate, activeModelVersion}`; `weeks` 1-26, `limit` 1-50.
- `/health.services` anahtarları: mongo, mlService, linkCheck, notification, complaintSoap. WSDL ad alanı `urn:fraudshield:complaint:v1`. Kurum durumunu elle ilerletme betiği: services/complaint-soap/scripts/advance-status.js. `family_groups.invites[]` alanı `acceptedAt` (usedAt değil); ihbar kaydında `rawSoapEnvelope` (rawSoapResponse değil).

### 13.6 Kapanan dört nokta
- İhbar ve istatistikteki `category`: gateway en yüksek ağırlıklı tetikleyicinin `categorySlug` değerini gönderir; tetikleyici yoksa `other` (seed'de `other` kategorisi bulunur). Aynı değer `recordAnalysisStats()` çağrısına da verilir.
- `X-Request-Id` başlığı gateway'den HTTP servislerine (link-check, notification, complaint-soap) taşınır ve orada loglanır; SOAP kanıtı bu eşleşmeye dayanır. Yalnızca gRPC kanıtı `message_id` ile eşleştirilir.
- Demo veritabanı tam seed ile kurulur (geçmiş veriler dahil; `--reference-only` yalnızca testlerde), böylece admin panosundaki dört grafik dolu görünür.
- Demo senaryosu (ORT-07) "aile daveti → kabul" adımıyla başlar; Kişi 3'ün demo girdisiyle aynıdır.

### 13.7 K3-01 ve K3-02 ile gelen ekler (SOAP ve bildirim sözleşmeleri)
- `ComplaintFault.code`: `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` (ikisi `soap:Client`), `INTERNAL_ERROR` (`soap:Server`). Fault taşıyan yanıt HTTP 500 ile döner. SOAP sarmalayıcı öğe adları operasyon adlarıyla aynıdır (`CreateComplaint`, `CreateComplaintResponse`, `GetComplaintStatus`, `GetComplaintStatusResponse`); `CreateComplaintRequest` adlı öğe yoktur. SOAPAction: `urn:fraudshield:complaint:v1/<operasyon>`.
- `notifications` kaydına üç alan eklenir: `title`, `body` (servisin şablondan ürettiği metin; şüpheli mesajın metnini ve linkini taşımaz) ve `dedupeKey` (`<eventType>:<olay anahtarı>:<alıcı>:<channel>`, benzersiz indeksli). `GET /notifications` öğesi `{id, eventType, title, body, payload, readAt, createdAt}` döner.
- `GET /family-alerts` `notifications` koleksiyonundan değil, guardian'ın korunan üyelerinin `messages` kayıtlarından (`analysis.riskLevel = high`, guardian'ın `joinedAt` değerinden sonrakiler) okunur. Bildirim tercihleri yalnızca bildirimi etkiler, uyarı ekranını değil. §8 tablosundaki `notifications` satırının okuyanı yalnızca bildirim merkezidir.
- Aile uçlarında grubun üyesi olmayan istek sahibi 404 `NOT_FOUND`, üye olup yetkisi yetmeyen 403 `FORBIDDEN` alır. `GET /family-groups/mine` sayfalı değildir (`{items}`).
- `COMPLAINT_STATUS_CHANGED.payload.status` gateway tarafındaki küçük harfli değerdir: `in_review` | `resolved` | `rejected`.
- `CreateComplaint.clientReferenceNo` ihbar edilen mesajın kimliğidir: 24 karakterlik küçük harfli onaltılık metin (`[a-f0-9]{24}`). `category` slug biçimindedir (`[a-z0-9]+(-[a-z0-9]+)*`, en çok 64 karakter). İki desen WSDL'de, complaint-soap doğrulamasında ve `institution_complaints` / `complaints` doğrulayıcılarında aynıdır (#96).
- complaint-soap kurum tarafını dış bir sistem olarak temsil eder: `packages/db-models` paketini kullanmaz, `institution_complaints` koleksiyonuna resmî `mongodb` sürücüsüyle, kendi veri katmanı (`services/complaint-soap/src/repository.js`) ve kendi DB kullanıcısıyla (`complaint_soap_rw`) erişir. Koleksiyonun kuralı yine Kişi 4'ün doğrulayıcısı ve indeksleridir (`db/init/01-collections.js`) (#95).
- Yeni REST hata kodları: `FAMILY_GROUP_ALREADY_EXISTS`, `FAMILY_INVITE_ALREADY_PENDING`, `FAMILY_MEMBER_ALREADY_EXISTS`, `FAMILY_INVITE_ALREADY_ACCEPTED`, `FAMILY_OWNER_CANNOT_LEAVE` (409); `FAMILY_INVITE_EMAIL_MISMATCH` (403); `NOTIFICATION_SERVICE_UNAVAILABLE` (502; yalnız davet ve okundu uçlarında, analiz akışında dönmez).
- Yeni ortam değişkenleri: notification için `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `FRONTEND_BASE_URL`; gateway için `NOTIFICATION_URL`. Davet bağlantısı `<FRONTEND_BASE_URL>/family/invites/<token>`.
- Ayrıntı: `docs/notification-contract.md`, `docs/soap-examples.md`.
