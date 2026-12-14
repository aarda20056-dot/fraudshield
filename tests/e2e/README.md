# Uçtan uca testler (K3-09)

Bütün sistemi compose ile gerçek servislerle açıp **yalnızca gateway'in REST uçları** üzerinden sınar. Test çalıştırıcısı deponun geri kalanıyla aynı: `node:test` (gateway `node --test`, `tests/contracts` ve #141'deki `gateway-auth.test.mjs` de böyle). Ek bağımlılık yoktur; Node 24'ün `fetch` ve `node:test` modülleri yeter.

## Çalıştırma

Depo kökünde:

```bash
npm run e2e:up      # docker compose up -d --wait (kökte .env gerekir), sonra /health bekler
npm run test:e2e    # açık yığının /health'ini bekler, sonra tests/e2e/*.test.mjs dosyalarını sırayla koşar
E2E_DESTRUCTIVE=1 npm run test:e2e   # servis durduran senaryo 6 dahil (PowerShell: $env:E2E_DESTRUCTIVE='1'; npm run test:e2e)
```

- `wait-for-stack.mjs`: gateway `GET /health` 200 dönüp `services.mongo = "up"` olana dek yoklar (varsayılan en çok 180 sn), sonra `modes`, `services` ve Mailpit sürümünü yazar. Compose'a dokunmaz; yığını da açmak için `npm run e2e:up` (`docker compose up -d --wait` + bu betik).
- Dosyalar `--test-concurrency=1` ile sırayla koşar: senaryo 6 servis durdurur, diğerleri o sırada koşmamalı.
- Her koşuda kullanıcılar `e2e-<etiket>-<uuid>@example.com` adresiyle ve rastgele parolayla yeniden açılır; dosyalarda gizli değer yoktur. Koşu veritabanını temizlemez (kayıtlar benzersiz olduğu için yeniden koşu etkilenmez).
- Zamana bağlı adımlar sabit bekleme yerine süre sınırlı yoklama kullanır (`lib/poll.mjs`). Olumsuz e-posta denetimi (senaryo 5) pozitif kontrolle yapılır: aynı olayın e-postası açık ikinci guardian'a ulaştıktan sonra kapalı olanın kutusuna bakılır.

### Ortam değişkenleri

