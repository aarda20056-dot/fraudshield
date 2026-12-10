# Bildirim, family ve notifications sözleşmesi (K3-02)

Sahibi Kişi 3. Kaynak [`decisions.md`](decisions.md) §3, §4, §6 ve §13; enum değerleri [`enums.md`](enums.md). Bu belge üç şeyi sabitler:

1. notification servisinin **dahili** sözleşmesi (gateway → `http://notification:3002`, ana makineye açık değildir),
2. `notifications` kaydı ve 6 şablon,
3. gateway'de Kişi 3'ün yazdığı **family** (6 uç) ve **notifications** (5 uç) gruplarının istek/yanıt ayrıntısı. Bu bölüm `contracts/openapi/gateway.yaml` dosyasına girdidir; çelişkide OpenAPI dosyası geçerlidir.

Belgede kararlarda karşılığı olmayan ekler **(öneri)** diye işaretlidir ve §9'da toplanmıştır; ORT-02 toplantısında onaylanana dek kesin değildir.

## 1. Dahili uç: `POST /internal/notifications`

Gateway bir olay olduğunda çağırır. Alıcıyı çağıran taraf **belirlemez**; servis `userId` ve `eventType` değerinden kendisi bulur (§3).

| | |
|---|---|
| Adres | `http://notification:3002/internal/notifications` |
| Başlıklar | `Content-Type: application/json`, `X-Request-Id: <gateway'in requestId değeri>` |
| Gövde | `{eventType, userId, payload}`; üçü de zorunlu, bilinmeyen alan 400 |
| Başarı | **202** `{notificationIds[], recipientCount}` |
| Hata | **400** `{code: "VALIDATION_ERROR", message, details: {issues: [{path, message}]}, requestId}` |

- `eventType`: `HIGH_RISK_DETECTED` · `FAMILY_INVITE` · `COMPLAINT_STATUS_CHANGED`.
- `userId`: olayın **öznesi** olan kullanıcı (24 karakterlik ObjectId metni), alıcı değil. Anlamı olaya göre değişir (§2).
- `recipientCount` kanal değil **tekil alıcı** sayısıdır. Alıcı yoksa ya da alıcının bütün kanalları kapalıysa `0` ve `notificationIds: []` döner; bu bir hata değildir, yine 202'dir.
- Gateway kuralı: `familyNotified = recipientCount > 0`.
- Yanıt e-posta gönderimini **beklemez**: kayıtlar yazılır, yanıt döner, e-posta arkadan gider. Gateway'in bu çağrı için zaman aşımı 2 sn'dir; servis kapalıysa ya da yanıt gelmezse analiz sürer ve `familyNotified: false` olur.
- Aynı olay ikinci kez gelirse yeni kayıt açılmaz, var olan kayıtların kimlikleri döner (§4, tekrar anahtarı).

Yanıt örneği (bir guardian, iki kanalı da açık):

```json
{ "notificationIds": ["6650a0000000000000000141", "6650a0000000000000000142"], "recipientCount": 1 }
```

Servisin ayrıca `GET /health` ucu vardır: `{ "status": "ok", "service": "notification" }`. Gateway kökteki `/health` çıktısının `services.notification` alanını bununla doldurur.

## 2. Olaylar ve payload alanları

Payload **mesaj metni ve link taşımaz**; yalnızca kimlik ve risk özeti taşır.

### 2.1 HIGH_RISK_DETECTED

Çağıran: gateway analiz akışı (Kişi 2), `riskLevel = high` olduğunda. `userId` = mesajı analiz ettiren (korunan) kullanıcı.

```json
{
  "eventType": "HIGH_RISK_DETECTED",
  "userId": "6650a0000000000000000001",
  "payload": { "messageId": "6650a0000000000000000051", "riskScore": 92, "riskLevel": "high", "label": "fraud" }
}
```

| Alan | Tip | Not |
|---|---|---|
| messageId | ObjectId metni | `messages` kaydı; tekrar anahtarı |
| riskScore | tamsayı 0-100 | |
| riskLevel | `low` · `medium` · `high` | Gateway yalnız `high` için çağırır; servis değeri denetlemez, şablona verir |
| label | `normal` · `advertisement` · `fraud` | |

### 2.2 FAMILY_INVITE

Çağıran: gateway family modülü (Kişi 3), davet `invites[]` içine yazıldıktan sonra. `userId` = daveti gönderen (grubun kurucusu).

```json
{
  "eventType": "FAMILY_INVITE",
  "userId": "6650a0000000000000000001",
  "payload": { "groupId": "6650a0000000000000000021", "email": "mehmet.demo@example.com", "token": "9f2c…64 onaltılık karakter…" }
}
```

| Alan | Tip | Not |
|---|---|---|
| groupId | ObjectId metni | `family_groups` kaydı; şablondaki grup adı buradan okunur |
| email | e-posta | Alıcının adresi |
| token | 64 onaltılık karakter | `crypto.randomBytes(32)`; tekrar anahtarı; e-postadaki bağlantıya girer |

### 2.3 COMPLAINT_STATUS_CHANGED

Çağıran: gateway'deki 60 sn'lik durum eşitleme işi (Kişi 3), `complaints.status` değiştiğinde. `userId` = ihbarın sahibi.

```json
{
  "eventType": "COMPLAINT_STATUS_CHANGED",
  "userId": "6650a0000000000000000001",
  "payload": { "complaintId": "6650a0000000000000000121", "complaintNo": "CMP-2026-7K2Q9XHB", "status": "in_review" }
}
```

| Alan | Tip | Not |
|---|---|---|
| complaintId | ObjectId metni | `complaints` kaydı; `status` ile birlikte tekrar anahtarı |
| complaintNo | `CMP-<yıl>-<8 karakter>` | |
| status | `in_review` · `resolved` · `rejected` | Gateway tarafındaki (küçük harfli) değer |

