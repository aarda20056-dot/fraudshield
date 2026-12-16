# API üzerinden CRUD: education ve admin modülleri (K4-09)

Aşama 2'de mongosh ile gösterilen CRUD işlemleri (K4-05) burada gateway'in REST uçları üzerinden yapılır. Her çağrının veritabanındaki etkisi önce/sonra belgeleriyle kaydedilir.

## Uçlar

| Uç | İzin | Koleksiyon | İşlem |
|---|---|---|---|
| `GET /education-contents` (page, limit, category) | `education:read` (user, admin) | `education_contents` | Read: yalnız yayımlanmış (`publishedAt` dolu), en yeni önce, `body` dönmez |
| `GET /education-contents/{slug}` | `education:read` | `education_contents` | Read: Markdown `body` dahil; yok ya da taslaksa 404 |
| `GET /admin/feedback` (status, page, limit) | `admin:read-feedback` | `user_feedback` (+ `messages`) | Read: kuyruk en eski önce; `messageText` geri bildirimdeki kopya, `modelLabel` `messageId` üzerinden `messages.analysis.label` |
| `PATCH /admin/feedback/{id}` | `admin:review-feedback` | `user_feedback`, `audit_logs` | Update `{_id, status: 'pending'}` koşuluyla tek `findOneAndUpdate`; karar verilmişse 409 `FEEDBACK_ALREADY_REVIEWED`, yoksa 404. `reviewedBy`, `reviewedAt` yazılır, `usedInModelVersion`'a dokunulmaz. Create: 1 `audit_logs` kaydı |
| `GET /admin/settings` | `admin:read-settings` | `settings` | Read: `risk.mediumThreshold`, `risk.highThreshold` |
| `PUT /admin/settings` | `admin:update-settings` | `settings`, `audit_logs` | Update: yalnız bu iki anahtar (bilinmeyen ya da `$` ile başlayan anahtar 400); `0 < medium < high ≤ 100` değişiklikten sonraki değerlerle denetlenir (tek anahtar saklı ötekiyle). Create: değişen anahtar başına 1 `audit_logs` kaydı |

