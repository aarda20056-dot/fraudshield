# notification

Dahili bildirim servisi (Kişi 3): e-posta (Nodemailer → geliştirmede Mailpit) ve uygulama içi bildirim. Sözleşme: [`docs/notification-contract.md`](../../docs/notification-contract.md). 6 katman tablosunda **4. Altyapı hizmetleri**.

| | |
|---|---|
| Port | 3002 (`PORT`); compose'ta yalnız iç ağda, ana makineye açılmaz |
| Uçlar | `POST /internal/notifications {eventType, userId, payload}` · `PATCH /internal/notifications/:id/read {userId}` · `POST /internal/notifications/read-all {userId}` |
| Sağlık | `GET /health` → `{"status":"ok","service":"notification"}` |
| Veritabanı | `notification_rw`: `notifications` (yalnız bu servis yazar, `readAt` dahil); `notification_templates`, `users`, `family_groups` yalnız okunur |

## Akış

1. **Doğrulama.** `eventType` üç değerden biri, `userId` 24 karakterlik ObjectId, `payload` olaya göre zorunlu alanlar ([sözleşme §2](../../docs/notification-contract.md)). Bilinmeyen alan 400; böylece mesaj metni ya da link payload'a sızamaz.
2. **Alıcı** ([§3](../../docs/notification-contract.md)): `HIGH_RISK_DETECTED` → `userId`'nin `protected` olduğu gruplardaki `guardian` üyeler (birden çok grupta aynı kişi bir kez); `FAMILY_INVITE` → `payload.email`; `COMPLAINT_STATUS_CHANGED` → `userId`'nin kendisi.
3. **Kanal.** `users.preferences.notifications {email, inApp}`; kapalı kanala kayıt açılmaz, tercih yoksa iki kanal açık. `FAMILY_INVITE` e-postası tercihe bakmaz; davetlinin hesabı varsa ve `inApp` açıksa `in_app` kaydı da açılır.
4. **Şablon.** `notification_templates`'ten `eventType` + `channel` ile okunur, yer tutucuları doldurulur ([`src/templates.js`](src/templates.js); şablon motoru yok). Yalnız `{{ad}}` biçimi kabul edilir; `{{{…}}}`, `{{#if}}` gibi yapılar şablonu geçersiz yapar. Doldurma düz metin üretir; HTML kaçışı yalnız e-postanın HTML gövdesi kurulurken bir kez yapılır (sözleşme §6). Şablon yoksa ya da geçersizse o kanalın kaydı `failed` yazılır ve alıcı sayılmaz.
5. **Kayıt.** Alıcı × kanal başına bir `notifications` belgesi: `in_app` doğrudan `sent`, `email` `queued`. `dedupeKey` ile `updateOne` + `upsert` + `$setOnInsert`: aynı olay ikinci kez gelirse yeni kayıt açılmaz, aynı kimlikler döner ve e-posta yeniden gitmez.
6. **Yanıt.** **202** `{notificationIds[], recipientCount}`; `recipientCount` en az bir kanalı açık ve şablonu bulunmuş tekil alıcı sayısıdır (alıcı yoksa 0). Yanıt e-postayı beklemez.
7. **E-posta ve yeniden deneme** ([`src/delivery.js`](src/delivery.js)). İlk deneme yanıttan hemen sonra. Başarısızsa `attempts` artar, `nextAttemptAt` +1 dk, sonra +5 dk; 3. başarısız denemede `failed` ve `lastError`. 30 sn'lik tur zamanı gelen `queued` kayıtları dener; denemeden önce kaydı kilitler (`nextAttemptAt` +2 dk), tur bitmeden yenisi başlamaz.

Kayıt ve e-posta şüpheli mesajın metnini ve linkini taşımaz. `title` ve `body` düz metindir (ön yüz metin olarak basar); e-postanın HTML gövdesi bu metnin HTML kaçışından geçmiş halidir ve yalnızca uygulamanın kendi adresi (`FRONTEND_BASE_URL`) bağlantı olur.

**Veri katmanı.** Koleksiyonlara erişen tek dosya [`src/repository.js`](src/repository.js) (resmî `mongodb` sürücüsü). Servis Kişi 4'ün `packages/db-models` modellerine bağlanmaz; geçiş istenirse yalnız bu dosya değişir. Olay, kanal ve durum değerlerinin paketteki `enums.js` ile aynı kaldığını [`test/enums.test.js`](test/enums.test.js) denetler. Testler aynı arayüzü bellekte uygular ([`test/helpers/memory-repository.js`](test/helpers/memory-repository.js)).

