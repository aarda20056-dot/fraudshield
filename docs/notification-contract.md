# Bildirim, family ve notifications sözleşmesi (K3-02)

Sahibi Kişi 3. Kaynak [`decisions.md`](decisions.md) §3, §4, §6 ve §13; enum değerleri [`enums.md`](enums.md). Bu belge üç şeyi sabitler:

1. notification servisinin **dahili** sözleşmesi (gateway → `http://notification:3002`, ana makineye açık değildir),
2. `notifications` kaydı ve 6 şablon,
3. gateway'de Kişi 3'ün yazdığı **family** (6 uç) ve **notifications** (5 uç) gruplarının istek/yanıt ayrıntısı. Bu bölüm `contracts/openapi/gateway.yaml` dosyasına girdidir; çelişkide OpenAPI dosyası geçerlidir.

Bu belgeyi yazarken kararlarda karşılığı olmayan noktalar çıktı; bunlar §9'da toplandı ve aynı PR'da `decisions.md` §13.7'ye işlendi. PR'ı etkilenen kişiler (Kişi 2, Kişi 4, Kişi 5) onaylayınca kesinleşir.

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
| title, body | metin | Şablondan üretilmiş başlık ve metin; bildirim merkezi bunu gösterir. Şüpheli mesajın metnini ve linkini taşımaz (§9.1) |
| dedupeKey | metin | Tekrar anahtarı, benzersiz indeksli (§9.2) |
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

Belge: `{eventType, channel, subject, body, variables[], updatedAt}`; `{eventType, channel}` benzersizdir. Metin mongosh ile değiştirilince kod değişmeden yeni metin gider.

- **Yer tutucu:** yalnızca `{{ad}}` (ad harfle başlar, harf ve rakamdır; süslülerin içinde boşluk olabilir). Şablon motoru yoktur: servis yer tutucuyu aşağıdaki tablodaki değişkenle tek geçişte değiştirir. `{{{…}}}`, `{{#if}}`, `{{> …}}`, `{{! …}}`, `{{a.b}}` gibi başka her süslü yapı şablonu geçersiz yapar; o kanalın kaydı `failed` yazılır. Tabloda olmayan ad boş metin olur. Değerin içindeki `{{x}}` yeniden işlenmez, metin olarak kalır.
- **Kaçış:** doldurma HTML kaçışı yapmaz; `title` ve `body` düz metin olarak üretilir ve kayda böyle yazılır. E-postanın HTML gövdesi bu düz metinden üretilirken bütün metin (değerler dahil) **bir kez** HTML kaçışından geçer; düz metin e-posta gövdesi kaçışsızdır. `in_app` kaydını ön yüz düz metin olarak basar (`v-html` kullanılmaz). Böylece bir değer (ör. `Ayşe & Ali <b>`) hiçbir kanalda HTML olarak yorumlanmaz ve iki kez kaçışlanmaz (`&amp;amp;` olmaz). Türkçe metinleri Kişi 3 yazar, Kişi 4'ün seed betiği yükler (K3-06).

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

## 7. Gateway uçları (taban `/api/v1`, hepsi JWT ister)

Ortak kurallar Kişi 2'nin sözleşmesindekiyle aynıdır: hata gövdesi `{code, message, details, requestId}`, sayfalı liste zarfı `{items, page, limit, total}`, kimlikler 24 karakterlik ObjectId metni, zamanlar ISO 8601 UTC, bilinmeyen gövde alanı 400.

`guardian` ve `protected` uygulama rolü değildir; JWT'deki `role` (`user` | `admin`) ile karıştırılmaz. Yetki `family_groups.members[].role` ve `ownerId` üzerinden denetlenir.

### 7.1 family (6 uç)

**Ortak nesne: `FamilyGroup`**

