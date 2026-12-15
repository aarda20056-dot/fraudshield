# Yetkilendirme: veritabanı kullanıcıları ve en az yetki (K4-11, NoSQL 9)

Kaynaklar: [`db/init/03-roles.js`](../../db/init/03-roles.js) (rollerin tek kaynağı), [`data-model.md`](data-model.md) §4 sahiplik matrisi, servislerin koddaki gerçek erişimleri (§2).

## 1. İki ayrı yetki katmanı

| | Veritabanı kullanıcıları (MongoDB) | Uygulama rolleri (gateway) |
|---|---|---|
| Kim | Servisler: gateway, link-check, notification, complaint-soap, ml-service; insan olarak analist ve kök `admin` | Son kullanıcılar (`users` koleksiyonundaki kayıtlar) |
| Sayı | 7 kullanıcı: 6 servis/analist kullanıcısı (`fraudshield` veritabanında) + `admin` (`admin` veritabanında, kök) | 2 rol: `user`, `admin` (`roles` koleksiyonu, JWT `role` alanı) |
| Nerede tanımlı | `db/init/00-users.js` (kullanıcı, parola), `db/init/03-roles.js` (rol, ayrıcalık) | `roles` koleksiyonu `permissions[]` (`<module>:<action>`), seed; liste [`api-conventions.md`](../api-conventions.md) §4 |
| Kim denetler | MongoDB sunucusu (kod 13 `Unauthorized`) | Gateway `requirePermission` ara katmanı (HTTP 403 `FORBIDDEN`) |
| Birim | Koleksiyon × eylem (find, insert, update, remove) | Uç × izin |

Son kullanıcılar MongoDB kullanıcısı değildir; hepsinin istekleri gateway üzerinden tek bir DB kullanıcısıyla (`gateway_rw`) yapılır ve kullanıcı ayrımı sorgulardaki `userId` süzgeciyle sağlanır (sahiplik kuralı, api-conventions.md §4). Aile grubundaki `protected` | `guardian` ayrımı ne uygulama rolü ne DB rolüdür: `family_groups.members[].role` alanıdır ve family modülü denetler.

## 2. Rol-ayrıcalık matrisi

Her servis kullanıcısının tek bir özel rolü vardır (`fs_<servis>`); yerleşik `readWrite`/`read` rolü kalmamıştır. Kısaltmalar: **O** find (okuma; aggregate, count ve `$lookup` dahil), **E** insert, **G** update, **S** remove, **İ** createIndex. "—" erişim yok.

| Kullanıcı | Rol |
|---|---|
| `gateway_rw` | `fs_gateway` |
| `link_check_rw` | `fs_link_check` |
| `notification_rw` | `fs_notification` |
| `complaint_soap_rw` | `fs_complaint_soap` |
| `ml_service` | `fs_ml_service` |
| `analyst_ro` | `fs_analyst` |
| `admin` (admin DB) | `root` (kurulum, seed, kanıt betikleri, `audit_logs` okuma) |

| Koleksiyon | `gateway_rw` | `link_check_rw` | `notification_rw` | `complaint_soap_rw` | `ml_service` | `analyst_ro` | `admin` |
|---|---|---|---|---|---|---|---|
| `users` | OEG | — | O | — | — | — | tümü |
| `roles` | O | — | — | — | — | — | tümü |
| `family_groups` | OEG | — | O | — | — | — | tümü |
| `devices` | OEG | — | — | — | — | — | tümü |
| `sessions` | OEGS | — | — | — | — | — | tümü |
| `messages` | OES | — | — | — | — | — | tümü |
| `analysis_results` | OEG | — | — | — | — | O | tümü |
| `link_checks` | — | OEG | — | — | — | — | tümü |
| `scam_categories` | O | — | — | — | — | O | tümü |
| `scam_patterns` | O | — | — | — | O | — | tümü |
| `reported_numbers` | OEG | — | — | — | — | O | tümü |
| `blacklisted_domains` | O | OEG | — | — | — | O | tümü |
| `complaints` | OEG | — | — | — | — | — | tümü |
| `institution_complaints` | — | — | — | OEGİ | — | — | tümü |
| `notifications` | O | — | OEGİ | — | — | — | tümü |
| `notification_templates` | — | — | O | — | — | — | tümü |
| `user_feedback` | OEG | — | — | — | OG | — | tümü |
| `training_samples` | — | — | — | — | OEGS | — | tümü |
| `model_versions` | O | — | — | — | OEG | O | tümü |
| `daily_stats` | OEG | — | — | — | — | O | tümü |
| `audit_logs` | E | — | — | — | — | — | tümü |
| `education_contents` | O | — | — | — | — | — | tümü |
| `settings` | OEG | — | — | — | — | — | tümü |
| `risk_events` | OE | — | — | — | — | O | tümü |
| `v_users_masked` | — | — | — | — | — | O | tümü |

