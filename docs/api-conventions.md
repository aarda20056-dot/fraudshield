# REST API kuralları (gateway)

Sözleşme: [`contracts/openapi/gateway.yaml`](../contracts/openapi/gateway.yaml) (sahibi Kişi 2, K2-01). Bu belge sözleşmenin yanındaki kuralları, hata kodlarını, izin tablosunu ve kökteki `/health` ucunu tek yerde tutar. Ad ve enum kaynakları [`decisions.md`](decisions.md) ve [`enums.md`](enums.md); değişiklik kuralı `decisions.md` dosyasının başındaki kuraldır (PR + etkilenen kişilerin onayı + kanalda duyuru).

## 1. Taban yol, biçim ve belgeler

- Bütün uçlar `/api/v1` altındadır. Kırıcı bir değişiklik gerekirse yeni sürüm `/api/v2` olarak açılır, `/api/v1` aynı anda değişmez.
- Swagger UI `/api/v1/docs` adresindedir ve `gateway.yaml` dosyasını doğrudan `contracts/` klasöründen okur (K2-03).
- Kökteki `GET /health` ucu `/api/v1` dışındadır, 35 operasyona sayılmaz (bkz. §8).
- İstek ve yanıt gövdeleri `application/json; charset=utf-8`. Alan adları camelCase, enum değerleri `enums.md` ile aynıdır.
- Bilinmeyen gövde alanı kabul edilmez (400 `VALIDATION_ERROR`); böylece örneğin `PATCH /users/me` üzerinden `role` değiştirilemez.

## 2. Sözleşmeyi doğrulama

Depo kökünde:

```bash
npm ci
npm run lint:openapi     # Redocly CLI (sürüm package.json'da sabit), kurallar redocly.yaml
npm run test:contracts   # tests/contracts/ altındaki sözleşme denetimleri
npm run check:contracts  # ikisi birden
```

`lint:openapi` OpenAPI 3.0.3 yapısını, her örneğin şemaya uyduğunu (fazla alan da hata sayılır) ve her operasyonda `x-owner` ile `x-role` bulunduğunu denetler. `test:contracts` ise şunları denetler:

- `decisions.md` §3'teki 35 operasyonun tamamı dosyada ve başka operasyon yok.
- auth, messages, complaints, family ve notifications gruplarının 25 operasyonu tam (şema ve örnek).
- Liste uçları `{items, page, limit, total}` zarfında döner.
- Enum değerleri `enums.md` ile aynı.
- Bu belgedeki izin ve hata kodu tablolarıyla sözleşme birbirini tutuyor.

`gateway.yaml` dosyasına PR açan herkes bu iki komutu çalıştırır. CI kurulunca (K2-04) aynı komutlar her PR'da otomatik koşar.

## 3. Kimlik doğrulama

