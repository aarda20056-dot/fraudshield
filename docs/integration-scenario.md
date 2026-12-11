# Entegrasyon günü senaryosu (ORT-04)

> **Durum: taslak.** Aşama 3'ün sonunda koşulur; günü Kişi 3 yönetir. Adımlar [`decisions.md`](decisions.md) ve ORT-04 kartından yazıldı. Komutların kesin hali (seed komutu, elle ilerletme betiğinin çıktısı, Safe Browsing test adresi) ilgili kartlar bitince doldurulur; o yerler **doğrulanacak** diye işaretlidir.

Amaç kusursuzluk değil, kopuk halkaları Aşama 4'ten önce bulmaktır. Takılan her nokta anında sahibiyle birlikte issue olur (`blocker` / `major` / `minor`); engelleyiciler aynı gün kapanır.

## Kipler ve ön koşullar (bir gün önce)

| # | Kontrol | Beklenen | Sahibi | Sonuç |
|---|---|---|---|---|
| Ö1 | Temiz klonda `cp .env.example .env`, parolalar ve kipler doldurulur: `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false` | `docker compose config --quiet` hatasız | Kişi 2 | ☐ |
| Ö2 | `docker compose up -d --build` | frontend, gateway, ml-service, link-check, notification, complaint-soap, mongo, mailpit ayakta; `docker compose ps` hepsinde `healthy` | Kişi 2 | ☐ |
| Ö3 | Seed (komut **doğrulanacak**, Kişi 4) | Tam seed yüklü; demo hesapları arasında aile grubu yok | Kişi 4 | ☐ |
| Ö4 | `curl -s http://localhost:8080/health` | `modes.modelBackend = real`, `modes.safeBrowsingMode = live`; `services` altında `mongo`, `mlService`, `linkCheck`, `notification`, `complaintSoap` hepsi `up` | Kişi 2 | ☐ |
| Ö5 | Ön yüz http://localhost:5173 | Kip göstergesi sahte kip uyarısı vermiyor; ağ sekmesinde istekler `:8080/api/v1`'e gidiyor | Kişi 5 | ☐ |
| Ö6 | `curl -s "http://localhost:8001/complaint?wsdl"` ve http://localhost:8025 | WSDL dönüyor; Mailpit açık ve gelen kutusu boş | Kişi 3 | ☐ |

## Örnek mesajlar (`channel = sms`)

Canlıda yazılmaz, yapıştırılır. Kişi 1 gerçek modelin bu üç metni beklenen etiketle sınıflandırdığını gün öncesinde doğrular; gerekirse metinleri değiştirir.

| Kod | Beklenen | `sender` | `text` |
|---|---|---|---|
| M1 | `fraud`, `high` | `+905550000123` | `Kargonuz adres hatası nedeniyle teslim edilemedi. 24 saat içinde http://kargo-teslimat-dogrula.example/odeme adresinden 14,90 TL ödeyip adresinizi güncelleyin, aksi halde gönderiniz iade edilecektir.` |
| M2 | `advertisement`, `low` ya da `medium` | `MODAEVI` | `Sezon sonu indirimi başladı! Tüm ürünlerde %40 indirim hafta sonuna kadar mağazalarımızda. SMS almak istemiyorsanız RET yazıp 3456'ya gönderin.` |
| M3 | `normal`, `low` | `+905320000456` | `Anne akşam yemeğe geliyorum, markete uğrayacağım. Bir şey lazım mı?` |
| M4 | link `malicious`, `source = safe_browsing` | `+905550000789` | Google'ın Safe Browsing test adresini içeren mesaj (**tam adres doğrulanacak**, Kişi 2) |

## A. Hazırlık: aile grubu

İki hesap: **K** (korunan) ve **G** (guardian). İki ayrı tarayıcı profili kullanılır.

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| A1 | K ve G kayıt olur, giriş yapar | İki hesap; JWT `role = user` | – | ☐ |
| A2 | K: Ailem → grup kur (`POST /family-groups {name}`) | 201; K `members[]` içinde `protected` | mongosh: `family_groups` | ☐ |
| A3 | K: G'nin e-postasını davet eder (`POST /family-groups/:id/invites {email}`) | 201; Mailpit'te davet e-postası, içinde `/family/invites/<token>` bağlantısı; `invites[].acceptedAt = null` | Mailpit görüntüsü | ☐ |
| A4 | G: e-postadaki bağlantıyı açar, kabul eder (`POST /family-invites/:token/accept`) | 200; G `members[]` içinde `guardian`; `invites[].acceptedAt` dolu | mongosh: `family_groups` | ☐ |
| A5 | G aynı bağlantıyı yeniden açar | 409 `FAMILY_INVITE_ALREADY_ACCEPTED`; ekran çökmez | – | ☐ |

## B. Analiz (gRPC)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| B1 | K: M3'ü analiz eder | `label = normal`, `riskLevel = low`, `familyNotified = false`; G'ye bildirim yok | – | ☐ |
| B2 | K: M2'yi analiz eder | `label = advertisement`; `familyNotified = false` | – | ☐ |
| B3 | K: M1'i analiz eder | `label = fraud`, `riskLevel = high`, `modelVersion` dolu, `triggers[]` dolu ve metinde vurgulu, `steps[]` içinde `classify`, `link_check`, `reported_number`, `persist`, `notify`; `familyNotified = true` | Ekran görüntüsü (Teknik ayrıntı paneli) | ☐ |
| B4 | ml-service ve gateway logları | Aynı `message_id` iki logda | `docs/evidence/grpc/`: grpcurl çıktısı + iki log | ☐ |
| B5 | mongosh | `messages`, `analysis_results`, `daily_stats`, `risk_events` içinde M1'in kayıtları | `docs/evidence/mongo/` | ☐ |