| Değişken | Varsayılan | Not |
|---|---|---|
| `E2E_GATEWAY_URL` | `http://127.0.0.1:8080` | #141 ile aynı ad |
| `E2E_MAILPIT_URL` | `http://127.0.0.1:8025` | Mailpit HTTP arayüzü |
| `E2E_COMPOSE_PROJECT` | `fraudshield` | Konteynerler `com.docker.compose.project` etiketiyle bulunur; `.env` ya da çalışma klasörü gerekmez |
| `E2E_DESTRUCTIVE` | boş | `1` iken senaryo 6 servis durdurur/başlatır |
| `E2E_BLACKLISTED_DOMAIN` | `guvenli-giris.example` | Seed'deki `blacklisted_domains` ve link-check'in mock listesinde var |
| `E2E_NOTIFY_TIMEOUT_MS` | 20000 | Bildirim ve e-posta yoklaması |
| `E2E_COMPLAINT_SYNC_TIMEOUT_MS` | 90000 | Durum eşitleme (60 sn'de bir) yoklaması, kartta en çok 90 sn |
| `E2E_SERVICE_RECOVERY_TIMEOUT_MS` | 90000 | Durdurulan servisin `/health`'te yeniden `up` görünmesi |
| `E2E_WAIT_TIMEOUT_MS` | 180000 | `wait-for-stack.mjs` |

## Mailpit HTTP API (doğrulandı)

Compose'taki imaj `axllent/mailpit:v1.34.1`; `docker inspect` ve `GET /api/v1/info` (`"Version": "v1.34.1"`) ile doğrulandı. Kullanılan uçlar (`lib/mailpit.mjs`):

| Uç | Kullanım |
|---|---|
| `GET /api/v1/info` | Mailpit'e ulaşılabiliyor mu, sürüm |
| `GET /api/v1/search?query=to:"<adres>"&limit=50` | Alıcıya giden iletilerin özetleri (`messages[].ID`, `Subject`, `Snippet`) |
| `GET /api/v1/message/<ID>` | Tam ileti; davet token'ı `Text` alanındaki `<FRONTEND_BASE_URL>/family/invites/<64 hex>` bağlantısından okunur |

Mailpit sürümü değişirse bu üç uç yeniden denetlenmeli (Mailpit'in API'si v1 altında sürümlenir).

## Bağımlılık denetimi ve atlama

Her senaryo başta bağımlılığını denetler; eksikse **nedeniyle atlanır** (skip), başarısız olmaz. Gateway'de bir modülün sahte olduğu (`gateway/src/modules/index.js` → `servesMocks`) HTTP'den görünmez; davranıştan anlaşılır (`lib/dependencies.mjs`):

| Modül | Sahte olduğunun işareti |
|---|---|
| messages (`POST /messages/analyze`) | `mocks/analyzeMessage.json` her istekte aynı `id`'yi ve geçmiş bir `createdAt`'i döndürür; gerçek analiz her istekte yeni kayıt açar |
| complaints (`POST /complaints`) | Var olmayan `messageId` için de 201 döner; gerçek modül 404 `NOT_FOUND` |
| notifications | Yeni açılmış kullanıcıya dolu liste döner ve `PUT /users/me/notification-preferences` saklanmaz |
| family (`GET /family-alerts`) | Guardian olmayan kullanıcıya dolu liste döner |

Ayrıca Mailpit'e ulaşılamıyorsa aile akışı, `docker` CLI ya da compose konteyneri yoksa elle ilerletme ve servis durdurma adımları atlanır. Böylece takım #141'in yalnız `mongo` ve `gateway` açan CI işinde de kırmızıya düşmez.

## Senaryolar ve neye bağlı oldukları

| Senaryo | Dosya | Bugün (main yığını) | Bağımlılık | Nasıl koşulur |
|---|---|---|---|---|
| Aile akışı: grup kur → davet → Mailpit'ten token → kabul → guardian; aynı token 409, üye olmayanın daveti 404 | `s2-family-high-risk.test.mjs` (1. alt test) | **Koşar, geçer** | family modülü, notification, Mailpit (main'de gerçek) | `npm run test:e2e` |
| 1. Normal mesaj → `low`, `familyNotified: false`, notify adımı yok, guardian'a e-posta/in_app yok | `s1-normal-message.test.mjs` | Atlanır | K2-08 (#110) analiz; in_app denetimi ayrıca #154 | #110 birleşip gateway imajı yenilenince `npm run test:e2e` |
| 2. Kara listedeki alan adı → `high`, `familyNotified: true`, notify adımı, guardian'a e-posta; in_app kayıt | `s2-family-high-risk.test.mjs` (2-4. alt testler) | Atlanır | K2-08 (#110); in_app alt testi ayrıca K3-09 (#154) | #110 (+#154) sonrası `npm run test:e2e` |
| 3. `shareMessageText` kapalı → family-alerts metinsiz, açık → metinli, grup dışı göremez | `s3-family-alerts-sharing.test.mjs` | Atlanır | K3-09 (#154) family-alerts ve tercihler; K2-08 (#110) | #154 ve #110 sonrası `npm run test:e2e` |
| 4. `POST /complaints` → complaintNo, aynı messageId 409, rawSoapEnvelope dolu; elle ilerletme → `in_review` (≤90 sn) ve sahibine `COMPLAINT_STATUS_CHANGED` | `s4-complaint-status.test.mjs` | Atlanır | K2-08 (#110), K2-09 (#137); bildirim alt adımı ayrıca #154; `docker` CLI (elle ilerletme `docker exec ... scripts/advance-status.js`) | #110 ve #137 (+#154) sonrası `npm run test:e2e` |
| 5. E-posta kanalı kapalı guardian'a e-posta gitmez, in_app gider | `s5-email-channel-off.test.mjs` | Atlanır | K3-09 (#154) tercih ve bildirim uçları; K2-08 (#110) | #154 ve #110 sonrası `npm run test:e2e` |
| 6a. complaint-soap durdurulunca ihbar 502 `COMPLAINT_SERVICE_UNAVAILABLE`, kayıt `failed`, analiz etkilenmez; servis açılınca aynı ihbar 200 ile `received` | `s6-service-outages.test.mjs` | Atlanır | `E2E_DESTRUCTIVE=1`, `docker`, K2-08 (#110), K2-09 (#137) | Yığını tek başına kullanırken `E2E_DESTRUCTIVE=1 npm run test:e2e` |
| 6b. ml-service durdurulunca analiz 503 `ML_UNAVAILABLE` | `s6-service-outages.test.mjs` | Atlanır | `E2E_DESTRUCTIVE=1`, `docker`, K2-08 (#110) | Aynı |

Senaryo 6 durdurduğu servisi `finally` içinde yeniden başlatır ve gateway `/health`'inde yeniden `up` görünene dek bekler. Paylaşılan bir yığında (başka oturumlar kullanırken) koşturulmamalı.

## Son koşu

2026-12-14, açık yığın (gateway main imajı: messages, complaints ve notifications sahte; family, auth, notification servisi, complaint-soap, ml-service gerçek; `MODEL_BACKEND=stub`), arka arkaya iki koşu, ikisi aynı:

```
tests 11 · pass 2 · fail 0 · skipped 9
✔ senaryo 2 / grup kur → davet → Mailpit'ten token → kabul → guardian
﹣ senaryo 1                       # K2-08 (#110) bekleniyor
﹣ senaryo 2 / analiz, e-posta, in_app (3 alt test)   # K2-08 (#110) bekleniyor
﹣ senaryo 3                       # K3-09 (#154) bekleniyor: GET /family-alerts sahte
﹣ senaryo 4                       # K2-08 (#110) bekleniyor
﹣ senaryo 5                       # K3-09 (#154) bekleniyor: GET /notifications ve tercih uçları sahte
﹣ senaryo 6a, 6b                  # E2E_DESTRUCTIVE=1 ile koşar
```

## CI

CI'ya bağlanması Kişi 2'nin #141'i ("Gateway uçtan uca CI işi") birleştikten sonradır: o iş `node --test "tests/e2e/*.test.mjs"` koşuyor ve yalnız `mongo` ile `gateway`'i açıyor; buradaki senaryolar orada Mailpit ve bağımlılık denetimleriyle atlanır. Tam koşu için işin compose adımına `notification`, `mailpit`, `complaint-soap` ve `ml-service` eklenmeli, tam seed (`npm run seed`, `roles` ve `blacklisted_domains` için) çalıştırılmalı ve komut `npm run test:e2e` olmalı.

Bu dal K3-09'un #154'ü (`k3/K3-09-notifications-api`) üzerine kuruldu; #154 birleşince main'e göre güncellenmeli.