```json
{
  "id": "6650a0000000000000000021",
  "name": "Demir Ailesi",
  "ownerId": "6650a0000000000000000001",
  "myRole": "protected",
  "members": [
    { "userId": "6650a0000000000000000001", "fullName": "Ayşe Demir", "role": "protected", "joinedAt": "2026-12-01T18:00:00Z" },
    { "userId": "6650a0000000000000000002", "fullName": "Mehmet Demir", "role": "guardian", "joinedAt": "2026-12-01T18:20:00Z" }
  ],
  "pendingInvites": [
    { "email": "zeynep.demo@example.com", "role": "guardian", "expiresAt": "2026-12-12T09:00:00Z" }
  ],
  "createdAt": "2026-12-01T18:00:00Z"
}
```

- `myRole`: istek sahibinin bu gruptaki üyelik rolü; ekran hangi bölümü açacağını buradan okur.
- `pendingInvites`: `acceptedAt` boş ve `expiresAt` geçmemiş davetler. **Yalnızca kurucuya** dolu döner, diğer üyelere boş dizi. `token` hiçbir yanıtta yer almaz.

| # | Uç | İstek | Başarı | Hatalar |
|---|---|---|---|---|
| 1 | `POST /family-groups` | `{name}` (1-80 karakter) | 201 `FamilyGroup` | 400 · 401 · 409 `FAMILY_GROUP_ALREADY_EXISTS` |
| 2 | `GET /family-groups/mine` | – | 200 `{items: FamilyGroup[]}` (sayfalı değil; kullanıcı birkaç gruptadır) | 401 |
| 3 | `POST /family-groups/:id/invites` | `{email}` | 201 `{email, role, expiresAt}` | 400 · 401 · 403 (üye ama kurucu değil) · 404 (grup yok ya da üyesi değil) · 409 `FAMILY_INVITE_ALREADY_PENDING`, `FAMILY_MEMBER_ALREADY_EXISTS` · 502 `NOTIFICATION_SERVICE_UNAVAILABLE` |
| 4 | `POST /family-invites/:token/accept` | gövde yok | 200 `{groupId, groupName, role, joinedAt}` | 401 · 403 `FAMILY_INVITE_EMAIL_MISMATCH` · 404 · 409 `FAMILY_INVITE_ALREADY_ACCEPTED`, `FAMILY_MEMBER_ALREADY_EXISTS` |
| 5 | `DELETE /family-groups/:id/members/:userId` | – | 204 | 401 · 403 · 404 · 409 `FAMILY_OWNER_CANNOT_LEAVE` |
| 6 | `GET /family-alerts` | `page`, `limit` | 200 `{items: FamilyAlert[], page, limit, total}` | 400 · 401 |

