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

`bash db/evidence/09-api-crud.sh docs/evidence/mongo/09-api-crud`. Komut yerel gateway'i `gateway_rw` ile başlatır ve yerel seed'i değiştirir: bir geri bildirimi onaylar, eşikleri değiştirip geri alır.

- [`01-api-crud-trace.txt`](../evidence/mongo/09-api-crud/01-api-crud-trace.txt): 12 API çağrısı ve ml_service adımı. Her biri için `.http` isteği, ilgili mongosh sorgusu, ÖNCE belgesi, yanıt ve SONRA belgesi var.
  - Read: education ×3, feedback, settings.
  - Update: feedback onayı, 409, 403, settings ×2, 400 ×2.
  - Create: `audit_logs`, 5 kayıt.
- [`02-audit-logs-mongosh.txt`](../evidence/mongo/09-api-crud/02-audit-logs-mongosh.txt): `audit_logs` `admin` kullanıcısıyla mongosh'tan okunuyor.
- [`03-compass-audit-logs.png`](../evidence/mongo/09-api-crud/03-compass-audit-logs.png): aynı kayıtlar Compass'ta, `admin` kullanıcısıyla (filtre `action` ∈ {`admin.feedback.review`, `admin.settings.update`}, en yeni önce). Görünen kayıt izin son adımı: `risk.highThreshold` 75 → 70, `requestId` izdeki `X-Request-Id` ile aynı.
- İstekler elle denenecekse: [`gateway/http/education-admin.http`](../../gateway/http/education-admin.http).

## Analiz yazma izi (ORT-04, entegrasyon günü)

`db/evidence/analyze-trace.mongosh.js`, tek bir `POST /messages/analyze` çağrısından sonra 4 koleksiyonu denetler:

- `messages`, `analysis_results` (aynı label/puan/bant);
- `daily_stats` (gün belgesi, `$inc`);
- `risk_events` (aynı anda, aynı etiket/kanal/puan/bantta bir olay).

`MODE=before` ile POST'tan önce sayaçlar alınırsa betik iki sayacın tam 1 arttığını da denetler. Eşik değişikliğinin yansıması için sıra şöyledir: PUT `/admin/settings`, 60 sn bekle, yeni bir POST yap, betiği çalıştır.

Bugün analiz akışının persist adımı main'de değil (#110). Betik şimdilik seed'deki son mesajda denendi ve 4 koleksiyonda beklenen kayıtları buldu. Gerçek çağrıyla koşusu entegrasyon gününde yapılacak.