- Korumalı uçlar `Authorization: Bearer <accessToken>` başlığı ister. Erişim belirteci 15 dakika geçerli bir JWT'dir (HS256; `sub` = kullanıcı kimliği, `role` = `user` | `admin`).
- Yenileme belirteci 7 gün geçerlidir ve **istek gövdesinde** `{refreshToken}` olarak taşınır, çerez kullanılmaz. Her `POST /auth/refresh` çağrısında eski belirteç silinip yeni çift üretilir (rotation). Veritabanında yalnızca belirtecin SHA-256 özeti (`sessions.refreshTokenHash`) durur.
- Kimlik doğrulama istemeyen (public) uçlar yalnızca şunlardır: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`. Bunlara ek olarak kökteki `GET /health` da açıktır.
- 401 yanıtının iki ayrı kodu vardır. `UNAUTHORIZED` belirtecin olmadığını ya da geçersiz olduğunu söyler. `TOKEN_EXPIRED` ise belirtecin süresinin dolduğunu söyler; ön yüz bu kodu alınca `POST /auth/refresh` ucunu **bir kez** dener, o da 401 dönerse kullanıcıyı giriş ekranına gönderir.

## 4. Roller ve izinler

- Uygulama rolleri yalnız `user` ve `admin`dir. Aile içindeki `protected` | `guardian` ayrımı bir uygulama rolü değildir; family modülü tarafından `family_groups.members[].role` alanından denetlenir.
- Her operasyon sözleşmede `x-role` ile en düşük rolü (`public`, `user`, `admin`), korumalı operasyonlar `x-permission` ile `<module>:<action>` biçimindeki izni taşır. `requirePermission` ara katmanı izni `roles` koleksiyonundan okur ve izin yoksa 403 `FORBIDDEN` döner.
- `roles` seed'i (Kişi 4) aşağıdaki tabloyla birebir aynı olmalıdır: `{name: 'user', permissions: [...]}` ve `{name: 'admin', permissions: [...]}`.
- **Sahiplik:** liste ve okuma uçları yalnız istek sahibinin kayıtlarını görür. Başkasına ait bir kaydın kimliği istendiğinde 404 `NOT_FOUND` döner, 403 dönmez; böylece kaydın var olup olmadığı sızdırılmaz.

| İzin | Uç(lar) | user | admin |
|---|---|---|---|
| `auth:read-profile` | `GET /users/me` | ✓ | ✓ |
| `auth:update-profile` | `PATCH /users/me` | ✓ | ✓ |
| `auth:list-devices` | `GET /users/me/devices` | ✓ | ✓ |
| `messages:analyze` | `POST /messages/analyze` | ✓ | ✓ |
| `messages:list` | `GET /messages` | ✓ | ✓ |
| `messages:read` | `GET /messages/{id}` | ✓ | ✓ |
| `messages:feedback` | `POST /messages/{id}/feedback` | ✓ | ✓ |
| `complaints:create` | `POST /complaints` | ✓ | ✓ |
| `complaints:list` | `GET /complaints` | ✓ | ✓ |
| `complaints:read` | `GET /complaints/{id}` | ✓ | ✓ |
| `family:create-group` | `POST /family-groups` | ✓ | ✓ |
| `family:read-group` | `GET /family-groups/mine` | ✓ | ✓ |
| `family:invite` | `POST /family-groups/{id}/invites` | ✓ | ✓ |
| `family:accept-invite` | `POST /family-invites/{token}/accept` | ✓ | ✓ |
| `family:remove-member` | `DELETE /family-groups/{id}/members/{userId}` | ✓ | ✓ |
| `family:read-alerts` | `GET /family-alerts` | ✓ | ✓ |
| `notifications:list` | `GET /notifications` | ✓ | ✓ |
| `notifications:mark-read` | `PATCH /notifications/{id}/read`, `POST /notifications/read-all` | ✓ | ✓ |
| `notifications:read-preferences` | `GET /users/me/notification-preferences` | ✓ | ✓ |
| `notifications:update-preferences` | `PUT /users/me/notification-preferences` | ✓ | ✓ |
| `stats:read` | `GET /stats/summary`, `/stats/weekly-by-category`, `/stats/top-reported-numbers`, `/stats/malicious-domains` | – | ✓ |
| `education:read` | `GET /education-contents`, `GET /education-contents/{slug}` | ✓ | ✓ |
| `admin:read-feedback` | `GET /admin/feedback` | – | ✓ |
| `admin:review-feedback` | `PATCH /admin/feedback/{id}` | – | ✓ |
| `admin:read-settings` | `GET /admin/settings` | – | ✓ |
| `admin:update-settings` | `PUT /admin/settings` | – | ✓ |

Toplam 26 izin: `user` rolü 21 izin taşır, `admin` rolü 26 iznin hepsini. Yeni bir uç yeni bir izin gerektiriyorsa önce bu tabloya ve sözleşmeye PR açılır, ardından seed güncellenir.

## 5. Hata gövdesi ve kodlar

Bütün hatalar aynı gövdeyle döner:

```json
{ "code": "ML_UNAVAILABLE", "message": "Sınıflandırma servisine şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", "details": null, "requestId": "2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c" }
```

- `code` makinenin okuduğu sabit değerdir (`BÜYÜK_HARF_ALT_ÇİZGİ`). Ön yüz davranışını yalnız buna göre seçer.
- `message` kullanıcıya gösterilebilir Türkçe bir cümledir. Yığın izi, sorgu ya da iç adres içermez.
- `details` koda göre bir nesnedir ya da `null` olur. Doğrulama hatalarında `{issues: [{path, message}]}` biçimindedir.
- `requestId` her istekte gateway'in ürettiği UUID'dir. Aynı değer `X-Request-Id` yanıt başlığında döner, gateway logunda yer alır ve dahili HTTP çağrılarına (link-check, notification, complaint-soap) aynı başlıkla taşınır.

`decisions.md` §3'teki durum kodları 400, 401, 403, 404, 409, 429, 502, 503 ve 504'tür. Bunlara ek olarak beklenmeyen hatalarda 500 `INTERNAL_ERROR`, gateway `roles` koleksiyonunu okuyamadığında (MongoDB'ye ulaşılamıyor) korumalı uçlarda 503 `SERVICE_UNAVAILABLE` döner; bu iki kod sözleşmede tek tek operasyonlara yazılmaz.

| Kod | HTTP | Ne zaman | `details` |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Gövde, yol ya da sorgu parametresi doğrulanamadı | `{issues: [{path, message}]}` |
| `MESSAGE_HAS_NO_SENDER` | 400 | `POST /complaints`: mesajın gönderen alanı boş | `{messageId}` |
| `UNAUTHORIZED` | 401 | Erişim belirteci yok ya da geçersiz | `null` |
| `TOKEN_EXPIRED` | 401 | Erişim belirtecinin süresi dolmuş | `null` |
| `INVALID_CREDENTIALS` | 401 | `POST /auth/login`: e-posta ya da parola hatalı | `null` |
| `INVALID_REFRESH_TOKEN` | 401 | `POST /auth/refresh`: belirteç bulunamadı, süresi geçti ya da çıkışta silindi | `null` |
| `FORBIDDEN` | 403 | Rolün bu işlem için izni yok; family uçlarında ayrıca grubun üyesi olan istek sahibinin yetkisi yetmiyor (kurucu değil, başkasını çıkaramaz). Grubun üyesi olmayan 404 `NOT_FOUND` alır | `{permission}` ya da `null` |
| `FAMILY_INVITE_EMAIL_MISMATCH` | 403 | `POST /family-invites/{token}/accept`: davet başka bir e-postaya gönderilmiş | `null` |
| `NOT_FOUND` | 404 | Yol ya da kayıt yok, veya kayıt istek sahibine ait değil | `null` |
| `EMAIL_ALREADY_REGISTERED` | 409 | `POST /auth/register`: e-posta kayıtlı | `null` |
| `COMPLAINT_ALREADY_EXISTS` | 409 | `POST /complaints`: aynı mesaj için `failed` olmayan ihbar var | `{complaintId, status}` |
| `FAMILY_GROUP_ALREADY_EXISTS` | 409 | `POST /family-groups`: kullanıcının kurduğu grup var | `{groupId}` |
| `FAMILY_INVITE_ALREADY_PENDING` | 409 | `POST /family-groups/{id}/invites`: aynı e-postaya süresi geçmemiş açık davet var | `{email, expiresAt}` |
| `FAMILY_MEMBER_ALREADY_EXISTS` | 409 | Davet edilen ya da daveti kabul eden kişi zaten grup üyesi | `null` |
| `FAMILY_INVITE_ALREADY_ACCEPTED` | 409 | `POST /family-invites/{token}/accept`: token daha önce kullanılmış | `null` |
| `FAMILY_OWNER_CANNOT_LEAVE` | 409 | `DELETE /family-groups/{id}/members/{userId}`: kurucu kendini çıkarmaya çalıştı | `null` |
| `FEEDBACK_ALREADY_REVIEWED` | 409 | Geri bildirim için admin karar verdi (`POST /messages/{id}/feedback`, `PATCH /admin/feedback/{id}`) | `{feedbackId, status}` |
| `RATE_LIMITED` | 429 | Hız sınırı aşıldı (yalnız `/auth/login` ve `/messages/analyze`, §5.1) | `{retryAfterSeconds}` |
| `INTERNAL_ERROR` | 500 | Beklenmeyen hata | `null` |
| `ML_BAD_RESPONSE` | 502 | ml-service `INTERNAL` ya da geçersiz yanıt (`LABEL_UNSPECIFIED`) döndürdü | `{grpcStatus}` |
| `COMPLAINT_SERVICE_UNAVAILABLE` | 502 | complaint-soap'a ulaşılamadı | `{complaintId}` |
| `COMPLAINT_FAULT` | 502 | Kurum servisi `ComplaintFault` döndürdü | `{complaintId, faultCode}` |
| `NOTIFICATION_SERVICE_UNAVAILABLE` | 502 | Davet ya da okundu isteğinde notification servisine ulaşılamadı (analiz akışında bu kod dönmez, bkz. §6) | `null` |
| `SERVICE_UNAVAILABLE` | 503 | Gateway izinleri okuyamadı: MongoDB'ye ulaşılamıyor (korumalı bütün uçlar) | `null` |
| `ML_UNAVAILABLE` | 503 | ml-service kapalı ya da model yüklenmedi (gRPC `UNAVAILABLE` ya da 2 sn içinde bağlantı kurulamadı) | `null` |
| `ML_TIMEOUT` | 504 | ml-service bağlı ama 2 sn içinde yanıt vermedi (gRPC `DEADLINE_EXCEEDED`) | `null` |
| `COMPLAINT_SERVICE_TIMEOUT` | 504 | SOAP çağrısı zaman aşımına uğradı | `{complaintId}` |

stats, education ve admin modülleri yeni bir kod gerektirirse kodu bu tabloya ve sözleşmeye aynı PR'da ekler. `test:contracts`, sözleşme örneklerinde geçen her kodun bu tabloda aynı HTTP durumuyla bulunduğunu denetler.

### 5.1 Hız sınırı

Yalnız iki uçta, gateway belleğinde sabit pencereyle sayılır (`gateway/src/middleware/rateLimit.js`). Sınır aşılınca 429 `RATE_LIMITED` döner; `Retry-After` başlığı ve `details.retryAfterSeconds` pencerenin bitmesine kalan saniyedir.

| Uç | Sayılan birim | Varsayılan | Ortam değişkeni |
|---|---|---|---|
| `POST /auth/login` | İstemci adresi ve e-posta birlikte (büyük/küçük harf farkı yok) | 15 dakikada 10 deneme | `LOGIN_RATE_LIMIT` |
| `POST /messages/analyze` | Giriş yapmış kullanıcı | Dakikada 30 analiz | `ANALYZE_RATE_LIMIT` |

- Değişken `0` ise o sınır kapalıdır.
- Girişte doğru ve yanlış denemelerin hepsi sayılır; şeması geçersiz istek (400) sayılmaz. Sayaç e-postayla birlikte tutulduğu için aynı ağdaki başka bir kullanıcının girişi etkilenmez.
- Analizde sayaç kimlik doğrulama ve izin denetiminden sonra çalışır: tokensız istek yine 401 alır. Sınıra takılan istek analize ulaşmaz, kayıt yazılmaz.
- Sayaçlar tek gateway sürecinin belleğindedir; yeniden başlatma sayaçları sıfırlar. Birden çok gateway kopyası çalıştırılırsa ortak bir sayaç gerekir.

## 6. Alt servis hataları ve HTTP karşılıkları

Aşağıdaki tablo gateway'in alt servis hatalarını nasıl çevirdiğini gösterir. Satırlar K2-06, K2-08 ve K2-09'da kodlanır. Servis satırları K2-10'da `docker compose stop` ve `pause` ile elle denendi: [error-mapping.md](evidence/gateway/10-error-mapping/error-mapping.md). `ComplaintFault` satırı sahte SOAP istemcisiyle, otomatik testlerde denenir.

| Durum | Gateway yanıtı | Kayıt |
|---|---|---|
| ml-service kapalı ya da model yüklenmedi (`UNAVAILABLE` ya da 2 sn içinde bağlantı kurulamadı) | 503 `ML_UNAVAILABLE` | Hiçbir koleksiyona yazılmaz |
| Bağlantı varken gRPC 2 sn deadline aşıldı (`DEADLINE_EXCEEDED`) | 504 `ML_TIMEOUT` | Yazılmaz |
| gRPC `INVALID_ARGUMENT` | 400 `VALIDATION_ERROR` | Yazılmaz |
| gRPC `INTERNAL`, diğer kodlar ya da `LABEL_UNSPECIFIED` | 502 `ML_BAD_RESPONSE` | Yazılmaz |
| link-check kapalı ya da 3 sn zaman aşımı | 200; her link `verdict: unknown`, `source: null` | Analiz yazılır |
| notification kapalı, 2 sn zaman aşımı ya da `recipientCount: 0`: analiz akışı | 200; `familyNotified: false` | Analiz yazılır |
| notification kapalı ya da 2 sn zaman aşımı: `POST /family-groups/{id}/invites` | 502 `NOTIFICATION_SERVICE_UNAVAILABLE` | Davet `invites[]` içinden geri alınır |
| notification kapalı ya da 2 sn zaman aşımı: okundu uçları | 502 `NOTIFICATION_SERVICE_UNAVAILABLE` | `readAt` yazılmaz |
| complaint-soap kapalı | 502 `COMPLAINT_SERVICE_UNAVAILABLE` | İhbar `failed`; aynı `clientReferenceNo` ile yeniden denenebilir |
| `ComplaintFault` (`INVALID_REQUEST` \| `COMPLAINT_NOT_FOUND` \| `INTERNAL_ERROR`) | 502 `COMPLAINT_FAULT`, `details.faultCode` | İhbar `failed` |
| SOAP çağrısı 5 sn içinde yanıt vermedi | 504 `COMPLAINT_SERVICE_TIMEOUT` | İhbar `failed` |
| `failed` olmayan ihbarın tekrarı | 409 `COMPLAINT_ALREADY_EXISTS` | Değişmez |

## 7. Sayfalama, sıralama ve filtre

- Bütün liste uçları `page` (1'den başlar, varsayılan 1) ve `limit` (1-100, varsayılan 20) alır. Yanıt zarfı `{items, page, limit, total}` biçimindedir ve `total` filtre uygulandıktan sonraki toplam kayıt sayısıdır.
- Son sayfanın ötesindeki bir sayfa istenirse 200 döner ve `items` boş olur.
- Varsayılan sıralama yeniden eskiyedir (`createdAt`, cihazlarda `lastSeenAt`).
- Filtreler VE ile birleşir. Tarih filtreleri (`from`, `to`) gün olarak verilir ve Europe/Istanbul saatine göre günün başı ve sonu dahil sayılır.
- İstisna: stats uçları sayfalı değildir; `weeks` (1-26, varsayılan 8) ve en çok öğe sayısı olarak `limit` (1-50, varsayılan 10) alır.

## 8. Kökteki `GET /health`

`/api/v1` dışında durur, kimlik doğrulama istemez ve CORS'ta ön yüzün kökenine açıktır. Yanıtı sözleşmede `components.schemas.Health` şemasıdır:

```json
{
  "status": "degraded",
  "modes": { "modelBackend": "real", "safeBrowsingMode": "live" },
  "modelVersion": "v1.0",
  "services": { "mongo": "up", "mlService": "up", "linkCheck": "up", "notification": "up", "complaintSoap": "down" }
}
```

- `status`: `ok` ya da `degraded`. `services` altındaki herhangi bir servis `down` ise `degraded` olur. Gateway kendisi yanıt verebildiği sürece HTTP durumu 200'dür.
- `services.*` alanları `up`, `down` veya denetim yapılandırılmamışsa `null` döner. Compose gateway'e `COMPLAINT_SOAP_URL` verir. Gateway bu servisin `GET /health` yanıtında 200 için `complaintSoap: up`, 503, bağlantı hatası veya zaman aşımında `complaintSoap: down` bildirir. Kalan denetimler K2-06 (`mlService`), K2-07 (`linkCheck`) ve K2-10 (`notification`) kartlarında bağlanır.
- `modes.modelBackend`: compose'ta gateway'e de verilen `MODEL_BACKEND` değeri (`real` | `stub`). `modes.safeBrowsingMode`: link-check'in kendi `/health` yanıtından okunur (`live` | `mock`); link-check'e ulaşılamazsa `null`.
- `modelVersion`: `model_versions` koleksiyonundaki etkin sürüm; yoksa son `ClassifyResponse` içindeki `model_version`, o da yoksa `null`.
- Bu ucu ön yüzdeki kip göstergesi (`ModeIndicator`) ve demo kontrol listesi (ORT-07) okur. `VITE_USE_MOCKS` bu çıktıda yer almaz.

## 9. Kimlik, tarih ve metin biçimleri

- Kimlikler MongoDB ObjectId'dir: 24 karakterlik küçük harfli onaltılık metin. Analiz yanıtındaki `id`, `messages` kaydının kimliğidir; geri bildirim ve ihbar bu değerle yapılır.
- Zaman alanları ISO 8601 biçiminde ve UTC'dir (`2026-12-09T09:15:00Z`).
- `complaintNo` kurumun ürettiği `CMP-<yıl>-<8 karakter>` biçimindedir (ör. `CMP-2026-7K2Q9XHB`). Kuruma hiç ulaşılamamış ihbarda bu alan `null` olur.
- Mesaj metni en çok 2.000 karakterdir. Metnin tamamı loglanmaz.

## 10. Sözleşme uzantıları

| Uzantı | Nerede | Anlamı |
|---|---|---|
| `x-owner` | Her operasyon | Modülü yazan kişi: `Kişi 2`, `Kişi 3` ya da `Kişi 4` |
| `x-role` | Her operasyon | En düşük uygulama rolü: `public`, `user` ya da `admin` (`user` ile işaretli uçlar admin'e de açıktır) |
| `x-permission` | Korumalı operasyonlar | §4'teki izin adı |

## 11. Taslak grupları tamamlama

- **family ve notifications (Kişi 3, K3-02):** tamamlandı. 11 operasyonun şemaları, örnekleri ve 7 yeni hata kodu eklendi, `x-status: draft` kaldırıldı; yol, yöntem ve izin adları değişmedi. Ayrıntı ve dahili bildirim sözleşmesi: [`notification-contract.md`](notification-contract.md). `GET /family-groups/mine` sayfalı değildir (`{items}`).
- **stats, education ve admin (Kişi 4):** 10 operasyon K4-02'deki `docs/nosql/openapi-k4-endpoints.yaml` taslağından aynen taşındı. Değişiklikler K4-08 ve K4-09'da bu dosyaya yapılır, ayrı dosyada tutulmaz.
- Her iki durumda da PR'ı açan `npm run check:contracts` komutunu çalıştırır ve Kişi 2 gözden geçirip birleştirir. Sözleşme ORT-02'de `contracts-v1` etiketiyle dondurulduktan sonra değişiklikler `decisions.md` başındaki kurala tabidir.

## 12. Gateway'e modül ekleme

Gateway iskeleti (K2-03) `gateway/` altındadır; çalıştırma ve test komutlarının özeti [`gateway/README.md`](../gateway/README.md) dosyasındadır. Her modül `gateway/src/modules/<ad>/` klasöründe durur ve sahibi yalnız kendi klasörüne dokunur. Ortak dosyalar (`src/app.js`, `src/middleware/`, `src/lib/`, `src/modules/index.js`) Kişi 2'nindir; bir modüle uç eklemek için bunların hiçbirini değiştirmek gerekmez.

### Klasör düzeni

```
gateway/src/modules/<ad>/
  index.js       createRouter(deps) dışa verir: yollar ve ara katman sırası
  handlers.js    createHandlers(deps) dışa verir: operationId başına bir işleyici
  <grup>.js      isteğe bağlı: bir operationId grubu için işleyici fabrikası
  schemas.js     zod istek şemaları (gövde, sorgu, yol)
  mocks/         operationId başına bir JSON: mocks/<operationId>.json
