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

## 3. Alıcı ve kanal kuralları

| Olay | Alıcı | Alıcı yoksa |
|---|---|---|
| HIGH_RISK_DETECTED | `userId`'nin `protected` üye olduğu `family_groups` belgelerindeki `members[].role = guardian` üyeler (birden çok grupta aynı guardian varsa bir kez sayılır) | `recipientCount: 0` |
| FAMILY_INVITE | `payload.email` | – (her zaman 1) |
| COMPLAINT_STATUS_CHANGED | `userId`'nin kendisi | `recipientCount: 0` (kullanıcı bulunamadı ya da iki kanalı da kapalı) |

**Kanal seçimi** alıcının `users.preferences.notifications {email, inApp}` değerine göredir (`inApp` alanı `in_app` kanalının karşılığıdır):

- Kapalı kanal için kayıt **açılmaz**. Tercih alanı hiç yoksa iki kanal da açık sayılır.
- İki kanalı da kapalı alıcı `recipientCount`'a girmez.
- **İstisna: FAMILY_INVITE.** E-posta tercihe bakılmadan gider (davetlinin hesabı olmayabilir). `in_app` kaydı yalnızca `payload.email` ile kayıtlı bir kullanıcı varsa ve o kullanıcının `inApp` tercihi açıksa açılır.

## 4. `notifications` kaydı

Alıcı × kanal başına bir belge. Koleksiyonu (`readAt` dahil) **yalnızca notification servisi yazar**; `gateway_rw` yalnız okur.

| Alan | Tip | Not |
|---|---|---|
| userId | ObjectId \| null | **Alıcı.** FAMILY_INVITE'ta hesabı olmayan davetli için `null`; adres `payload.email`'dedir |
| eventType | enum | §2 |
| channel | `email` · `in_app` | |
| payload | nesne | İstekteki payload aynen; mesaj metni ve link taşımaz |
| title, body | metin | **(öneri, §9.1)** Şablondan üretilmiş başlık ve metin; bildirim merkezi bunu gösterir |
| dedupeKey | metin | **(öneri, §9.2)** Tekrar anahtarı, benzersiz indeksli |
| status | `queued` · `sent` · `failed` | `email` `queued` başlar; `in_app` doğrudan `sent` yazılır |
| attempts | tamsayı | Yapılan e-posta gönderim denemesi; `in_app` için 0 |
| nextAttemptAt | tarih \| null | Yalnız `queued` kayıtta dolu |
| lastError | metin \| null | Son gönderim hatası (kısa); `failed` kayıtta nedeni gösterir |
| sentAt | tarih \| null | |
| readAt | tarih \| null | Yalnız `in_app` için anlamlı; §5'teki uçlarla yazılır |
| createdAt | tarih | |

**Tekrar anahtarı.** Aynı olay, alıcı ve kanal için ikinci kayıt açılmaz (`updateOne` + `upsert` + `$setOnInsert`):

```
dedupeKey = <eventType>:<olay anahtarı>:<alıcı>:<channel>
olay anahtarı = HIGH_RISK_DETECTED → payload.messageId
                FAMILY_INVITE → payload.token
                COMPLAINT_STATUS_CHANGED → payload.complaintId + ":" + payload.status
alıcı = userId, hesabı olmayan davetlide payload.email
```

**Yeniden deneme** (ayrı kuyruk yok, durum kaydın üstünde):

| Deneme | Sonuç başarısızsa |
|---|---|
| 1. (kayıt yazılır yazılmaz) | `attempts: 1`, `nextAttemptAt` = şimdi + 1 dk, `status` `queued` kalır |
| 2. | `attempts: 2`, `nextAttemptAt` = şimdi + 5 dk |
| 3. | `attempts: 3`, `status: failed`, `nextAttemptAt: null`, `lastError` saklanır |

30 sn'lik zamanlayıcı `status = queued` ve `nextAttemptAt <= şimdi` olan kayıtları yeniden dener (`{nextAttemptAt: 1}` kısmi indeksi). Şablon bulunamazsa kayıt denenmeden `failed` olur ve loglanır.

