# NoSQL raporu için Kişi 3 girdisi (K3-12)

Kart: K3-12 (#36). Yazan Kişi 3; NoSQL raporunu Kişi 4 derler (K4-12, `docs/nosql/report.md`). Dosya bu klasörde, çünkü NoSQL raporunun öteki girdileri (`data-model.md`, `aggregation.md`, `udf.md`) de buradadır.

İçerik: Kişi 3'ün yazdığı kodda gömülü dizilere yapılan gerçek güncellemeler ve okuma sorguları. Her sorgu koddan **birebir** alıntıdır, başlığında `dosya:satır` yazılıdır. Satır numaraları bu PR'ın tabanındaki `main` dalına (`f83869b`) göredir.

Her örneğin altında bir önce/sonra belgesi vardır. Belgenin kaynağı yazılıdır:

- **[kanıt]**: `docs/evidence/mongo/` altındaki gerçek çıktı.
- **[taslak]**: `docs/nosql/samples/collections/` altındaki Kişi 4'ün şemaya uygun örnek belgesi.
- **[örnek]**: Bu belge için şemaya uygun yazılmış kısa belge. Gerçek bir koşudan alınmadı.

Belgelerde yalnız ilgili alanlar gösterilir; `...` kısaltma demektir. ObjectId ve tarihler Extended JSON biçimindedir.

## 1. `family_groups.members[]` ve `invites[]`

Kod: `gateway/src/data/mongoStore.js`, `familyGroups` nesnesi (K3-07, #118). Her değişiklik tek belge üzerinde tek güncellemedir. Bu yüzden transaction kullanılmaz (dosyadaki açıklama; [`data-model.md`](data-model.md) §2.3).

Ortak yardımcı, `gateway/src/data/mongoStore.js:56`:

```js
const openInvite = (email, now) => ({ email, acceptedAt: null, expiresAt: { $gt: now } });
```

### 1.1 Davet ekleme: koşullu `$push` (`invites[]`)

`gateway/src/data/mongoStore.js:246-253` (`addInvite`):

```js
async addInvite(groupId, invite, now) {
  const { matchedCount } = await familyGroups.updateOne(
    { _id: oid(groupId), invites: { $not: { $elemMatch: openInvite(invite.email, now) } } },
    { $push: { invites: { ...invite, acceptedAt: null } }, $set: { updatedAt: now } },
    { maxTimeMS: MAX_TIME_MS },
  );
  return matchedCount === 1;
},
```

- Süzgeç, aynı e-postaya açık (kabul edilmemiş, süresi dolmamış) bir davet **yoksa** eşleşir. Varsa `matchedCount` 0 olur ve gateway 409 `FAMILY_INVITE_ALREADY_PENDING` döner (`gateway/src/modules/family/handlers.js:138-142`).
- Denetim ve ekleme tek işlemdir. Aynı adrese eşzamanlı iki davetten yalnızca biri yazılır.
- `$not` + `$elemMatch`: dizideki **aynı öğenin** üç koşulu birden sağlamaması aranır. Koşullar ayrı ayrı yazılsaydı farklı öğeler birlikte eşleşebilirdi.

**[örnek]** Önce:

```json
{ "_id": { "$oid": "6650a0000000000000000021" }, "name": "Demir Ailesi",
  "members": [ { "userId": { "$oid": "6650a0000000000000000001" }, "role": "protected", "joinedAt": { "$date": "2026-12-15T10:00:00Z" } } ],
  "invites": [],
  "updatedAt": { "$date": "2026-12-15T10:00:00Z" } }
```

Sonra (`now` = 10:01):

```json
{ "_id": { "$oid": "6650a0000000000000000021" }, "name": "Demir Ailesi",
  "members": [ { "userId": { "$oid": "6650a0000000000000000001" }, "role": "protected", "joinedAt": { "$date": "2026-12-15T10:00:00Z" } } ],
  "invites": [ { "email": "demo.yakin@example.com", "token": "<64 onaltılık karakter>", "role": "guardian",
                 "expiresAt": { "$date": "2026-12-22T10:01:00Z" }, "acceptedAt": null } ],
  "updatedAt": { "$date": "2026-12-15T10:01:00Z" } }
```

`expiresAt` = `now` + 7 gün (`INVITE_TTL_MS`, `handlers.js:25`). Token `crypto.randomBytes(32)` ile üretilir (`handlers.js:132`).

### 1.2 Davet geri alma: `$pull` (`invites[]`)

`gateway/src/data/mongoStore.js:254-260` (`removeInvite`):

```js
async removeInvite(groupId, token, now) {
  await familyGroups.updateOne(
    { _id: oid(groupId) },
    { $pull: { invites: { token } }, $set: { updatedAt: now } },
    { maxTimeMS: MAX_TIME_MS },
  );
},
```

Bildirim servisi `FAMILY_INVITE` olayını kabul etmezse davet bu güncellemeyle silinir ve istek 502 ile biter. Yarım davet kalmaz (`handlers.js:144-153`).

**[örnek]** Önce: §1.1'deki "sonra" belgesi. Sonra: `invites` yeniden `[]`, `updatedAt` güncellendi; `members[]` değişmedi.

### 1.3 Davet kabulü: tek atomik güncelleme (`acceptedAt` + `members[]` `$push`)

`gateway/src/data/mongoStore.js:264-277` (`acceptInvite`):

```js
async acceptInvite({ token, userId, now }) {
  const doc = await familyGroups.findOneAndUpdate(
    {
      invites: { $elemMatch: { token, acceptedAt: null, expiresAt: { $gt: now } } },
      'members.userId': { $ne: oid(userId) },
    },
    {
      $push: { members: { userId: oid(userId), role: 'guardian', joinedAt: now } },
      $set: { 'invites.$[invite].acceptedAt': now, updatedAt: now },
    },
    { arrayFilters: [{ 'invite.token': token }], returnDocument: 'after', maxTimeMS: MAX_TIME_MS },
  );
  return toFamilyGroup(doc);
},
```

- Süzgeç iki şart ister: token'lı davet açık olmalı (`$elemMatch` ile aynı öğede `acceptedAt: null` ve süresi dolmamış), kullanıcı henüz üye olmamalı.
- Güncelleme iki diziyi aynı işlemde değiştirir: `arrayFilters` ile yalnız o davetin `acceptedAt` alanı yazılır, `$push` ile kullanıcı `guardian` olarak eklenir.
- Aynı token iki kez gönderilse de ikinci istek süzgeçle eşleşmez (`acceptedAt` artık dolu). Tek üye eklenir. Eşleşme olmazsa gateway nedeni belgeden yeniden okur ve 404, 403 ya da 409 döner (`handlers.js:159-193`).
- Token ile arama `{'invites.token': 1}` multikey indeksini kullanır (§5).

**[kanıt]** `docs/evidence/mongo/05-crud/03-crud.txt:115-119` (örnek 25). Bu çıktı Kişi 4'ün `db/evidence/crud.mongosh.js:252-260` betiğindendir. Güncelleme işleçleri gateway'dekiyle aynıdır (`$set 'invites.$[i].acceptedAt'` + `$push members`). Süzgeç daha kısadır: süre ve üyelik şartı yoktur.

Önce:

```json
{ "members": [ { "userId": { "$oid": "6b1dd2d437330438d5aa1caa" }, "role": "protected", "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } } ],
  "invites": [ { "email": "crud.ali@example.com", "token": "cccc…(64 karakter)", "role": "guardian",
                 "expiresAt": { "$date": "2026-12-19T23:03:48.212Z" }, "acceptedAt": null } ] }
```

Sonra:

```json
{ "members": [ { "userId": { "$oid": "6b1dd2d437330438d5aa1caa" }, "role": "protected", "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } },
               { "userId": { "$oid": "6b1dd2d437330438d5aa1cab" }, "role": "guardian",  "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } } ],
  "invites": [ { "email": "crud.ali@example.com", "token": "cccc…(64 karakter)", "role": "guardian",
                 "expiresAt": { "$date": "2026-12-19T23:03:48.212Z" }, "acceptedAt": { "$date": "2026-12-12T23:03:48.212Z" } } ] }
```

Aynı sonucun Mongoose ile yazılmış hali: `docs/evidence/mongo/04-db-models/findOne-family_groups.json`.

### 1.4 Üye çıkarma: `$pull` (`members[]`)

`gateway/src/data/mongoStore.js:280-287` (`removeMember`):

```js
async removeMember(groupId, userId, now) {
  const { modifiedCount } = await familyGroups.updateOne(
    { _id: oid(groupId), ownerId: { $ne: oid(userId) }, 'members.userId': oid(userId) },
    { $pull: { members: { userId: oid(userId) } }, $set: { updatedAt: now } },
    { maxTimeMS: MAX_TIME_MS },
  );
  return modifiedCount === 1;
},
```

Süzgeçteki `ownerId: {$ne: …}` grubu kuranın hiçbir yoldan çıkarılamamasını veritabanı düzeyinde de sağlar.

**[kanıt]** `docs/evidence/mongo/05-crud/03-crud.txt:157-161` (örnek 32; betik `db/evidence/crud.mongosh.js:320-322`, `$pull` koşulunda ayrıca `role: 'guardian'` vardır).

Önce:

```json
{ "members": [ { "userId": { "$oid": "6b1dd2d437330438d5aa1caa" }, "role": "protected", "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } },
               { "userId": { "$oid": "6b1dd2d437330438d5aa1cab" }, "role": "guardian",  "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } } ] }
```

Sonra:

```json
{ "members": [ { "userId": { "$oid": "6b1dd2d437330438d5aa1caa" }, "role": "protected", "joinedAt": { "$date": "2026-12-12T23:03:48.212Z" } } ] }
```

### 1.5 Grup kurma: `upsert` + `$setOnInsert`

`gateway/src/data/mongoStore.js:206-230` (`createForOwner`, kısaltılmış):

```js
result = await familyGroups.findOneAndUpdate(
  { ownerId: oid(ownerId) },
  {
    $setOnInsert: {
      ...(id && { _id: oid(id) }),
      name,
      members: [{ userId: oid(ownerId), role: 'protected', joinedAt }],
      invites: [],
      createdAt: joinedAt,
      updatedAt: joinedAt,
    },
  },
  { upsert: true, returnDocument: 'after', includeResultMetadata: true, maxTimeMS: MAX_TIME_MS },
);
```

Kurucunun grubu varsa belge değişmez ve gateway 409 döner (`lastErrorObject.updatedExisting`). Eşzamanlı iki ilk istekte `{ownerId: 1}` benzersiz indeksi ikinci grubu engeller; yinelenen anahtar hatası gelirse var olan grup okunur (`mongoStore.js:223-228`).

### 1.6 Okuma sorguları (dizi içinde arama)

| Sorgu | Yer | Kullanan uç | İndeks |
|---|---|---|---|
| `find({'members.userId': oid(userId)}).sort({createdAt: 1, _id: 1})` | `mongoStore.js:234-240` | `GET /family-groups/mine` | `{'members.userId': 1}` |
| `findOne({'invites.token': token})` | `mongoStore.js:241-243` | `POST /family-invites/:token/accept` (ret nedeni) | `{'invites.token': 1}` |
| `find({members: {$elemMatch: {userId: subject, role: 'protected'}}}, {projection: {members: 1}})` | `services/notification/src/repository.js:56-58` | `HIGH_RISK_DETECTED` alıcısı: korunan kişinin guardian'ları | `{'members.userId': 1}` |
| `findOne({_id}, {projection: {name: 1, invites: {$elemMatch: {token: {$eq: token}}}}})` | `services/notification/src/repository.js:74-77` | Davet e-postası şablonu: grup adı ve davetin bitiş tarihi | `_id` |

Son satır `$elemMatch` **izdüşümü** örneğidir: belgeden yalnız eşleşen tek davet döner, öteki davetlerin token'ları servise taşınmaz.

## 2. `complaints.statusHistory[]`

### 2.1 Durum eşitleme işinin yazması: `$set` + `$push`

`gateway/src/data/mongoStore.js:365-372` (`applyStatusChange`), çağıran `gateway/src/jobs/complaintStatusSync.js:104-110`:

```js
async applyStatusChange({ id, from, to, at, note }) {
  const { modifiedCount } = await complaints.updateOne(
    { _id: oid(id), status: from },
    { $set: { status: to, updatedAt: at }, $push: { statusHistory: { status: to, at, note: note ?? null } } },
    { maxTimeMS: MAX_TIME_MS },
  );
  return modifiedCount === 1;
},
```

- Süzgeçteki `status: from` iyimser eşzamanlılık denetimidir: kayıt bu arada başka bir yerden (complaints modülü ya da başka bir tur) değiştiyse güncelleme hiçbir şey yazmaz, sonraki tur yeni durumu görür.
- Durum alanı ve geçmiş satırı aynı belgede tek işlemle değişir. Geçmiş ile güncel durum birbirinden ayrılamaz.
- `at` gateway'in saati değil kurumun `updatedAt` değeridir; `note` `GetComplaintStatus: <KURUM_DURUMU>` biçimindedir (`complaintStatusSync.js:108-109`; [`docs/soap-examples.md`](../soap-examples.md) §6).

**[taslak]** Sonra: `docs/nosql/samples/collections/complaints.json` (3. satır tam bu işin yazdığı biçimdedir). Önce: aynı belgeden son satır çıkarılarak yazıldı.

Önce:

```json
{ "complaintNo": "CMP-2026-7K2Q9XHB", "status": "received",
  "statusHistory": [
    { "status": "pending",  "at": { "$date": "2026-12-09T09:20:00Z" }, "note": null },
    { "status": "received", "at": { "$date": "2026-12-09T09:20:01Z" }, "note": "CreateComplaint OK" } ],
  "updatedAt": { "$date": "2026-12-09T09:20:01Z" } }
```

Sonra:

```json
{ "complaintNo": "CMP-2026-7K2Q9XHB", "status": "in_review",
  "statusHistory": [
    { "status": "pending",   "at": { "$date": "2026-12-09T09:20:00Z" }, "note": null },
    { "status": "received",  "at": { "$date": "2026-12-09T09:20:01Z" }, "note": "CreateComplaint OK" },
    { "status": "in_review", "at": { "$date": "2026-12-09T09:21:00Z" }, "note": "GetComplaintStatus: IN_REVIEW" } ],
  "updatedAt": { "$date": "2026-12-09T09:21:00Z" } }
```

İlk iki satırı (`pending`, `received`) Kişi 2'nin complaints modülü yazar; kod: `gateway/src/data/mongoStore.js:320-343` (`reserve`, `finishSubmission`). Aynı `$set` + `$push` kalıbının `received` geçişi için kanıtı: `docs/evidence/mongo/05-crud/03-crud.txt:121-125` (örnek 26).

### 2.2 Eşitleme turunun okuması

`gateway/src/data/mongoStore.js:347-361` (`listOpenForSync`):

```js
const docs = await complaints
  .find(
    { status: { $in: ['received', 'in_review'] }, complaintNo: { $type: 'string' } },
    { projection: { userId: 1, complaintNo: 1, status: 1 }, maxTimeMS: MAX_TIME_MS },
  )
  .sort({ lastSyncedAt: 1, _id: 1 })
  .limit(limit)
  .toArray();
```

`mongoStore.js:374-376` (`markSynced`) sorulan her ihbara `{$set: {lastSyncedAt: at}}` yazar. `lastSyncedAt` alanı olmayan (hiç sorulmamış) kayıtlar artan sıralamada önce gelir. Böylece açık ihbar sayısı bir turu (100) aşsa da hepsi sırayla sorulur. Sorgu `{status: 1, lastSyncedAt: 1, _id: 1}` indeksini kullanır (§5).

### 2.3 Kurum tarafı: `institution_complaints` (ayrı koleksiyon)

Kurum kendi kaydını `statusHistory` tutmadan, yalnız `status` ve `updatedAt` ile ilerletir. `services/complaint-soap/src/repository.js:44-54` (`advanceDue`, zamanlayıcı turu):

```js
const resolved = await collection.updateMany(
  { status: 'IN_REVIEW', updatedAt: { $lte: cutoff } },
  { $set: { status: 'RESOLVED', updatedAt: now } },
);
const inReview = await collection.updateMany(
  { status: 'RECEIVED', updatedAt: { $lte: cutoff } },
  { $set: { status: 'IN_REVIEW', updatedAt: now } },
);
```

Önce `IN_REVIEW → RESOLVED`, sonra `RECEIVED → IN_REVIEW` çalışır. Yeni `updatedAt` sınırdan sonra kaldığı için bir kayıt bir turda iki adım atlamaz. Elle ilerletme betiği `findOneAndUpdate({complaintNo, status: from}, {$set: {status: to, updatedAt: now}})` kullanır (`repository.js:60-66`).

**[taslak]** `docs/nosql/samples/collections/institution_complaints.json`: `status: "IN_REVIEW"`, `updatedAt` 09:21:00. Bu, §2.1'deki gateway satırının kaynağıdır (`at` = kurumun `updatedAt`).

## 3. `notifications`: `attempts` ve `nextAttemptAt`

Kod: `services/notification/src/repository.js` ve `src/delivery.js` (K3-06, #117/#148). Ayrı kuyruk yoktur; yeniden deneme durumu kaydın üstündedir.

### 3.1 Kaydı bir kez yazma: `upsert` + `$setOnInsert` (dedupeKey)

`services/notification/src/repository.js:91-108` (`insertNotificationOnce`, kısaltılmış):

```js
result = await notifications.updateOne(
  { dedupeKey: equals(doc.dedupeKey) },
  { $setOnInsert: { ...rest, userId: userId ? toId(userId) : null } },
  { upsert: true },
);
```

`equals` değeri metne çevirip `$eq` ile arar (`repository.js:24`); istekten gelen bir nesne işleç olarak yorumlanamaz. `{dedupeKey: 1}` benzersiz indeksi eşzamanlı iki upsert'ten birini 11000 hatasıyla durdurur; servis bu hatayı yakalayıp var olan kaydı okur (`repository.js:100-107`).

**[taslak]** Önce: belge yok. Sonra: `docs/nosql/samples/collections/notifications.json` 2. belge (`email`, `queued`). İlk deneme başarısız olduğu için `attempts: 1`, `nextAttemptAt` = `createdAt` + 1 dk:

```json
{ "_id": { "$oid": "6650a0000000000000000142" }, "userId": { "$oid": "6650a0000000000000000002" },
  "eventType": "HIGH_RISK_DETECTED", "channel": "email",
  "payload": { "messageId": "6650a0000000000000000051", "riskScore": 92, "riskLevel": "high", "label": "fraud" },
  "dedupeKey": "HIGH_RISK_DETECTED:6650a0000000000000000051:6650a0000000000000000002:email",
  "status": "queued", "attempts": 1, "nextAttemptAt": { "$date": "2026-12-09T09:16:01Z" },
  "lastError": "connect ECONNREFUSED mailpit:1025", "sentAt": null, "readAt": null,
  "createdAt": { "$date": "2026-12-09T09:15:01Z" }, "title": "...", "body": "..." }
```

Not: taslak belgedeki `title` ve `body` metni bugünkü şablonlardan (`services/notification/templates/notification-templates.json`) üretilmemiştir; rapora alınırsa şablondaki metinle değiştirilmeli.

### 3.2 Zamanı gelen kaydı alma: `nextAttemptAt` sorgusu

`services/notification/src/repository.js:118-125` (`claimDueEmail`):

```js
async claimDueEmail(now, leaseUntil) {
  const doc = await notifications.findOneAndUpdate(
    { status: 'queued', nextAttemptAt: { $lte: now } },
    { $set: { nextAttemptAt: leaseUntil } },
    { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
  );
  return fromNotification(doc);
},
```

- 30 sn'lik tur (`RETRY_INTERVAL_MS`) bu sorguyu kayıt kalmayana dek ya da 50 kayda kadar tekrarlar (`delivery.js:70-88`).
- Okuma ve kilit tek işlemdir: kayıt alınırken `nextAttemptAt` 2 dk ileri itilir (`LEASE_MS`, `delivery.js:14`, `:77`). Aynı kayıt iki turda birden denenmez.
- Süzgeç ve sıralama `{nextAttemptAt: 1}` kısmi indeksiyle (`status = queued`) karşılanır (§5). `sent` ve `failed` kayıtlar indekste yer almaz.

### 3.3 Denemenin sonucunu yazma

`services/notification/src/repository.js:128-130` (`recordAttempt`):

```js
async recordAttempt(id, fields) {
  await notifications.updateOne({ _id: toId(id), status: 'queued' }, { $set: fields });
},
```

`fields` `services/notification/src/delivery.js:49-51` ve `:57-61` içinde kurulur:

```js
// başarı
{ status: 'sent', attempts, sentAt: now(), nextAttemptAt: null, lastError: null }
// başarısız, son deneme değil (attempts 1 → +1 dk, attempts 2 → +5 dk)
{ attempts, nextAttemptAt: new Date(now().getTime() + RETRY_DELAYS_MS[attempts - 1]), lastError }
// başarısız, 3. deneme ya da alıcı adresi yok
{ status: 'failed', attempts, nextAttemptAt: null, lastError }
```

`RETRY_DELAYS_MS = [60_000, 5 * 60_000]`, `MAX_ATTEMPTS = 3` (`delivery.js:12-13`).

**[örnek]** §3.1'deki kaydın sonraki iki adımı (Mailpit hâlâ kapalı, tur 09:16:10'da):

| An | `status` | `attempts` | `nextAttemptAt` | `lastError` |
|---|---|---|---|---|
| Önce (§3.1) | `queued` | 1 | 09:16:01 | `connect ECONNREFUSED mailpit:1025` |
| `claimDueEmail` sonrası | `queued` | 1 | 09:18:10 (kilit, +2 dk) | aynı |
| 2. deneme başarısız | `queued` | 2 | 09:21:10 (+5 dk) | aynı |
| 3. deneme başarısız | `failed` | 3 | `null` | aynı |
| ya da 3. deneme başarılı | `sent` | 3 | `null` | `null`, `sentAt` dolu |

### 3.4 Okundu işareti (`readAt`)

`services/notification/src/repository.js:136-153` (`markRead`, `markAllRead`, kısaltılmış):

```js
const filter = { _id: toId(id), userId: toId(userId), channel: 'in_app' };
const updated = await notifications.findOneAndUpdate(
  { ...filter, readAt: null },
  { $set: { readAt: now } },
  { returnDocument: 'after', projection: { readAt: 1 } },
);
// ...
const result = await notifications.updateMany(
  { userId: toId(userId), channel: 'in_app', readAt: null },
  { $set: { readAt: now } },
);
```

`readAt: null` süzgeci yüzünden zaten okunmuş kayıtta `readAt` değişmez; işlem tekrarlanabilir. Süzgeçteki `userId` başkasının kaydını işaretlemeyi engeller (sonuç 404).

## 4. Yetki sınırları (kim hangi koleksiyonu yazar)

| Koleksiyon | Yazan (Kişi 3 kodu) | DB kullanıcısı | Kaynak |
|---|---|---|---|
| `family_groups` | gateway family modülü | `gateway_rw` | `decisions.md` §8 |
| `complaints.status`, `statusHistory[]`, `lastSyncedAt` | gateway durum eşitleme işi | `gateway_rw` | `decisions.md` §5 |
| `institution_complaints` | complaint-soap | `complaint_soap_rw` | `decisions.md` §13.7 |
| `notifications` (`readAt` dahil) | notification servisi | `notification_rw` (`fs_notification` rolü) | `decisions.md` §13.3; `db/seed/README.md` |

`notification_rw` `notification_templates`, `family_groups` ve `users` koleksiyonlarını yalnız okur; yazma denemesi `Unauthorized` döner: `docs/evidence/mongo/05-crud/04-notification-rw.txt`.

## 5. İlgili indeksler

Tablodaki tanımlar `db/init/01-collections.js` dosyasındadır; performans indeksleri tablonun altındadır. İki servis kendi dayandığı indeksleri açılışta `createIndexes` ile de ister; tanımlar aynıdır.

| Koleksiyon | İndeks | Tanım yeri | Kullanan sorgu |
|---|---|---|---|
| `family_groups` | `{'members.userId': 1}` (multikey) | `db/init/01-collections.js:269` | §1.6 üye grupları, guardian araması |
| `family_groups` | `{'invites.token': 1}` (multikey) | `db/init/01-collections.js:269` | §1.3 kabul, §1.6 token ile arama |
| `family_groups` | `{ownerId: 1}` benzersiz | `db/init/01-collections.js:269` | §1.5 kişi başına tek grup |
| `complaints` | `{userId: 1, messageId: 1}` benzersiz | `db/init/01-collections.js:240` | Aynı mesaja ikinci ihbar yok (Kişi 2, #137) |
| `complaints` | `{status: 1, lastSyncedAt: 1, _id: 1}` | `db/init/01-collections.js:268` | §2.2 eşitleme turu; açıklamadaki nota göre sıralama bellekte değil indeksle yapılır (SORT_MERGE) |
| `institution_complaints` | `{complaintNo: 1}` benzersiz, `{clientReferenceNo: 1}` benzersiz | `db/init/01-collections.js:242`; `services/complaint-soap/src/db.js:9-12` | `clientReferenceNo` tekrar koruması, `GetComplaintStatus` |
| `notifications` | `{dedupeKey: 1}` benzersiz | `db/init/01-collections.js:243`; `services/notification/src/db.js:18-19` | §3.1 tek kayıt |
| `notifications` | `{nextAttemptAt: 1}` kısmi, `status: 'queued'`, ad `nextAttemptAt_1_queued` | `db/init/01-collections.js:260`; `services/notification/src/db.js:20-24` | §3.2 yeniden deneme turu |
| `notification_templates` | `{eventType: 1, channel: 1}` benzersiz | `db/init/01-collections.js:263` | Şablon okuma (3 olay × 2 kanal) |

**`db/init/02-indexes.js` dosyasındakiler** (K4-10, ölçümleri [`performance.md`](performance.md)): `notifications {userId: 1, channel: 1, createdAt: -1}`, ad `userId_channel_createdAt` (bildirim merkezi listesi) ve `messages {userId: 1, 'analysis.riskLevel': 1, createdAt: -1}`, ad `userId_riskLevel_createdAt` (`GET /family-alerts`).

## 6. Rapor için kısa eşleme (öneri)

| NoSQL konusu | Bu dosyada | Not |
|---|---|---|
| İç içe yapılar (gömülü dizi) | §1, §2.1 | `members[]`, `invites[]`, `statusHistory[]` ([`instructor-answers.md`](../instructor-answers.md), açık soru 1) |
| CRUD: Update | §1.1-§1.5, §2.1, §3.1-§3.4 | `$push`, `$pull`, `arrayFilters`, `$setOnInsert`, `upsert` |
| Atomiklik, transaction gerekmemesi | §1.3, §1.5, §3.2 | Tek belge üzerinde tek işlem |
| İndeks ve performans | §5 | Multikey, benzersiz, kısmi indeks |
| Yetkilendirme | §4 | Servis başına DB kullanıcısı |
