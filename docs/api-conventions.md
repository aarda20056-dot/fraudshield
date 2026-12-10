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

Toplam 26 izin: `user` rolü 20 izin taşır, `admin` rolü 26 iznin hepsini. Yeni bir uç yeni bir izin gerektiriyorsa önce bu tabloya ve sözleşmeye PR açılır, ardından seed güncellenir.

## 5. Hata gövdesi ve kodlar

Bütün hatalar aynı gövdeyle döner:

```json
{ "code": "ML_UNAVAILABLE", "message": "Sınıflandırma servisine şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", "details": null, "requestId": "2f3a4b5c-6d7e-4f8a-9b9c-1d2e3f4a5b6c" }
```

- `code` makinenin okuduğu sabit değerdir (`BÜYÜK_HARF_ALT_ÇİZGİ`). Ön yüz davranışını yalnız buna göre seçer.
- `message` kullanıcıya gösterilebilir Türkçe bir cümledir. Yığın izi, sorgu ya da iç adres içermez.
- `details` koda göre bir nesnedir ya da `null` olur. Doğrulama hatalarında `{issues: [{path, message}]}` biçimindedir.
- `requestId` her istekte gateway'in ürettiği UUID'dir. Aynı değer `X-Request-Id` yanıt başlığında döner, gateway logunda yer alır ve dahili HTTP çağrılarına (link-check, notification, complaint-soap) aynı başlıkla taşınır.

`decisions.md` §3'teki durum kodları 400, 401, 403, 404, 409, 429, 502, 503 ve 504'tür. Bunlara ek olarak beklenmeyen hatalarda 500 `INTERNAL_ERROR` döner; bu kod sözleşmede tek tek operasyonlara yazılmaz.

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
| `RATE_LIMITED` | 429 | Opsiyonel hız sınırı aşıldı (yalnız `/auth/login` ve `/messages/analyze`) | `{retryAfterSeconds}` |
| `INTERNAL_ERROR` | 500 | Beklenmeyen hata | `null` |
| `ML_BAD_RESPONSE` | 502 | ml-service `INTERNAL` ya da geçersiz yanıt (`LABEL_UNSPECIFIED`) döndürdü | `{grpcStatus}` |
| `COMPLAINT_SERVICE_UNAVAILABLE` | 502 | complaint-soap'a ulaşılamadı | `{complaintId}` |
| `COMPLAINT_FAULT` | 502 | Kurum servisi `ComplaintFault` döndürdü | `{complaintId, faultCode}` |
| `NOTIFICATION_SERVICE_UNAVAILABLE` | 502 | Davet ya da okundu isteğinde notification servisine ulaşılamadı (analiz akışında bu kod dönmez, bkz. §6) | `null` |
| `ML_UNAVAILABLE` | 503 | ml-service kapalı ya da model yüklenmedi (gRPC `UNAVAILABLE`) | `null` |
| `ML_TIMEOUT` | 504 | ml-service 2 sn içinde yanıt vermedi (gRPC `DEADLINE_EXCEEDED`) | `null` |
| `COMPLAINT_SERVICE_TIMEOUT` | 504 | SOAP çağrısı zaman aşımına uğradı | `{complaintId}` |

stats, education ve admin modülleri yeni bir kod gerektirirse kodu bu tabloya ve sözleşmeye aynı PR'da ekler. `test:contracts`, sözleşme örneklerinde geçen her kodun bu tabloda aynı HTTP durumuyla bulunduğunu denetler.

## 6. Alt servis hataları ve HTTP karşılıkları

Aşağıdaki tablo gateway'in alt servis hatalarını nasıl çevirdiğini gösterir. Satırlar K2-06, K2-08 ve K2-09'da kodlanır. K2-10'da her satır elle denenir (servis satırları `docker compose stop <servis>` ile) ve sonuç bu tabloya yazılır.

| Durum | Gateway yanıtı | Kayıt |
|---|---|---|
| ml-service kapalı ya da model yüklenmedi (`UNAVAILABLE`) | 503 `ML_UNAVAILABLE` | Hiçbir koleksiyona yazılmaz |
| gRPC 2 sn deadline aşıldı (`DEADLINE_EXCEEDED`) | 504 `ML_TIMEOUT` | Yazılmaz |
| gRPC `INVALID_ARGUMENT` | 400 `VALIDATION_ERROR` | Yazılmaz |
| gRPC `INTERNAL`, diğer kodlar ya da `LABEL_UNSPECIFIED` | 502 `ML_BAD_RESPONSE` | Yazılmaz |
| link-check kapalı ya da 3 sn zaman aşımı | 200; her link `verdict: unknown`, `source: null` | Analiz yazılır |
| notification kapalı, 2 sn zaman aşımı ya da `recipientCount: 0`: analiz akışı | 200; `familyNotified: false` | Analiz yazılır |
| notification kapalı ya da 2 sn zaman aşımı: `POST /family-groups/{id}/invites` | 502 `NOTIFICATION_SERVICE_UNAVAILABLE` | Davet `invites[]` içinden geri alınır |
| notification kapalı ya da 2 sn zaman aşımı: okundu uçları | 502 `NOTIFICATION_SERVICE_UNAVAILABLE` | `readAt` yazılmaz |
| complaint-soap kapalı | 502 `COMPLAINT_SERVICE_UNAVAILABLE` | İhbar `failed`; aynı `clientReferenceNo` ile yeniden denenebilir |
| `ComplaintFault` (`INVALID_REQUEST` \| `COMPLAINT_NOT_FOUND` \| `INTERNAL_ERROR`) | 502 `COMPLAINT_FAULT`, `details.faultCode` | İhbar `failed` |
| SOAP zaman aşımı | 504 `COMPLAINT_SERVICE_TIMEOUT` | İhbar `failed` |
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
- `services.*`: `up`, `down` ya da `null`. `null`, o servisin denetiminin henüz bağlanmadığı anlamına gelir: K2-03 aşamasında yalnız `mongo` dolar, diğerleri sırasıyla K2-06 (`mlService`, grpc.health.v1), K2-04/K2-07 (`linkCheck`) ve K2-10 (`notification`, `complaintSoap`) kartlarında bağlanır.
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