Gerekçeler (kod karşılığıyla):

- **gateway_rw**: `messages` yalnız E ve S (analiz kaydı geri alınırken `deleteOne`, `modules/messages/analysis.js`), güncelleme yok. `sessions` S (çıkış ve yenileme belirteci). `reported_numbers` ve `daily_stats` G (upsert). `risk_events` time-series: yalnız E ve O. `audit_logs` yalnız E: kendi yazdığı denetim kaydını okuyamaz ve silemez. `notifications` yalnız O: `readAt` dahil her yazma notification servisinin dahili uçlarından geçer. `institution_complaints`, `training_samples`, `link_checks`, `notification_templates` yok: kuruma yalnız SOAP ile ulaşır.
- **link_check_rw**: `link_checks` ve `blacklisted_domains` üzerinde `bulkWrite` upsert (`services/link-check/src/checkUrls.js`); süresi geçen kayıtları TTL indeksi siler (sunucu, kullanıcı yetkisi gerekmez).
- **notification_rw**: `notifications` okuma-yazma ve açılıştaki `createIndexes` (`services/notification/src/db.js`); alıcı çözmek için `users`, `family_groups`, `notification_templates` yalnız O. Şablonları seed (`admin`) yazar.
- **complaint_soap_rw**: yalnız `institution_complaints` (`services/complaint-soap/src/repository.js`, açılışta `createIndexes`).
- **ml_service**: `training_samples` ve `model_versions` aktarımı (K1-09), `user_feedback` yalnız O ve G (`usedInModelVersion`), `scam_patterns` O. `messages`'a erişmez: yeniden eğitim metni `user_feedback.messageText` kopyasından okur.
- **analyst_ro**: istatistik koleksiyonları yalnız O; kullanıcılar için maskeli `v_users_masked` görünümü (e-posta `a***@example.com`, ad ve parola özeti yok). `messages`, `complaints` ve `users` doğrudan görünmez (mesaj metni ve kişisel veri, KVKK).

## 3. Uygulama ve yeniden uygulama

- Yeni volume: mongo imajının entrypoint'i `00-users.js` (kullanıcılar, rolsüz) → `01-collections.js` → `03-roles.js` (roller, görünüm, kullanıcı → rol) sırasıyla bir kez çalıştırır.
- Eski volume (veri silinmeden): `bash db/apply-users.sh`. `00-users.js` artık rollere dokunmaz (yalnız parola); `03-roles.js` fazla rolleri `revokeRolesFromUser` ile kaldırır, eksik rolü `grantRolesToUser` ile verir. Tuzak: MongoDB'de ayrıcalıklar toplanır, rol eklemek eskiyi silmez; bu yüzden yalnız grant yetmez, revoke şarttır.
- `audit_logs` yalnız-ekleme: veritabanı geneli bir rol yerine koleksiyon koleksiyon ayrıcalık listesi yazıldığı için `gateway_rw`'nin `audit_logs` üzerinde yalnız `insert` eylemi vardır.

## 4. Test ve kanıt

- **Otomatik test (CI):** [`packages/db-models/test/authz.mongo.test.js`](../../packages/db-models/test/authz.mongo.test.js). Gerçek MongoDB'de geçici veritabanına aynı rolleri kurar ve 6 kullanıcı × 25 ad alanı × 4 işlem = 600 denemenin sonucunu yukarıdaki matrisle karşılaştırır. Ayrıca 14 red ve 8 izin senaryosu, `gateway_rw` ile `recordAnalysisStats()` (time-series yazımı), maskeli görünüm ve `createIndexes` yetkisi.
- **Canlı veritabanı kanıtı:** `bash db/evidence/11-authz.sh docs/evidence/mongo/11-authz` (`authz-test.mongosh.js`): 13 red + 9 izin senaryosu (kod 13), `db.getUsers()`, `db.getRole('fs_gateway', {showPrivileges: true})`, `connectionStatus`. Denemeler veri değiştirmez.
- **Servisler dar yetkiyle:** CI'daki `stack (compose up)` işi init betikleriyle (03-roles.js dahil) açılan veritabanında bütün servisleri başlatır ve analiz, bildirim, link-check ve SOAP duman testlerini koşar.