## 5. Dahili okundu uçları

Gateway `notifications` koleksiyonuna yazamaz; okundu isteğini oturumdaki kullanıcının kimliğiyle bu uçlara iletir.

| Uç | Gövde | Başarı | Hata |
|---|---|---|---|
| `PATCH /internal/notifications/:id/read` | `{userId}` | 200 `{id, readAt}` | 404 `NOT_FOUND`: kayıt yok, başkasına ait ya da `in_app` değil · 400 `VALIDATION_ERROR` |
| `POST /internal/notifications/read-all` | `{userId}` | 200 `{updatedCount}` | 400 `VALIDATION_ERROR` |

- Yalnızca `userId`'ye ait `in_app` kayıtlarında `readAt` yazılır. Zaten okunmuş kayıtta `readAt` **değişmez** ve aynı değer döner (işlem tekrarlanabilir).
- `read-all` yalnızca `readAt: null` kayıtları günceller; `updatedCount` bu turda işaretlenen sayıdır.
- İki uç da `X-Request-Id` başlığını loglar.

## 6. Şablonlar: `notification_templates` (3 olay × 2 kanal = 6 belge)

Belge: `{eventType, channel, subject, body, variables[], updatedAt}`; `{eventType, channel}` benzersizdir. Metinler Handlebars ile, yalnızca çift süslü (`{{ad}}`, HTML kaçışlı) yer tutucuyla doldurulur. Metin mongosh ile değiştirilince kod değişmeden yeni metin gider. Türkçe metinleri Kişi 3 yazar, Kişi 4'ün seed betiği yükler (K3-06).

`subject` e-postada konu satırı, `in_app` kanalında bildirim başlığıdır.

| # | eventType | channel | subject | variables |
|---|---|---|---|---|
| 1 | HIGH_RISK_DETECTED | email | Yakınınıza şüpheli bir mesaj geldi | recipientName, protectedName, riskScore, appUrl |
| 2 | HIGH_RISK_DETECTED | in_app | {{protectedName}} şüpheli bir mesaj aldı | protectedName, riskScore |
| 3 | FAMILY_INVITE | email | {{inviterName}} sizi aile grubuna davet etti | inviterName, groupName, inviteUrl, expiresAt |
| 4 | FAMILY_INVITE | in_app | {{inviterName}} sizi aile grubuna davet etti | inviterName, groupName, inviteUrl |
| 5 | COMPLAINT_STATUS_CHANGED | email | İhbarınızın durumu değişti: {{complaintNo}} | recipientName, complaintNo, statusText, appUrl |
| 6 | COMPLAINT_STATUS_CHANGED | in_app | İhbarınızın durumu değişti | complaintNo, statusText |

Değişkenlerin kaynağı:

| Değişken | Kaynak |
|---|---|
| recipientName, protectedName, inviterName | `users.fullName` (alıcı, olayın `userId`'si) |
| groupName | `family_groups.name` (`payload.groupId`) |
| riskScore, complaintNo | payload |
| statusText | `payload.status` değerinin Türkçesi: `in_review` → incelemeye alındı, `resolved` → sonuçlandı, `rejected` → reddedildi |
| inviteUrl | `<FRONTEND_BASE_URL>/family/invites/<token>` |
| expiresAt | `family_groups.invites[].expiresAt`, gün.ay.yıl biçiminde |
| appUrl | `FRONTEND_BASE_URL` |

Kurallar:

- 4 numaralı şablon yalnızca davetlinin hesabı varsa kullanılır.
- Metinler yaşlı bir aile bireyinin anlayacağı dilde ve **tek net tavsiyeyle** yazılır ("Bağlantılara tıklamayın, kendisini arayın").
- Şüpheli mesajın metni ve içindeki link hiçbir şablona **girmez**; uyarının kendisi zarar vermemelidir.