```

Varsayılan olarak işleyiciler `handlers.js` içinde toplanır. Bir operationId veya ilgili işleyici grubu ayrı dosyaya alınabilir; bu durumda dosya `create<Ad>Handler(deps)` gibi bir fabrika dışa verir ve modülün `index.js` dosyası işleyiciyi `deps` ile oluşturup aynı ara katman sırasıyla router'a bağlar. Bu tercih mevcut `handlers.js` + `service.js` düzenini değiştirmeyi gerektirmez. Örnek: `auth/devices.js` içindeki `createListDevicesHandler`, `auth/index.js` içinde bağlanır.

Kayıt tek yerdedir: `src/modules/index.js` içindeki sıralı liste (`auth`, `messages`, `complaints`, `family`, `notifications`, `stats`, `education`, `admin`). Sekiz modülün hepsi kayıtlıdır. `auth` modülü K2-05'ten beri gerçek veriyle çalışır; diğerleri sahte yanıt döner. Kişi 3 (`family`, `notifications`) ve Kişi 4 (`stats`, `education`, `admin`) kendi klasörlerindeki sahte işleyicileri gerçekleriyle değiştirir, kayıt dosyasına dokunmaz. Gerçek veriye geçişin örneği `auth` modülüdür (aşağıda "Sahte yanıttan gerçek veriye").

### Adımlar (Kişi 3 ve Kişi 4 için)

Bir modüle uç eklerken ya da sahte işleyiciyi gerçeğiyle değiştirirken yalnız `gateway/src/modules/<ad>/` ve `gateway/test/modules/<ad>.test.js` değişir:

1. Uç sözleşmede yoksa önce `contracts/openapi/gateway.yaml` ve gerekiyorsa §4 ile §5 tabloları için PR açılır.
2. `mocks/<operationId>.json` dosyasına sözleşmedeki başarı örneği **aynen** yazılır (liste uçlarında zarfın tamamı).
3. `handlers.js` içine operationId adıyla işleyici eklenir; gerekirse yukarıdaki gibi modül içinde ayrı bir işleyici dosyası kullanılır. İşleyici sözleşmedeki başarı durum kodunu döner. Sözleşme bir `POST` için hem 201 hem 200 yazıyorsa (`POST /complaints`, `POST /messages/{id}/feedback`) sahte işleyici 201 ve onun örneğini döner. Liste uçları `paginate(items, { ...parsePagination(req.query), total })` kullanır; `items` ve `total` sahte dosyadan gelir, böylece sorgusuz istek sözleşmedeki örneğin aynısını döner (örnekte `total`, `items` sayısından büyük olabilir). Filtre uygulandığında `total` verilmez, eşleşen öğe sayısı olur.
4. `index.js` içine yol eklenir. Yol `/api/v1` olmadan ve Express biçiminde yazılır (`/messages/:id`). Sıra her zaman aynıdır: `authenticate`, `requirePermission('<x-permission>')`, varsa `validate({...})`, işleyici. `x-role: public` uçlarda ilk ikisi yazılmaz.
5. `gateway/` içinde `npm test` ve `npm run lint` çalıştırılır.

```js
// gateway/src/modules/<ad>/index.js
import { Router } from 'express';
import { createHandlers } from './handlers.js';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  router.get('/things', authenticate, requirePermission('things:list'), handlers.listThings);

  return router;
}
```

```js
// gateway/src/modules/<ad>/handlers.js
import listThingsMock from './mocks/listThings.json' with { type: 'json' };