## Şablonlar

6 Türkçe şablon [`templates/notification-templates.json`](templates/notification-templates.json) dosyasındadır; Kişi 4'ün seed betiği (K4-05) aynı dosyayı yükler. Seed çalıştırılmadan yüklemek ya da metni dosyaya geri çekmek için:

```bash
# Admin bağlantı dizesiyle; <parola> .env'deki MONGO_ADMIN_PASSWORD
docker compose exec -e MONGO_URI='mongodb://admin:<parola>@mongo:27017/fraudshield?authSource=admin' \
  notification node scripts/load-templates.js           # yalnız eksikleri ekler
docker compose exec -e MONGO_URI='mongodb://admin:<parola>@mongo:27017/fraudshield?authSource=admin' \
  notification node scripts/load-templates.js --force   # dosyadakiyle değiştirir
```

Betik servisin kendi `MONGO_URI`'siyle (`notification_rw`) çalışmaz: #139 (K4-05) ile bu kullanıcı `fs_notification` rolüne geçti ve `notification_templates` üzerinde yalnız okuma yetkisi var (`notification-contract.md` §8.1). Bu yüzden bağlantı dizesi komutta admin olarak verilir. Seed (`npm run seed`) şablonları zaten yüklediği için betik çoğunlukla yalnız `--force` ile metni dosyaya geri çekmek için gerekir.

Metin mongosh ile değiştirilince kod değişmeden sonraki olayda yeni metin gider:

```js
db.notification_templates.updateOne(
  { eventType: 'COMPLAINT_STATUS_CHANGED', channel: 'in_app' },
  { $set: { body: '{{complaintNo}} numaralı ihbarınız {{statusText}}. Teşekkürler!', updatedAt: new Date() } },
)
```

## Çalıştırma

```bash
npm ci                          # depo kökünde: bağımlılıklar kök package-lock.json'dan (npm workspace)
cd services/notification
MONGO_URI="mongodb://notification_rw:<parola>@localhost:27017/fraudshield?authSource=fraudshield" SMTP_HOST=localhost npm start
npm run lint
npm test                        # 32 birim testi; TEST_MONGO_URI varsa 6 entegrasyon testi de
```

Compose ile: depo kökünde `docker compose up -d --build mongo mailpit notification`. Mailpit arayüzü: http://localhost:8025. Servis `.env`'deki `MONGO_URI_NOTIFICATION` ile `notification_rw` kullanıcısı olarak bağlanır; veritabanına bağlanamazsa açılmaz. Hangi kullanıcıyla bağlandığı ve yazma yetkisi: [`docs/evidence/mongo/k3-10-service-users/`](../../docs/evidence/mongo/k3-10-service-users/).

```bash
docker compose ps notification                       # healthy
docker compose exec notification node -e "fetch('http://localhost:3002/health').then(async (r) => console.log(r.status, await r.text()))"
# 200 {"status":"ok","service":"notification"}
```

**Entegrasyon testleri** ayrı bir veritabanında çalışır; `users`, `family_groups`, `notifications` ve `notification_templates` test başında ve sonunda boşaltılır, `fraudshield` verilirse test baştan durur:

```bash
TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/fraudshield_k3_test?authSource=admin" npm test
```

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `3002` | Dinlenen port |
| `HOST` | `0.0.0.0` | Dinlenen adres |
| `MONGO_URI` | – (zorunlu) | compose'ta `.env` içindeki `MONGO_URI_NOTIFICATION` |
| `SMTP_HOST`, `SMTP_PORT` | `mailpit`, `1025` | SMTP sunucusu |
| `MAIL_FROM` | `Dolandırıcılık Kalkanı <no-reply@fraudshield.local>` | Gönderen |
| `FRONTEND_BASE_URL` | `http://localhost:5173` | Şablonlardaki `appUrl` ve davet bağlantısının (`/family/invites/<token>`) tabanı |
| `RETRY_INTERVAL_MS` | `30000` | Yeniden deneme turunun aralığı |
| `LOG_LEVEL` | `info` | |

## curl ile deneme

Servis compose'ta ana makineye açık değildir; komutlar servis ana makinede çalışırken koşulur (compose içinden `docker compose exec notification node -e "fetch(...)"`).