Bütün uçlar ayrıca rolün izni yoksa 403 `FORBIDDEN` döner (izin adları Kişi 2'nin izin tablosunda: `family:*`, `notifications:*`).

**1. Grup kurma.** Kurucu `members[]` içine `role: protected` ve `joinedAt` ile eklenir. Kullanıcının kurduğu grup zaten varsa 409 (`details: {groupId}`).

**3. Davet.** Yalnızca kurucu çağırabilir. Grubun üyesi olup kurucusu olmayan 403 `FORBIDDEN`; grup yoksa ya da istek sahibi grubun üyesi değilse 404 `NOT_FOUND` alır (grubun varlığı üye olmayana sızdırılmaz). `invites[]` içine `{email, token, role: guardian, expiresAt: +7 gün, acceptedAt: null}` yazılır, ardından `FAMILY_INVITE` olayı tetiklenir. Bildirim servisi yanıt vermezse davet `$pull` ile geri alınır ve 502 döner; yarım davet kalmaz. Aynı e-postaya açık davet varsa ya da o e-posta zaten üyeyse 409.

```json
{ "email": "mehmet.demo@example.com", "role": "guardian", "expiresAt": "2026-12-08T18:00:00Z" }
```

**4. Kabul.** Bulunamayan ya da süresi geçmiş token 404 `NOT_FOUND`; `acceptedAt`'i dolu token 409; davet e-postası oturumdaki kullanıcının e-postası değilse 403. Kabul tek atomik `updateOne` ile yapılır, aynı token iki kez kabul edilse de tek üye oluşur.

```json
{ "groupId": "6650a0000000000000000021", "groupName": "Demir Ailesi", "role": "guardian", "joinedAt": "2026-12-01T18:20:00Z" }
```

**5. Üye çıkarma.** Kurucu herkesi, guardian yalnızca kendini çıkarır. Kurucu kendini çıkaramaz (409). Başkasını çıkarmaya çalışan guardian 403 `FORBIDDEN`; grup yoksa, istek sahibi grubun üyesi değilse ya da çıkarılacak kişi üye değilse 404 `NOT_FOUND`.

**6. Aile uyarıları.** İstek sahibinin `guardian` olduğu gruplardaki `protected` üyelerin yüksek riskli mesajları, yeniden eskiye. Guardian olmayan kullanıcı boş liste alır (hata değil).

Kaynak `notifications` değil **`messages`** koleksiyonudur (`analysis.riskLevel = high`, §9.3): guardian bildirim kanallarını kapatmış olsa da uyarı ekranı dolu kalır; tercihler yalnızca bildirimi etkiler. Guardian yalnızca gruba katıldıktan (`members[].joinedAt`) sonraki mesajları görür.

```json
{
  "items": [
    {
      "messageId": "6650a0000000000000000051",
      "protectedUser": { "userId": "6650a0000000000000000001", "fullName": "Ayşe Demir" },
      "riskScore": 92,
      "riskLevel": "high",
      "label": "fraud",
      "messageText": null,
      "createdAt": "2026-12-09T09:15:01Z"
    }
  ],
  "page": 1, "limit": 20, "total": 1
}
```

Öğenin kimliği `messageId`'dir. `messageText` her zaman yanıtta bulunur: korunan kişinin `users.preferences.shareMessageText` değeri `true` ise `messages.text`, değilse `null`. Metin başka hiçbir uçta, bildirim kaydında ya da e-postada guardian'a verilmez.

### 7.2 notifications (5 uç)

| # | Uç | İstek | Başarı | Hatalar |
|---|---|---|---|---|
| 7 | `GET /notifications` | `page`, `limit` | 200 `{items: Notification[], page, limit, total}` | 400 · 401 |
| 8 | `PATCH /notifications/:id/read` | gövde yok | 200 `{id, readAt}` | 401 · 404 · 502 `NOTIFICATION_SERVICE_UNAVAILABLE` |
| 9 | `POST /notifications/read-all` | gövde yok | 200 `{updatedCount}` | 401 · 502 `NOTIFICATION_SERVICE_UNAVAILABLE` |
| 10 | `GET /users/me/notification-preferences` | – | 200 `{email, inApp, shareMessageText}` | 401 |
| 11 | `PUT /users/me/notification-preferences` | `{email, inApp, shareMessageText}` | 200 `{email, inApp, shareMessageText}` | 400 · 401 |

**7. Liste.** Oturumdaki kullanıcının `in_app` kayıtları, yeniden eskiye (`{userId: 1, createdAt: -1}` indeksi). Ön yüz okunmamışları `readAt === null` olanlardan sayar.

```json
{
  "items": [
    {
      "id": "6650a0000000000000000141",
      "eventType": "HIGH_RISK_DETECTED",
      "title": "Ayşe Demir şüpheli bir mesaj aldı",
      "body": "Risk puanı 92/100. Kendisini arayın; mesajdaki bağlantılara tıklamamasını söyleyin.",
      "payload": { "messageId": "6650a0000000000000000051", "riskScore": 92, "riskLevel": "high", "label": "fraud" },
      "readAt": null,
      "createdAt": "2026-12-09T09:15:01Z"
    }
  ],
  "page": 1, "limit": 20, "total": 1
}
```

**8-9. Okundu.** Gateway isteği oturumdaki `userId` ve `X-Request-Id` ile §5'teki dahili uçlara iletir; `readAt`'i servis yazar. Başkasının kaydı 404. Bildirim servisine ulaşılamazsa 502.

**10-11. Tercihler.** Üç alan da zorunlu ve boolean; bilinmeyen alan 400. Eşleme: `email` → `users.preferences.notifications.email`, `inApp` → `users.preferences.notifications.inApp`, `shareMessageText` → `users.preferences.shareMessageText`. `users.preferences` alanının tek yazım yoludur. Kapatılan kanal **sonraki** olaydan itibaren etkilidir; `queued` bekleyen kayıtlar etkilenmez.

### 7.3 Yeni hata kodları (Kişi 2'nin hata tablosuna eklenir)

| Kod | HTTP | Ne zaman | `details` |
|---|---|---|---|
| `FAMILY_GROUP_ALREADY_EXISTS` | 409 | `POST /family-groups`: kullanıcının kurduğu grup var | `{groupId}` |
| `FAMILY_INVITE_ALREADY_PENDING` | 409 | Aynı e-postaya süresi geçmemiş açık davet var | `{email, expiresAt}` |
| `FAMILY_MEMBER_ALREADY_EXISTS` | 409 | Davet edilen ya da kabul eden kişi zaten üye | `null` |
| `FAMILY_INVITE_ALREADY_ACCEPTED` | 409 | Token daha önce kullanılmış | `null` |
| `FAMILY_INVITE_EMAIL_MISMATCH` | 403 | Davet başka bir e-postaya gönderilmiş | `null` |
| `FAMILY_OWNER_CANNOT_LEAVE` | 409 | Kurucu kendini gruptan çıkarmaya çalıştı | `null` |
| `NOTIFICATION_SERVICE_UNAVAILABLE` | 502 | Davet ya da okundu isteğinde bildirim servisine ulaşılamadı | `null` |

## 8. Diğer kişilere girdi

### 8.1 Kişi 4: gömülü alanlar ve indeksler

| Yapı | Alanlar |
|---|---|
| `family_groups.members[]` | `{userId, role: protected \| guardian, joinedAt}` |
| `family_groups.invites[]` | `{email, token, role, expiresAt, acceptedAt}`; `acceptedAt` kabul edilene dek `null` |
| `users.preferences` | `{notifications{email, inApp}, shareMessageText}`; yeni kullanıcıda `{notifications: {email: true, inApp: true}, shareMessageText: false}` |

İndeksler `mongo-design.md` §6'dakilerle aynıdır: `family_groups {'members.userId': 1}`, `{'invites.token': 1}`; `notifications {userId: 1, createdAt: -1}`, `{nextAttemptAt: 1}` (kısmi, `status = queued`). Buna iki ek gelir:

- `notifications`: yeni alanlar `title`, `body`, `dedupeKey`; `{dedupeKey: 1}` **benzersiz** indeksi (§9.1, §9.2).
- `GET /family-alerts` sorgusu `messages` üzerinde `{userId: {$in: [...]}, 'analysis.riskLevel': 'high'}` süzgeci ve `createdAt: -1` sıralamasıyla çalışır. Var olan bileşik indeks `analysis.label` ile başladığı için bu sorguyu karşılamayabilir; K3-09'da `explain` çıktısına bakılır, gerekirse `{userId: 1, 'analysis.riskLevel': 1, createdAt: -1}` indeksi eklenir.
- `gateway_rw` bu uç için yalnızca zaten okuyabildiği `messages`, `family_groups` ve `users` koleksiyonlarını kullanır; yeni yetki gerekmez.

`notification_rw` yetkileri yeterlidir: `notifications` okuma-yazma; `notification_templates`, `family_groups`, `users` yalnız find.

### 8.2 Kişi 2: 6 katman tablosundaki Kişi 3 satırları

`soa-layers.md` §1'deki satırlar hocanın katman adlarıyla denetlendi; düzeltme gerekmiyor:

| Bileşen | Katman |
|---|---|
| ComplaintService (SOAP), family REST hizmeti | 3. İş hizmeti |
| notification gönderimi (`POST /internal/notifications`) | 4. Altyapı hizmetleri |
| İhbar ve aile uyarısı süreçleri (gateway) | 2. İş prosesi |
| Mailpit, kurum sistemi (`institution_complaints`, simülasyon) | 6. Operasyonel bileşenler |

"SOAP servisini kendimizin simüle etmesi kabul mü" sorusu [`instructor-answers.md`](instructor-answers.md) açık sorular listesinde duruyor (ORT-03).

### 8.3 Kişi 5: ön yüz

- Bildirim zili `GET /notifications` ucunu **30 sn'de bir** yoklar; okunmamış sayısı `readAt === null` olan öğelerden çıkar.
- Davet bağlantısının biçimi: `<ön yüz adresi>/family/invites/<token>`; token 64 onaltılık karakterdir. Giriş yapmamış davetli `/login?redirect=/family/invites/<token>` adresine yönlenir, girişten sonra `POST /family-invites/:token/accept` çağrılır.
- Bildirim öğesi `title` ve `body` alanlarını hazır Türkçe metin olarak taşır; ön yüz `eventType`'a göre yalnızca ikon ve hedef rotayı seçer (HIGH_RISK_DETECTED → `/family`, FAMILY_INVITE → `/family/invites/<payload.token>`, COMPLAINT_STATUS_CHANGED → `/complaints/<payload.complaintId>`).
- MSW sahteleri §7'deki alan adlarını kullanır.

### 8.4 Yeni ortam değişkenleri (K3-03'te `.env.example` ve compose'a eklenir)

| Değişken | Servis | Varsayılan |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT` | notification | `mailpit`, `1025` |
| `MAIL_FROM` | notification | `Dolandırıcılık Kalkanı <no-reply@fraudshield.local>` |
| `FRONTEND_BASE_URL` | notification | `http://localhost:5173` |
| `NOTIFICATION_URL` | gateway | `http://notification:3002` |

## 9. Kararlara işlenen ekler (`decisions.md` §13.7)

Bu belge ve WSDL yazılırken kararlarda karşılığı olmayan ya da birbiriyle çelişen noktalar çıktı. Her biri için seçilen çözüm aşağıdadır ve aynı PR'da `decisions.md` §13.7'ye işlenmiştir.

1. **`notifications.title` ve `notifications.body`.** Kararlarda 3 `in_app` şablonu vardı, ama kayıt üretilmiş metni taşımıyordu ve `gateway_rw` `notification_templates` koleksiyonunu okuyamıyordu; `in_app` şablonlarının okuyanı yoktu. Çözüm: servis şablonu doldurup sonucu kayda `title` ve `body` olarak yazar, gateway `GET /notifications` yanıtında aynen döner. Metin şüpheli mesajın içeriğini taşımadığı için "kayıt mesaj metni taşımaz" kuralı bozulmaz.
2. **`notifications.dedupeKey`.** "Aynı olay, alıcı ve kanal için kayıt zaten varsa yenisini yazma" kuralı, eşzamanlı isteklerde de tutması için benzersiz indeksli tek bir alan ister. Çözüm: §4'teki `dedupeKey` alanı ve `{dedupeKey: 1}` benzersiz indeksi.
3. **`GET /family-alerts` kaynağı.** Liste `notifications` kayıtlarından okunsaydı, iki kanalı da kapatmış bir guardian hiç kayıt oluşmadığı için ekranda uyarı göremezdi. Çözüm: liste guardian'ın korunan üyelerinin `messages` kayıtlarından (`analysis.riskLevel = high`) okunur; `notifications` koleksiyonunu yalnızca bildirim merkezi okur.
4. **403 ve 404 ayrımı.** Kişi 2'nin kuralı "istek sahibine ait olmayan kayıt 404 döner, varlığı sızdırılmaz" diyordu; K3-07 kartı grup üyesi olmayana 403 diyordu. Çözüm: grubun üyesi olmayan istek sahibi **404**, üye olup yetkisi yetmeyen (kurucu değil, başkasını çıkaramaz) **403** alır.
5. **`COMPLAINT_STATUS_CHANGED.status` değerleri.** Payload gateway tarafındaki küçük harfli değeri taşır (`in_review` · `resolved` · `rejected`); kurum tarafındaki büyük harfli değer bildirim servisine ulaşmaz.
6. **SOAP Fault'un HTTP durumu ve öğe adları.** `ComplaintFault` taşıyan yanıt HTTP 500 ile döner (SOAP 1.1). Sarmalayıcı öğe adları operasyon adlarıyla aynıdır (`CreateComplaint`, `GetComplaintStatus`); `CreateComplaintRequest` adlı öğe yoktur.