export function createHandlers({ paginate, parsePagination }) {
  return {
    listThings(req, res) {
      const { items, total } = listThingsMock;
      res.status(200).json(paginate(items, { ...parsePagination(req.query), total }));
    },
  };
}
```

### Kurallar

- `deps` nesnesi: `authenticate`, `requirePermission`, `validate`, `paginate`, `parsePagination`, `config`, `store`. Modül ortam değişkeni okumaz, `config` kullanır.
- **Sahte yanıttan gerçek veriye:** modülün `index.js` dosyası `export const servesMocks = false;` yazar ve `mocks/` klasörü silinir; sözleşme testi o modülde gövdeyi örnekle karşılaştırmayı bırakır, yanıtı şemaya karşı doğrulamaya devam eder ve kayıtları `gateway/test/fixtures.js` ile hazırlar. Veriye `deps.store` (`gateway/src/data/`: Mongo ve bellek içi eşi aynı arayüzle) üzerinden ya da `packages/db-models` gelince oradan erişilir. Denetim kaydı yalnız `writeAuditLog` (`gateway/src/lib/audit.js`) ile yazılır.
- **Gerçek veri testleri:** `TEST_MONGO_URI` verilirse (CI'da verili) testler `mongo:7.0` üzerinde, `db/init/01-collections.js` doğrulayıcıları kurulmuş geçici bir veritabanında da koşar (`gateway/test/mongo.js`); yoksa yalnız bellek içi depoda koşar.
- Ara katmanlar **yol başına** eklenir. `router.use(authenticate)` yazılmaz: bütün modüller aynı `/api/v1` önekine bağlandığı için böyle bir satır diğer modüllerin isteklerini de keser.
- Ortak şema parçaları `src/lib/schemas.js` içindedir ve oradan içe aktarılır, modülde yeniden yazılmaz: `objectIdSchema`, `idParamsSchema` (`/:id` yolları), `integerQuerySchema(min, max)`, `LABELS`, `RISK_LEVELS`, `CHANNELS`, `FEEDBACK_STATUSES`. Sayfalı listenin sorgu şeması `src/lib/pagination.js` içindeki `paginationQuerySchema`'dır; filtre eklemek için `.extend({...})` kullanılır.
- Yol parametreleri de doğrulanır: ObjectId olmayan bir `id` 404 değil 400 `VALIDATION_ERROR` döner (§5). 404 `NOT_FOUND` biçimi doğru ama kaydı olmayan kimlik içindir. Yol parametresi olan her operasyon sözleşmede 400 yanıtını yazar; yazmayan operasyonda sözleşme uyum testi kırılır.
- JSON gövde, modül yollarından ve dolayısıyla `authenticate`'ten önce ayrıştırılır (herkese açık uçlar da gövde alır). Bu yüzden korumalı bir uca belirteçsiz gönderilen **bozuk JSON** 401 değil 400 `VALIDATION_ERROR` alır. Biçimi doğru bir gövdenin içeriği ise yalnız `authenticate` ve `requirePermission` geçtikten sonra doğrulanır.
- Erişim belirteci `exp` taşımak zorundadır ve `sub` bir ObjectId olmalıdır; aksi halde imza doğru olsa da yanıt 401 `UNAUTHORIZED` olur.
- `status` alanı taşıyan yabancı bir hata (ör. alt servise giden HTTP isteğinin 404 ya da 429 yanıtı) istemciye olduğu gibi yansıtılmaz: loglanır ve 500 `INTERNAL_ERROR` döner. Alt servis hatasını anlamlı bir koda çevirmek isteyen modül §6'daki karşılığıyla `AppError` fırlatır.
- `validate({ body, query, params })` zod şemalarını alır; sonuç `req.validated.body`, `req.validated.query` ve `req.validated.params` içindedir. Gövde şemaları `z.strictObject` ile yazılır (bilinmeyen alan 400).
- Hata döndürmek için `AppError` fırlatılır: `throw new AppError(404, 'NOT_FOUND', 'Kayıt bulunamadı.')` (`src/middleware/errorHandler.js`). Hata gövdesini modül kendisi yazmaz; `res.status(4xx).json(...)` kullanılmaz. Express 5'te `async` işleyicide fırlatılan hata da merkezi hata ara katmanına düşer, `try/catch` gerekmez.
- Log için `req.log` kullanılır; her satır `requestId` taşır. Mesaj metni, parola ve belirteç loglanmaz.
- Yanıtı henüz sözleşmede olmayan taslak (`x-status: draft`) bir uçta sahte gövde serbesttir; şema sözleşmeye eklendiği anda test onu da doğrular. K3-02'den beri böyle bir operasyon yoktur.

### Sözleşme uyum testi

`gateway/test/contract.test.js`, `gateway.yaml` içindeki **her** operasyonu sözleşmeden okuyarak dener; elle liste tutulmaz ve hiçbir operasyon atlanmaz. Her operasyon için şunlar denetlenir:

- Yol var ve sözleşmedeki başarı durum kodunu dönüyor.
- Yanıt gövdesi sözleşmedeki yanıt şemasına uyuyor (`express-openapi-validator`). Testin başındaki "response validation coverage" satırları kapsamı yazar: şu an 35 operasyonun 33'ü şemaya karşı doğrulanır, 2'si gövdesiz 204 döner. Taslak olmayan bir operasyonun yanıt şeması eksikse test kırılır.
- Sorgusuz varsayılan isteğe dönen gövde ve `mocks/<operationId>.json` dosyası sözleşmedeki örnekle aynı (sözleşmede başarı örneği olan operasyonlarda).
- Sözleşmedeki şemasına uymayan yol parametresi (ör. ObjectId olmayan `id`) 400 `VALIDATION_ERROR` alıyor.
- Liste uçları `{items, page, limit, total}` zarfında dönüyor ve `page` ile `limit` değerlerini yansıtıyor.
- Belirteçsiz istek 401 `UNAUTHORIZED`, `x-role: admin` uçlarda `user` belirteci 403 `FORBIDDEN` alıyor.
- Yol tam olarak sözleşmedeki `x-permission` iznini istiyor.

Sözleşmeye eklenen yeni bir operasyon, modülü onu sunana kadar bu testi kırar. Modüle özel davranışlar (doğrulama kuralları, filtreler) `gateway/test/modules/<ad>.test.js` dosyasında denenir.

### Yerelde çalıştırma ve geliştirme belirteci

Gerçek giriş Aşama 2'de gelir. O zamana kadar belirteç `gateway/scripts/dev-token.js` ile üretilir (15 dakika geçerli, `NODE_ENV=production` iken çalışmaz). `JWT_SECRET` kökteki `.env` dosyasından okunur.

```bash
npm ci                                             # depo kökünde, bir kez
npm run token:dev -w gateway -- --role admin       # ya da --role user
npm run dev -w gateway                             # .env okur, dosya değişince yeniden başlar
curl -H "Authorization: Bearer <belirteç>" http://localhost:8080/api/v1/users/me
```

- `MONGO_URI` verilmezse (yalnız geliştirmede) izinler sözleşmedeki `x-role` ve `x-permission` değerlerinden türetilir, kullanıcılar ve oturumlar bellekte tutulur (süreç kapanınca silinir) ve `/health` yanıtında `services.mongo` `null` olur. `MONGO_URI` verildiğinde izinler `roles` koleksiyonundan okunur ve 30 saniye bellekte tutulur.
- MongoDB'ye ulaşılamazsa ya da bağlantı yanıt vermeden asılı kalırsa gateway kapanmaz ve istekler açık kalmaz: `/health` 200 ile `status: degraded` ve `services.mongo: down` döner (denetim en çok 1,5 sn bekler), korumalı uçlar izin okunamadığı için en geç 3 sn içinde 503 `SERVICE_UNAVAILABLE` döner, belirteçsiz istek yine 401 alır. `roles` koleksiyonu boşsa (seed çalışmadıysa) rol bilinmediği için yanıt 403 `FORBIDDEN` olur.
- Compose ile: `.env` içinde `JWT_SECRET` dolu olmalıdır (boşsa `docker compose` komutları hata verir). `docker compose up -d --build gateway` imajı depo kökünden `gateway/Dockerfile` ile derler; Swagger UI http://localhost:8080/api/v1/docs adresindedir.
- Kişi 4'ün seed'i (K4-05) gelene kadar `roles` kayıtları elle eklenir: `mongosh "<MONGO_URI>" gateway/scripts/seed-dev-roles.mongosh.js`. Betik yalnız `user` ve `admin` rol belgelerini §4 tablosuyla aynı izinlerle ekler ya da günceller.
- Ortam değişkenleri yalnız `gateway/src/config/index.js` içinde okunur: `PORT`, `NODE_ENV`, `MODEL_BACKEND`, `SAFE_BROWSING_MODE`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN`, `LOG_LEVEL`, `OPENAPI_PATH`. `JWT_SECRET` her `NODE_ENV` değerinde zorunludur (depoda gömülü anahtar yoktur; testler kendi anahtarını verir). `CORS_ORIGIN` tarayıcının gönderdiği kökenle birebir aynı yazılır: `http://localhost:5173` (sonda `/` ya da yol olursa gateway açılmaz).