- Gövdeler zod `strictObject`'tir. Bu yüzden `$set`, `$where` gibi `$` ile başlayan anahtarlar ve sözleşmede olmayan her alan 400 `VALIDATION_ERROR` alır. Değerler sorgu nesnesine anahtar olarak hiç girmez.
- `audit_logs` kaydı: `actorId`, `actorRole`, `action` (`admin.feedback.review`, `admin.settings.update`; seed ile aynı adlar), `resource {type, id}`, `details` (önceki ve yeni değer), `requestId` (`X-Request-Id` ile aynı), `ip`, `at`. Koleksiyonun REST ucu yoktur; `admin` DB kullanıcısıyla mongosh ya da Compass'tan okunur.
- Eşikler: gateway, sınıflandırma kataloğunda (`gateway/src/lib/classifierCatalog.js`) `settings`'i 60 sn önbellekle okur. Yeni eşik en geç 60 sn sonra `riskLevel` hesabına girer. Testi: `gateway/test/modules/education-admin-mongo.test.js` (son test).
- ml-service (Kişi 1): onaylanmış ve `usedInModelVersion: null` olan kayıtları `ml_service` kullanıcısıyla okur, kullandıklarına `usedInModelVersion` yazar. Bu adım izde gerçek `ml_service` kullanıcısıyla yapıldı.
- Kod düzeni: `index.js` (yollar), `handlers.js` (controller), `service.js` (veri). Servis yoksa (Mongo'suz testler) işleyiciler sözleşme örneklerini döndürür. `server.js` servisleri her zaman kurar, `MONGO_URI` yoksa uçlar 503 döner.

## İz

`bash db/evidence/09-api-crud.sh docs/evidence/mongo/09-api-crud`. Komut yerel gateway'i `gateway_rw` ile başlatır ve yerel seed'i değiştirir: bir geri bildirimi onaylar, eşikleri 45/75 yapıp sonunda baştaki değerlerine döndürür. Betik yarıda kalırsa (hata, zaman aşımı, Ctrl+C) baştaki `settings` belgeleri `admin` bağlantısıyla geri yazılır ve çıkış kodu 1 olur. Zorla sonlandırmada (`kill -9`, elektrik kesintisi) geri yükleme çalışmaz.

- [`01-api-crud-trace.txt`](../evidence/mongo/09-api-crud/01-api-crud-trace.txt): 12 API çağrısı ve ml_service adımı. Her biri için `.http` isteği, ilgili mongosh sorgusu, ÖNCE belgesi, yanıt ve SONRA belgesi var.
  - Read: education ×3, feedback, settings.
  - Update: feedback onayı, 409, 403, settings ×2, 400 ×2.
  - Create: `audit_logs`, 5 kayıt.
- [`02-audit-logs-mongosh.txt`](../evidence/mongo/09-api-crud/02-audit-logs-mongosh.txt): `audit_logs` `admin` kullanıcısıyla mongosh'tan okunuyor.
- [`03-compass-audit-logs.png`](../evidence/mongo/09-api-crud/03-compass-audit-logs.png): aynı kayıtlar Compass'ta, `admin` kullanıcısıyla (filtre `action` ∈ {`admin.feedback.review`, `admin.settings.update`}, en yeni önce). Görünen kayıt izin son adımı: `risk.highThreshold` 75 → 70, `requestId` izdeki `X-Request-Id` ile aynı.
- İstekler elle denenecekse: [`gateway/http/education-admin.http`](../../gateway/http/education-admin.http).

## Analiz yazma izi (ORT-04)

`bash db/evidence/09-analyze-trace.sh` gateway'i yerelde başlatır, gerçek bir `POST /messages/analyze` çağrısı yapar ve `db/evidence/analyze-trace.mongosh.js` ile 4 koleksiyonu denetler:

- `messages`, `analysis_results` (aynı label/puan/bant);
- `daily_stats` (gün belgesi, `$inc`);
- `risk_events` (aynı anda, aynı etiket/kanal/puan/bantta bir olay).

POST'tan önce `MODE=before` ile sayaçlar alınır; betik iki sayacın tam 1 arttığını da denetler. Ardından eşikler 40/70'ten 60/80'e çekilir ve 2 sn arayla aynı mesaj (puan 55) yeniden analiz edilir: bant `medium`'dan `low`'a, gateway'in 60 sn'lik eşik önbelleği yüzünden en geç 60 sn içinde geçer. Sonda eşikler 40/70'e döner (betik yarıda kesilirse de).

**Sınıflandırıcı.** Gerçek ml-service yerine [`db/evidence/fake-classifier.mjs`](../../db/evidence/fake-classifier.mjs) kullanılır: aynı gRPC sözleşmesi (`contracts/proto/classifier.proto`), her istekte sabit yanıt (fraud, 55, `URG-002`). Kanıtlanan şey gateway'in veritabanına yazdıklarıdır, modelin doğruluğu değil. Gerçek modelle çalıştırmak için: `ML_SERVICE_ADDRESS=localhost:50051 bash db/evidence/09-analyze-trace.sh`.

Kanıt [`../evidence/mongo/09-analyze-trace/`](../evidence/mongo/09-analyze-trace/):

- [`01-analyze-trace.txt`](../evidence/mongo/09-analyze-trace/01-analyze-trace.txt): tek POST, 4 koleksiyonda beklenen kayıt, `daily_stats.totals.count` ve o günün `risk_events` sayısı tam +1.
- [`02-threshold-change.txt`](../evidence/mongo/09-analyze-trace/02-threshold-change.txt): eşik değişikliği PUT'tan 59,1 sn sonraki istekte `riskLevel`'e yansıdı; son mesajın izi yeni eşiklerle hesaplandığını gösteriyor.

## Dar yetkiyle dört işlem (K4-11)

`docker compose up -d --build --wait`, ardından `bash db/evidence/11-api-crud.sh docs/evidence/mongo/11-authz`. Betik beş servisi yeniden başlatır ve izi bu çalışan yığın üzerinde alır. Yukarıdaki K4-09 adımlarını tekrarlar, sonra eksik kalan işlemleri yapar:

| İşlem | Uç | Veritabanındaki etki |
|---|---|---|
| Create | `POST /auth/register`, `/auth/login`, `/family-groups` | `users`, `sessions`, `family_groups` belgesi açılır |
| Update + Create | `POST /family-groups/{id}/invites` | `gateway_rw` `invites[]`'e ekler, `notification_rw` `notifications` kaydını yazar |
| Update | `POST /family-invites/{token}/accept` | `members[]`'a `guardian` eklenir |
| Update | `PATCH /notifications/{id}/read` | `readAt` dolar. Gateway isteği iletir, alanı notification servisi yazar |
| Delete | `DELETE /family-groups/{id}/members/{userId}` | Gömülü `members[]` öğesi `$pull` ile çıkar |
| Delete | `POST /auth/logout` | `sessions` belgesi silinir |

Kanıt [`../evidence/mongo/11-authz/`](../evidence/mongo/11-authz/):

- [`02-api-crud-trace.txt`](../evidence/mongo/11-authz/02-api-crud-trace.txt): K4-09 adımları, 13 adım.
- [`03-delete-readat-trace.txt`](../evidence/mongo/11-authz/03-delete-readat-trace.txt): yukarıdaki tablo, 10 API çağrısı. Parola ve belirteçler maskelidir.
- [`04-service-users-and-logs.txt`](../evidence/mongo/11-authz/04-service-users-and-logs.txt): her servisin bağlandığı kullanıcı ve rolü, `readAt` yazımının notification logundaki satırı, servis ve mongod loglarında yetki hatası sayısı (0). Sonda `gateway_rw` ile yasak bir yazma denenir. Kod 13 alması ve mongod logunda görünmesi, sayacın çalıştığını gösterir.

**Sınır.** İz gateway ve notification servislerinin yazmalarını kapsar. link-check ve complaint-soap dar yetkili kullanıcılarıyla bağlıdır ama bu izde uçları çağrılmaz; onların yazma yetkileri rol matrisi testinde denenir ([authz.md](authz.md) §4). ml-service'in çalışan kodu henüz veritabanına bağlanmaz; bu yüzden `ml_service` kullanıcısının okuma ve yazması betikten denenir (02'nin ml_service adımı).