## 5. Uygulama izinleri: `permissions[]` ↔ gateway ara katmanı ↔ veri süzgeci

Korumalı her istek sırayla iki denetimden geçer: `authenticate` (JWT geçerli mi; değilse 401) ve `requirePermission('<module>:<action>')`. İkincisi, belirteçteki `role` için `roles.findOne({name: role})` belgesinin `permissions[]` listesini okur (30 sn bellekte tutar); izin listede yoksa ya da rol tanınmıyorsa 403 `FORBIDDEN`, `roles` okunamazsa 503 döner. İzin "bu tür işlemi yapabilir mi" sorusunu yanıtlar; "hangi kayıtlarda" sorusunu son sütundaki süzgeç yanıtlar. **U** belirteçteki kullanıcıdır (`req.user.id`); istek gövdesinden ya da sorgu dizesinden hiçbir zaman alınmaz.

| İzin (`permissions[]`) | Uç | Rol | Yönlendirici (`gateway/src/modules/`) | Veri süzgeci |
|---|---|---|---|---|
| `auth:read-profile` | `GET /users/me` | user, admin | `auth/index.js` | `users {_id: U}` |
| `auth:update-profile` | `PATCH /users/me` | user, admin | `auth/index.js` | `users {_id: U}` |
| `auth:list-devices` | `GET /users/me/devices` | user, admin | `auth/index.js` | `devices {userId: U}` |
| `messages:analyze` | `POST /messages/analyze` | user, admin | `messages/index.js` | yazılan `messages` ve `analysis_results` kayıtlarında `userId: U`; son güncelleme `{messageId, userId: U}` |
| `messages:list` | `GET /messages` | user, admin | `messages/index.js` | `messages {userId: U, ...süzgeçler}` |
| `messages:read` | `GET /messages/{id}` | user, admin | `messages/index.js` | `messages {_id, userId: U}`, `analysis_results {messageId, userId: U}` |
| `messages:feedback` | `POST /messages/{id}/feedback` | user, admin | `messages/index.js` | `messages {_id, userId: U}`, `user_feedback {messageId, userId: U}` |
| `complaints:create` | `POST /complaints` | user, admin | `complaints/index.js` | `messages {_id, userId: U}`, `analysis_results {messageId, userId: U}`, `complaints {userId: U, messageId}` |
| `complaints:list` | `GET /complaints` | user, admin | `complaints/index.js` | `complaints {userId: U}` |
| `complaints:read` | `GET /complaints/{id}` | user, admin | `complaints/index.js` | `complaints {_id, userId: U}` |
| `family:create-group` | `POST /family-groups` | user, admin | `family/index.js` | `family_groups {ownerId: U}` |
| `family:read-group` | `GET /family-groups/mine` | user, admin | `family/index.js` | `family_groups {'members.userId': U}` |
| `family:invite` | `POST /family-groups/{id}/invites` | user, admin | `family/index.js` | `{_id}` okunur; U üye değilse 404, kurucu değilse 403 |
| `family:accept-invite` | `POST /family-invites/{token}/accept` | user, admin | `family/index.js` | `{'invites.token'}` okunur; U'nun e-postası davetle aynı değilse 403 |
| `family:remove-member` | `DELETE /family-groups/{id}/members/{userId}` | user, admin | `family/index.js` | `{_id}` okunur; U üye değilse 404; U kurucu ya da çıkan kişinin kendisi değilse 403 |
| `family:read-alerts` | `GET /family-alerts` (#154) | user, admin | `family/index.js` | `family_groups {'members.userId': U}` içinde U'nun `guardian` olduğu gruplar; her `protected` üye için `messages {userId: üye, 'analysis.riskLevel': 'high', createdAt: {$gt: U'nun katılma anı}}` |
| `notifications:list` | `GET /notifications` (#154) | user, admin | `notifications/index.js` | `notifications {userId: U, channel: 'in_app'}` |
| `notifications:mark-read` | `PATCH /notifications/{id}/read`, `POST /notifications/read-all` (#154) | user, admin | `notifications/index.js` | gateway yazmaz, U'yu notification servisine iletir: `{_id, userId: U, channel: 'in_app'}` · `{userId: U, channel: 'in_app', readAt: null}` |
| `notifications:read-preferences` | `GET /users/me/notification-preferences` (#154) | user, admin | `notifications/index.js` | `users {_id: U}` |
| `notifications:update-preferences` | `PUT /users/me/notification-preferences` (#154) | user, admin | `notifications/index.js` | `users {_id: U}` |
| `education:read` | `GET /education-contents`, `GET /education-contents/{slug}` | user, admin | `education/index.js` | kullanıcı verisi yok: yayımlanmış içerik (`publishedAt` dolu) |
| `stats:read` | `GET /stats/summary`, `GET /stats/weekly-by-category`, `GET /stats/top-reported-numbers`, `GET /stats/malicious-domains` | admin | `stats/index.js` | bilerek süzgeçsiz: toplu sayılar, numaralar maskeli |
| `admin:read-feedback` | `GET /admin/feedback` | admin | `admin/index.js` | bilerek süzgeçsiz: bütün kullanıcıların onay kuyruğu |
| `admin:review-feedback` | `PATCH /admin/feedback/{id}` | admin | `admin/index.js` | `{_id, status: 'pending'}`; karar veren U `reviewedBy` alanına yazılır |
| `admin:read-settings` | `GET /admin/settings` | admin | `admin/index.js` | kullanıcı verisi yok |
| `admin:update-settings` | `PUT /admin/settings` | admin | `admin/index.js` | kullanıcı verisi yok |

26 izin, 31 uç. (#154) işaretli uçlar o PR birleşene kadar sözleşmedeki örnek yanıtı döner; izin denetimleri bugün de çalışır. `admin` rolü `user` izinlerini de taşır, ama kişisel uçlarda yalnız kendi kayıtlarını görür: süzgeç role bakmaz. Aynı izinlerin kısa listesi ve `roles` seed'inin kaynağı: [`api-conventions.md`](../api-conventions.md) §4.

**İzin istemeyen uçlar.** `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` herkese açıktır (`x-role: public`). Son ikisi `userId` yerine yenileme belirtecinin SHA-256 özetiyle çalışır (`sessions {refreshTokenHash}`): 256 bitlik rastgele belirteci bilen, oturumun sahibidir.

**`userId` süzgeci denetimi (2026-12-15).** Gateway'de `users`, `devices`, `sessions`, `messages`, `analysis_results`, `complaints`, `family_groups`, `user_feedback` ve `notifications` koleksiyonlarına giden sorguların hepsi koddan tek tek okundu. Kullanıcı isteğinde çalışıp `userId` taşımayan sorgular şunlardır; hiçbiri başkasının verisini açmaz:

| Sorgu | Neden güvenli |
|---|---|
| `family_groups.findOne({_id})` ve üzerindeki davet / üye güncellemeleri | Önce `memberGroupOf` U'nun üyeliğine bakar, üye değilse 404 |
| `family_groups` `{'invites.token'}` | 256 bitlik tek kullanımlık belirteç; ayrıca e-posta eşleşmesi aranır |
| `complaints.findOneAndUpdate({_id, status: 'pending'})` (`finishSubmission`) | `_id` istekten gelmez; aynı istekte `{userId: U, messageId}` ile ayrılan kaydınkidir |
| `users.findOne({email})`, grup üyelerinin `users.findOne({_id})` sorguları | Giriş ve davet denetimi; yanıta yalnız aynı gruptaki üyelerin adı girer |
| `complaints` durum eşitleme turu (`listOpenForSync`, `applyStatusChange`, `markSynced`) | Arka plan işi, istek yok; bildirimi kaydın kendi `userId`'sine gider |

Sonuç: süzgeci eksik sorgu bulunmadı. Başkasına ait bir kimlik istendiğinde yanıt 404'tür, kaydın varlığı sızmaz.

**Testler (CI).**

- `gateway/test/contract.test.js` (f): sözleşmedeki her korumalı uç tam olarak kendi `x-permission` iznini ister; izni olmayan rol 403 alır.
- `gateway/test/roles.test.js`: api-conventions.md tablosu = sözleşmeden çıkan rol listesi.
- Sahiplik, iki kullanıcıyla: `history.test.js` (mesaj listesi, okuma, geri bildirim), `complaint-reader.test.js` (ihbarlar), `auth.test.js` (cihazlar), `modules/family.test.js` (grup dışındaki kişi), `services/notification/test/notification.test.js` (başkasının bildirimi).
