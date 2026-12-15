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
- **Canlı veritabanı kanıtı:** `bash db/evidence/11-authz.sh docs/evidence/mongo/11-authz` (`authz-test.mongosh.js`): 13 red + 9 izin senaryosu (kod 13), `db.getUsers()`, `db.getRole('fs_gateway', {showPrivileges: true})`, `connectionStatus`. Denemeler veri değiştirmez. Çıktı: [`01-authz-test.txt`](../evidence/mongo/11-authz/01-authz-test.txt).
- **Servisler dar yetkiyle:** CI'daki `stack (compose up)` işi init betikleriyle (03-roles.js dahil) açılan veritabanında bütün servisleri başlatır ve analiz, bildirim, link-check ve SOAP duman testlerini koşar.
