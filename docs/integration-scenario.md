# Entegrasyon günü senaryosu (ORT-04)

> **Durum (2026-12-27): kısmen koşuldu.** Akış gerçek kiplerle (`MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`) gateway API'si üzerinden Kişi 2'nin makinesinde koşuldu (`main` 112c74c). Ekrana bağlı adımlar 2026-12-26'da tarayıcıda, `stub` / `mock` kiplerle denendi (EKRAN). 2026-12-27'de temiz klonda, gerçek kiplerle, her adımdan sonra veritabanına bakılarak baştan sona koşuldu (MONGO). Gerçek kiplerle ekipçe tarayıcı provası yapılmadı; `integration-v1` etiketi onu bekliyor. Günü Kişi 3 yönetir.
>
> **Sonuç sütunu:** `☑` geçti, yanındaki kod kanıtı gösterir. `◐` bir parçası kanıtlı, kalanı yanında yazılı. `☐` henüz koşulmadı.
>
> | Kod | Kanıt |
> |---|---|
> | E2E | Uçtan uca takım gerçek kiplerle, 13/13 ([#64, 2026-12-20](https://github.com/aarda20056-dot/fraudshield/issues/64)) |
> | SB | Canlı Safe Browsing, link-check kesintisi ve tarayıcıda canlı kip ([#64, 2026-12-19](https://github.com/aarda20056-dot/fraudshield/issues/64)) |
> | GRPC | [`05-gateway-real-model.txt`](evidence/grpc/05-gateway-real-model.txt), [`03-classify-15-demo.txt`](evidence/grpc/03-classify-15-demo.txt) |
> | İZ | [`08-notification-trace-compose.txt`](evidence/gateway/08-notification-trace-compose.txt): gerçek kipte analiz, bildirim ve koleksiyon sayaçları |
> | HATA | [`error-mapping-real.md`](evidence/gateway/10-error-mapping/error-mapping-real.md): gerçek kipte servis kesintileri |
> | SOAP | [`17-gateway-complaint-flow.txt`](evidence/soap/17-gateway-complaint-flow.txt): ihbar akışı; model `stub` iken alındı, SOAP tarafı kipten bağımsızdır |
> | YOKLAMA | [`04-senaryo-adimlari.txt`](evidence/e2e/04-senaryo-adimlari.txt): D1, D6, E5, E8, F6; `stub` model, adımlar kipten bağımsızdır (2026-12-25, `main` 47e88e8) |
> | EKRAN | [`05-ekran-adimlari.txt`](evidence/e2e/05-ekran-adimlari.txt) ve [görüntüler](evidence/e2e/05-ekran/): A5, D2, D6, E8, F1–F4 iki ayrı oturumla Chrome'da; `stub` model, `mock` Safe Browsing (2026-12-26, `main` b04010c) |
> | MONGO | [`01-preconditions.txt`](evidence/mongo/13-ort04-scenario/01-preconditions.txt) ve [`02-scenario-mongosh.txt`](evidence/mongo/13-ort04-scenario/02-scenario-mongosh.txt): temiz klon, gerçek model, canlı Safe Browsing; adım adım `mongosh` çıktıları (2026-12-27, `main` 21275f9) |
> | UI | [`S4-canli-kip.png`](evidence/frontend/real-gateway/S4-canli-kip.png), [ağ kaydı](evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md), [`S6-analiz-teknik-ayrinti.png`](evidence/frontend/real-gateway/S6-analiz-teknik-ayrinti.png) |

Amaç kusursuzluk değil, kopuk halkaları Aşama 4'ten önce bulmaktır. Takılan her nokta anında sahibiyle birlikte issue olur (`blocker` / `major` / `minor`); engelleyiciler aynı gün kapanır.

## Kipler ve ön koşullar (bir gün önce)

| # | Kontrol | Beklenen | Sahibi | Sonuç |
|---|---|---|---|---|
| Ö1 | Temiz klonda `cp .env.example .env`, parolalar ve kipler doldurulur: `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false` | `docker compose config --quiet` hatasız | Kişi 2 | ☑ MONGO |
| Ö2 | `docker compose up -d --build` | frontend, gateway, ml-service, link-check, notification, complaint-soap, mongo, mailpit ayakta; `docker compose ps` hepsinde `healthy` | Kişi 2 | ☑ SB, MONGO: temiz klonda sekiz konteyner sağlıklı |
| Ö3 | `npm run seed -- --reset`, sonra `npm run seed:check` | Tam seed yüklü; demo hesapları arasında aile grubu yok | Kişi 4 | ☑ MONGO |
| Ö4 | `curl -s http://localhost:8080/health` | `modes.modelBackend = real`, `modes.safeBrowsingMode = live`; `services` altında `mongo`, `mlService`, `linkCheck`, `notification`, `complaintSoap` hepsi `up` | Kişi 2 | ☑ GRPC, MONGO |
| Ö5 | Ön yüz http://localhost:5173 | Kip göstergesi sahte kip uyarısı vermiyor; ağ sekmesinde istekler `:8080/api/v1`'e gidiyor | Kişi 5 | ☑ UI, MONGO |
| Ö6 | `curl -s "http://localhost:8001/complaint?wsdl"` ve http://localhost:8025 | WSDL dönüyor; Mailpit açık ve gelen kutusu boş | Kişi 3 | ☑ MONGO |

## Örnek mesajlar (`channel = sms`)

Canlıda yazılmaz, yapıştırılır. Kişi 1 gerçek modelin bu üç metni beklenen etiketle sınıflandırdığını gün öncesinde doğrular; gerekirse metinleri değiştirir.

| Kod | Beklenen | `sender` | `text` |
|---|---|---|---|
| M1 | `fraud`, `high` | `+905550000123` | `Kargonuz adres hatası nedeniyle teslim edilemedi. 24 saat içinde http://kargo-teslimat-dogrula.example/odeme adresinden 14,90 TL ödeyip adresinizi güncelleyin, aksi halde gönderiniz iade edilecektir.` |
| M2 | `advertisement`, `low` ya da `medium` | `MODAEVI` | `Sezon sonu indirimi başladı! Tüm ürünlerde %40 indirim hafta sonuna kadar mağazalarımızda. SMS almak istemiyorsanız RET yazıp 3456'ya gönderin.` |
| M3 | `normal`, `low` | `+905320000456` | `Anne akşam yemeğe geliyorum, markete uğrayacağım. Bir şey lazım mı?` |
| M4 | link `malicious`, `source = safe_browsing` | `+905550000789` | `Paketiniz teslim edilemedi, adresinizi dogrulayin: http://testsafebrowsing.appspot.com/s/phishing.html` |

## A. Hazırlık: aile grubu

İki hesap: **K** (korunan) ve **G** (guardian). İki ayrı tarayıcı profili kullanılır.

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| A1 | K ve G kayıt olur, giriş yapar | İki hesap; JWT `role = user` | – | ☑ E2E (API) |
| A2 | K: Ailem → grup kur (`POST /family-groups {name}`) | 201; K `members[]` içinde `protected` | mongosh: `family_groups` | ☑ MONGO, E2E (API) |
| A3 | K: G'nin e-postasını davet eder (`POST /family-groups/:id/invites {email}`) | 201; Mailpit'te davet e-postası, içinde `/family/invites/<token>` bağlantısı; `invites[].acceptedAt = null` | Mailpit görüntüsü | ☑ E2E (API, Mailpit) |
| A4 | G: e-postadaki bağlantıyı açar, kabul eder (`POST /family-invites/:token/accept`) | 200; G `members[]` içinde `guardian`; `invites[].acceptedAt` dolu | mongosh: `family_groups` | ☑ MONGO, E2E (API) |
| A5 | G aynı bağlantıyı yeniden açar | 409 `FAMILY_INVITE_ALREADY_ACCEPTED`; ekran çökmez | – | ☑ E2E, EKRAN |

## B. Analiz (gRPC)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| B1 | K: M3'ü analiz eder | `label = normal`, `riskLevel = low`, `familyNotified = false`; G'ye bildirim yok | – | ☑ E2E, MONGO |
| B2 | K: M2'yi analiz eder | `label = advertisement`; `familyNotified = false` | – | ☑ GRPC, MONGO |
| B3 | K: M1'i analiz eder | `label = fraud`, `riskLevel = high`, `modelVersion` dolu, `triggers[]` dolu ve metinde vurgulu, `steps[]` içinde `classify`, `link_check`, `reported_number`, `persist`, `notify`; `familyNotified = true` | Ekran görüntüsü (Teknik ayrıntı paneli) | ☑ İZ, UI, MONGO; M1'in vurgulu ekran görüntüsü alınmadı |
| B4 | ml-service ve gateway logları | Aynı `message_id` iki logda | `docs/evidence/grpc/`: grpcurl çıktısı + iki log | ☑ GRPC |
| B5 | mongosh | `messages`, `analysis_results`, `daily_stats`, `risk_events` içinde M1'in kayıtları | `docs/evidence/mongo/` | ☑ MONGO, İZ |

## C. Link kontrolü (hazır API)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| C1 | K: M4'ü analiz eder | `links[].verdict = malicious`, `source = safe_browsing`; `riskScore` en az `risk.highThreshold` (70) | link-check logu → `docs/evidence/safe-browsing/` | ☑ MONGO, SB |
| C2 | mongosh | Alan adı `blacklisted_domains` içinde | `docs/evidence/mongo/` | ☑ MONGO, SB |
| C3 | K: M4'ü ikinci kez analiz eder | `source = blacklist` | – | ☑ MONGO, SB |

## D. Aile bildirimi

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| D1 | B3'ten sonra mongosh | G için `notifications` içinde `HIGH_RISK_DETECTED`: bir `in_app` (`sent`) ve bir `email` (`sent`) kaydı; `payload` mesaj metni taşımıyor | `docs/evidence/mongo/` | ☑ MONGO, YOKLAMA |
| D2 | G: bildirim zili ve bildirim merkezi | En geç 30 sn içinde okunmamış rozet; uyarı listede | Ekran görüntüsü | ☑ EKRAN: rozet 29,3 sn'de |
| D3 | Mailpit | G'ye Türkçe uyarı e-postası; mesaj metni ve link **yok** | Mailpit görüntüsü | ☑ E2E (Mailpit) |
| D4 | G: Ailem → Yakınlarımın Uyarıları (`GET /family-alerts`) | M1 uyarısı risk özetiyle; `messageText = null` | – | ☑ E2E (API) |
| D5 | K: Ayarlar → `shareMessageText` açar; G listeyi yeniler | Aynı uyarıda `messageText` dolu | – | ☑ E2E (API) |
| D6 | G: bildirimi okundu işaretler | `readAt` dolu (mongosh), rozet azalır | – | ☑ MONGO, YOKLAMA, EKRAN: rozet 2 → 1 |

## E. İhbar ve durum değişimi (SOAP)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| E1 | K: M1 sonucunda "İhbar et" (`POST /complaints {messageId}`) | 201; `complaintNo` `CMP-<yıl>-<8 karakter>`, `status = received` | Ekran görüntüsü | ☑ MONGO, E2E (API) |
| E2 | K: aynı mesajı yeniden ihbar eder | 409 `COMPLAINT_ALREADY_EXISTS` | – | ☑ MONGO, E2E (API) |
| E3 | K: ihbar detayı (`GET /complaints/:id`) | Teknik ayrıntı panelinde `complaintNo` ve `rawSoapEnvelope {request, response}` düz metin | Ekran görüntüsü | ☑ E2E (API); panel: [`18-technical-detail-panel.png`](evidence/soap/18-technical-detail-panel.png) |
| E4 | gateway ve complaint-soap logları | Aynı `X-Request-Id` (`requestId`) ve `complaintNo` iki logda | `docs/evidence/soap/`: iki log + zarflar | ☑ SOAP |
| E5 | mongosh | `complaints` (statusHistory: `pending`, `received`), `institution_complaints` (`RECEIVED`), `reported_numbers` (`reportCount` arttı) | `docs/evidence/mongo/` | ☑ MONGO, YOKLAMA |
| E6 | Kurum durumunu ilerlet: `node services/complaint-soap/scripts/advance-status.js <complaintNo>` (ya da `STATUS_STEP_SECONDS` süresini bekle) | `institution_complaints.status = IN_REVIEW` | Betik çıktısı | ☑ MONGO, E2E, SOAP |
| E7 | En çok 60 sn bekle (durum eşitleme işi) | `complaints.status = in_review`; `statusHistory[]` bir satır büyüdü | mongosh | ☑ MONGO, E2E, SOAP |
| E8 | K: bildirim merkezi ve Mailpit | `COMPLAINT_STATUS_CHANGED` bildirimi K'ya düştü (G'ye değil) | Ekran görüntüsü | ☑ MONGO, E2E, YOKLAMA, EKRAN |

## F. Hata senaryoları

Her satırdan sonra servis yeniden başlatılır ve `GET /health` denetlenir.

| # | Adım | Beklenen sonuç | Sonuç |
|---|---|---|---|
| F1 | `docker compose stop ml-service`; K bir mesaj analiz eder | 503 `ML_UNAVAILABLE`; `messages`'a kayıt düşmez; ön yüz anlaşılır hata gösterir | ☑ MONGO, E2E, İZ, EKRAN |
| F2 | `docker compose stop complaint-soap`; K yeni bir fraud mesajını ihbar eder | 502 `COMPLAINT_SERVICE_UNAVAILABLE`; `complaints` kaydı `failed`; analiz ekranı etkilenmez | ☑ MONGO, E2E, HATA, EKRAN |
| F3 | `docker compose start complaint-soap`; K "Tekrar gönder" der (gateway yeniden başlatılmaz) | Aynı ihbar `received` olur; `institution_complaints`'te tek kayıt | ☑ MONGO, E2E, HATA, EKRAN: tek kayıt sayıldı |
| F4 | `docker compose stop link-check`; K linkli bir mesaj analiz eder | Analiz sürer; `links[].verdict = unknown`, `source = null` | ☑ MONGO, SB, HATA, EKRAN |
| F5 | `docker compose stop notification`; K yüksek riskli bir mesaj analiz eder | Analiz sürer; `familyNotified = false` | ☑ HATA |
| F6 | `docker compose stop mailpit`; K yüksek riskli bir mesaj analiz eder, sonra `start mailpit` | `email` kaydı `queued` kalır ve `attempts` artar; Mailpit açılınca `sent` olur | ☑ YOKLAMA |

## Kapanış

- [ ] Her adım geçti / kaldı diye işaretlendi; kalanların issue numarası yanına yazıldı.
- [ ] Kanıtlar `docs/evidence/{grpc,soap,safe-browsing,mongo}/` altında.
- [ ] Açık `blocker` issue yok.
- [ ] Çalışan durum `integration-v1` olarak etiketlendi.

| Açılan issue | Öncelik | Sahibi | Durum |
|---|---|---|---|
| [#239](https://github.com/aarda20056-dot/fraudshield/issues/239) Bildirimler ekranı: davet bildirimindeki uzun bağlantı satır kırmıyor; metin kartın dışına taşıyor, "İncele" ve "Okundu işaretle" düğmeleri 1280 px'te hiç görünmüyor, 1920 px'te kırpılıyor ([görüntü](evidence/e2e/05-ekran/d2-bildirim-merkezi.png)). "Tümünü okundu say" çalışıyor | minor | Kişi 5 | kapandı |
