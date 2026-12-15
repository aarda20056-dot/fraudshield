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
| `E2E_ALLOW_MISSING` | boş | Virgüllü liste: `messages`, `complaints`, `notifications`, `family-alerts`, `mailpit`, `docker`. Listedeki bağımlılık hazır değilse senaryo başarısız olmak yerine atlanır (bilinmeyen ad hata verir) |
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

## Bağımlılık denetimi: koş, atla ya da başarısız ol

Her senaryo başta bağımlılığını yoklar (`lib/dependencies.mjs`); yoklamanın sonucu üç sınıftan birine girer (`lib/classify.mjs`):

| Sonuç | Ne zaman | Senaryo |
|---|---|---|
| **ready** | Bağımlılık gerçek | Koşar |
| **mock** | Sahte modül davranışı **kanıtlandı**: yanıt `mocks/<operationId>.json` dosyasındaki sabit kimlikleri taşıyor | Nedeniyle atlanır (ör. "K2-09 (#137) bekleniyor") |
| **error** | Diğer her şey: beklenmeyen HTTP durumu (500, 502, 503...), 401, 403, bağlantı hatası/zaman aşımı, tutarsız gövde | **Başarısız olur**, ileti nedeni ve `E2E_ALLOW_MISSING=<ad>` ipucunu verir; ad `E2E_ALLOW_MISSING` listesindeyse atlanır |

Böylece gerçek modül bağlandıktan sonra çıkan bir hata (ör. analizde 503) "eksik özellik" gibi atlanıp yeşil görünmez. Servis durduran senaryo 6 ayrıca yalnız `E2E_DESTRUCTIVE=1` iken koşar, aksi halde atlanır.

Gateway'de bir modülün sahte olduğu (`gateway/src/modules/index.js` → `servesMocks`) HTTP'den görünmez; şu imzalardan anlaşılır (`MOCK_SIGNATURES`):

| Bağımlılık adı | Yoklama | Sahte imzası | Gerçek (ready) |
|---|---|---|---|
| `messages` | İki `POST /messages/analyze` | İkisi de `id 6650a…0051`, `createdAt 2026-12-09T09:15:00Z` | İki 200, iki ayrı `id` |
| `complaints` | Var olmayan `messageId` ile `POST /complaints` | 201, `id 6650a…0121`, `CMP-2026-7K2Q9XHB` | 404 `NOT_FOUND` |
| `notifications` | Yeni kullanıcıyla `GET /notifications`, tercih PUT/GET gidiş-dönüşü | Listede `6650a…0141` ve `6650a…0143` | Boş liste ve tercih saklanıyor |
| `family-alerts` | Guardian olmayanla `GET /family-alerts` | Öğede `messageId 6650a…0051` | Boş liste |
| `mailpit` | `GET /api/v1/info` | – | Sürüm döner |
| `docker` | `docker version`, compose konteyneri | – | Konteyner bulunur |

Sınıflandırmanın birim testleri yığın gerektirmez (sahte yanıt ve sahte `fetch` ile): `npm run test:e2e:unit` (`tests/e2e/lib/*.test.mjs`; `test:e2e`'nin `tests/e2e/*.test.mjs` desenine girmez).

Yalnız `mongo` ve `gateway` açan bir ortamda bilerek eksik bırakılanlar belirtilmeli, yoksa takım başarısız olur: `E2E_ALLOW_MISSING=mailpit,docker`. CI işi bütün yığını açtığı için bunu kullanmaz (aşağıda **CI**).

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

2026-12-15, açık paylaşılan yığın. #110 main'e birleşti ama yığındaki gateway imajı daha eski (yeniden derlenmedi): analiz ucu hâlâ sahte imzayla yanıt veriyor. complaints ve notifications da sahte; family, auth, notification servisi, complaint-soap ve ml-service gerçek; `MODEL_BACKEND=stub`. Sonuç (2026-12-14'teki iki koşuyla aynı):

```
npm run test:e2e        tests 11 · pass 2 · fail 0 · skipped 9
✔ senaryo 2 / grup kur → davet → Mailpit'ten token → kabul → guardian
﹣ senaryo 1, 2 (analiz/e-posta/in_app), 4    # K2-08 (#110) bekleniyor: sahte imza (eski imaj)
﹣ senaryo 3                                   # K3-09 (#154) bekleniyor: GET /family-alerts sahte
﹣ senaryo 5                                   # K3-09 (#154) bekleniyor: GET /notifications sahte
﹣ senaryo 6a, 6b                              # E2E_DESTRUCTIVE=1 ile koşar
npm run test:e2e:unit   tests 47 · pass 47 · fail 0
```

Gateway imajı main'den yeniden derlenince senaryo 1, 2 ve 4'ün analiz adımları koşmaya başlar; ihbar kısmı #137'yi bekler.

## CI

`.github/workflows/ci.yml` → `tests/e2e` işi (#141'de açıldı, #155'te genişletildi):

1. `npm run test:e2e:unit`: sınıflandırma birim testleri (yığın gerekmez).
2. Bütün yığın: `docker compose up -d --build --wait mongo mailpit gateway ml-service link-check notification complaint-soap` (stack işinin listesi, frontend hariç).
3. Tam seed: `npm run seed -- --reset` (`roles`, `blacklisted_domains`, bildirim şablonları), ardından #141'in `seed-auth.mongosh.js` adımı.
4. `E2E_DESTRUCTIVE=1 npm run test:e2e`: tek kullanımlık yığın olduğu için senaryo 6 da koşar.

`E2E_ALLOW_MISSING` CI'da **verilmez**: hazır olmayan bir bağımlılık (Mailpit, docker, 5xx/401/403, bağlantı hatası) senaryoyu başarısız eder. Atlanan tek şey sahte modül imzası kanıtlanan uçlardır; birleşmemiş kartların (ör. #137) senaryoları bu yüzden "… bekleniyor" nedeniyle atlanır ve kart birleşince kendiliğinden koşmaya başlar.

Bu dal K3-09'un #154'ü (`k3/K3-09-notifications-api`) üzerine kuruldu; #154 birleşince main'e göre güncellenmeli.