## C. Link kontrolü (hazır API)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| C1 | K: M4'ü analiz eder | `links[].verdict = malicious`, `source = safe_browsing`; `riskScore` en az `risk.highThreshold` (70) | link-check logu → `docs/evidence/safe-browsing/` | ☐ |
| C2 | mongosh | Alan adı `blacklisted_domains` içinde | `docs/evidence/mongo/` | ☐ |
| C3 | K: M4'ü ikinci kez analiz eder | `source = blacklist` | – | ☐ |

## D. Aile bildirimi

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| D1 | B3'ten sonra mongosh | G için `notifications` içinde `HIGH_RISK_DETECTED`: bir `in_app` (`sent`) ve bir `email` (`sent`) kaydı; `payload` mesaj metni taşımıyor | `docs/evidence/mongo/` | ☐ |
| D2 | G: bildirim zili ve bildirim merkezi | En geç 30 sn içinde okunmamış rozet; uyarı listede | Ekran görüntüsü | ☐ |
| D3 | Mailpit | G'ye Türkçe uyarı e-postası; mesaj metni ve link **yok** | Mailpit görüntüsü | ☐ |
| D4 | G: Ailem → Yakınlarımın Uyarıları (`GET /family-alerts`) | M1 uyarısı risk özetiyle; `messageText = null` | – | ☐ |
| D5 | K: Ayarlar → `shareMessageText` açar; G listeyi yeniler | Aynı uyarıda `messageText` dolu | – | ☐ |
| D6 | G: bildirimi okundu işaretler | `readAt` dolu (mongosh), rozet azalır | – | ☐ |

## E. İhbar ve durum değişimi (SOAP)

| # | Adım | Beklenen sonuç | Kanıt | Sonuç |
|---|---|---|---|---|
| E1 | K: M1 sonucunda "İhbar et" (`POST /complaints {messageId}`) | 201; `complaintNo` `CMP-<yıl>-<8 karakter>`, `status = received` | Ekran görüntüsü | ☐ |
| E2 | K: aynı mesajı yeniden ihbar eder | 409 `COMPLAINT_ALREADY_EXISTS` | – | ☐ |
| E3 | K: ihbar detayı (`GET /complaints/:id`) | Teknik ayrıntı panelinde `complaintNo` ve `rawSoapEnvelope {request, response}` düz metin | Ekran görüntüsü | ☐ |
| E4 | gateway ve complaint-soap logları | Aynı `X-Request-Id` (`requestId`) ve `complaintNo` iki logda | `docs/evidence/soap/`: iki log + zarflar | ☐ |
| E5 | mongosh | `complaints` (statusHistory: `pending`, `received`), `institution_complaints` (`RECEIVED`), `reported_numbers` (`reportCount` arttı) | `docs/evidence/mongo/` | ☐ |
| E6 | Kurum durumunu ilerlet: `node services/complaint-soap/scripts/advance-status.js <complaintNo>` (ya da `STATUS_STEP_SECONDS` süresini bekle) | `institution_complaints.status = IN_REVIEW` | Betik çıktısı | ☐ |
| E7 | En çok 60 sn bekle (durum eşitleme işi) | `complaints.status = in_review`; `statusHistory[]` bir satır büyüdü | mongosh | ☐ |
| E8 | K: bildirim merkezi ve Mailpit | `COMPLAINT_STATUS_CHANGED` bildirimi K'ya düştü (G'ye değil) | Ekran görüntüsü | ☐ |

## F. Hata senaryoları

Her satırdan sonra servis yeniden başlatılır ve `GET /health` denetlenir.

| # | Adım | Beklenen sonuç | Sonuç |
|---|---|---|---|
| F1 | `docker compose stop ml-service`; K bir mesaj analiz eder | 503 `ML_UNAVAILABLE`; `messages`'a kayıt düşmez; ön yüz anlaşılır hata gösterir | ☐ |
| F2 | `docker compose stop complaint-soap`; K yeni bir fraud mesajını ihbar eder | 502 `COMPLAINT_SERVICE_UNAVAILABLE`; `complaints` kaydı `failed`; analiz ekranı etkilenmez | ☐ |
| F3 | `docker compose start complaint-soap`; K "Tekrar gönder" der (gateway yeniden başlatılmaz) | Aynı ihbar `received` olur; `institution_complaints`'te tek kayıt | ☐ |
| F4 | `docker compose stop link-check`; K linkli bir mesaj analiz eder | Analiz sürer; `links[].verdict = unknown`, `source = null` | ☐ |
| F5 | `docker compose stop notification`; K yüksek riskli bir mesaj analiz eder | Analiz sürer; `familyNotified = false` | ☐ |
| F6 | `docker compose stop mailpit`; K yüksek riskli bir mesaj analiz eder, sonra `start mailpit` | `email` kaydı `queued` kalır ve `attempts` artar; Mailpit açılınca `sent` olur | ☐ |

## Kapanış

- [ ] Her adım geçti / kaldı diye işaretlendi; kalanların issue numarası yanına yazıldı.
- [ ] Kanıtlar `docs/evidence/{grpc,soap,safe-browsing,mongo}/` altında.
- [ ] Açık `blocker` issue yok.
- [ ] Çalışan durum `integration-v1` olarak etiketlendi.

| Açılan issue | Öncelik | Sahibi | Durum |
|---|---|---|---|
| | | | |