```bash
curl -s -i -X POST http://localhost:3002/internal/notifications \
  -H 'Content-Type: application/json' -H 'X-Request-Id: demo-1' \
  -d '{"eventType":"HIGH_RISK_DETECTED","userId":"<protected üyenin _id değeri>","payload":{"messageId":"6650a0000000000000000051","riskScore":92,"riskLevel":"high","label":"fraud"}}'
# HTTP/1.1 202 Accepted
# {"notificationIds":["…in_app…","…email…"],"recipientCount":1}   (iki kanalı açık bir guardian)
# grubu olmayan kullanıcıda: {"notificationIds":[],"recipientCount":0}

curl -s -X PATCH http://localhost:3002/internal/notifications/<in_app kaydının _id değeri>/read \
  -H 'Content-Type: application/json' -d '{"userId":"<guardian _id>"}'
# 200 {"id":"…","readAt":"2026-12-12T10:00:00.000Z"}   başkasının kaydı: 404 NOT_FOUND

curl -s -X POST http://localhost:3002/internal/notifications/read-all \
  -H 'Content-Type: application/json' -d '{"userId":"<guardian _id>"}'
# 200 {"updatedCount":1}
```

`COMPLAINT_STATUS_CHANGED` (normalde gateway'in durum eşitleme işi gönderir; `status` gateway tarafındaki küçük harfli değerdir):

```bash
curl -s -i -X POST http://localhost:3002/internal/notifications \
  -H 'Content-Type: application/json' -H 'X-Request-Id: demo-3' \
  -d '{"eventType":"COMPLAINT_STATUS_CHANGED","userId":"<ihbar sahibinin _id değeri>","payload":{"complaintId":"<complaints kaydının _id değeri>","complaintNo":"CMP-2026-XXXXXXXX","status":"in_review"}}'
# HTTP/1.1 202 Accepted
# {"notificationIds":["…in_app…","…email…"],"recipientCount":1}
```

Compose içinden aynı çağrı (port ana makineye açık değil):

```bash
docker compose exec notification node -e "fetch('http://localhost:3002/internal/notifications',{method:'POST',headers:{'Content-Type':'application/json','X-Request-Id':'demo-3'},body:JSON.stringify({eventType:'COMPLAINT_STATUS_CHANGED',userId:'<_id>',payload:{complaintId:'<_id>',complaintNo:'CMP-2026-XXXXXXXX',status:'in_review'}})}).then(async (r) => console.log(r.status, await r.text()))"
```

Yeniden denemeyi elle görmek için: `docker compose stop mailpit`, bir olay gönderin (kayıt `queued`, `attempts` artar), `docker compose start mailpit`; en geç bir sonraki turda kayıt `sent` olur.

## İhbar durum değişikliğinden e-postaya (demo)

Bu servis kurumun durumunu kendisi yoklamaz; zincir şöyledir:

1. Kurum tarafında durum değişir: complaint-soap'ın zamanlayıcısı (`STATUS_STEP_SECONDS`, varsayılan 60) ya da demoda elle ilerletme betiği:
   `docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX` ([complaint-soap README](../complaint-soap/README.md#çalıştırma)).
2. Gateway'in durum eşitleme işi (`gateway/src/jobs/complaintStatusSync.js`, 60 sn'lik tur) açık ihbarlar için `GetComplaintStatus` çağırır; değişiklik görünce `complaints.statusHistory[]`'ye ekler ve bu servise `COMPLAINT_STATUS_CHANGED` gönderir.
3. Bu servis ihbar sahibine `in_app` kaydı ve e-posta açar; e-posta Mailpit'te (http://localhost:8025) görünür.

Elle ilerletmeden sonra bildirimin gelmesi en çok bir eşitleme turu (60 sn) sürer; demo senaryosunda bu bekleme yazılıdır. Zincirin 2. adımı gateway'in gerçek ihbar akışına (complaints modülü, PR #137) bağlıdır: o birleşmeden `complaints` koleksiyonunda eşitlenecek gerçek kayıt oluşmaz.

## Loglar

pino, JSON satırları. Her istek `requestId` (gateway'in `X-Request-Id` başlığı), `eventType`, `userId` ve payload ile loglanır; davet token'ı loglanmaz. Gönderim denemeleri `notificationId`, `attempts` ve hata nedeniyle loglanır.
