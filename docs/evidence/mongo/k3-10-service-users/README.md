# Servis DB kullanıcıları (K3-10)

Üretim: `bash services/complaint-soap/scripts/evidence-db-users.sh docs/evidence/mongo/k3-10-service-users` (depo kökünden, yığın ayaktayken; parolalar `.env`'den okunur, dosyalara yazılmaz). Betik veri değiştirmez: yazma yetkisi hiçbir belgeyle eşleşmeyen `updateOne` ve `deleteOne` ile, ikisi ayrı ayrı sınanır. `insert` denenmez (belge yazardı); yetkisi `02-roles-privileges.txt`'deki ayrıcalık listesinden okunur.

| Dosya | İçerik |
|---|---|
| `01-compose-users.txt` | Çalışan konteynerlerin `MONGO_URI` değerindeki kullanıcı (parola maskeli) |
| `02-roles-privileges.txt` | Her kullanıcının kendi bağlantısıyla `connectionStatus` rolleri ve ayrıcalıkları |
| `03-write-probes.txt` | Koleksiyon başına yazma denemesi, beklenenle karşılaştırma |

## Sonuç (2026-12-16; 2026-12-27'de yeniden koşuldu, aynı)

- **Bağlantı kullanıcıları doğru:** complaint-soap `complaint_soap_rw`, notification `notification_rw`, gateway `gateway_rw` ile bağlanıyor.
- **Yetki dışı yazma reddediliyor.** Her kullanıcının tek bir özel rolü var (`fs_<servis>`), yerleşik `readWrite` kalmadı; üç blokta da sonuç "hepsi beklendiği gibi" (`03-write-probes.txt`).
  - `complaint_soap_rw` yalnız `institution_complaints`'e erişiyor; `complaints`, `notifications`, `messages` ve `users` üzerinde update ve remove reddediliyor, ayrıcalık listesinde de yoklar.
  - `gateway_rw` `notifications`'ta yalnız `find` yetkisine sahip, `institution_complaints`'e hiç erişemiyor.
  - `notification_rw` yalnız `notifications`'a yazıyor; `users`, `family_groups` ve `notification_templates` üzerinde yalnız `find` var.
- Beklenen değerler [`docs/nosql/authz.md`](../../../nosql/authz.md) §2'deki matristen alındı. Roller çalışan veritabanına `bash db/apply-users.sh` ile uygulandı (K4-11, #168; veri silinmez).

## Önceki koşu (2026-12-14)

O gün üç kullanıcı da yerleşik `readWrite` rolündeydi ve yetki dışı yazma reddedilmiyordu (#159). Betik o zaman update ile remove'u tek deneme sayıyordu. Yeni roller update verip remove vermediği için bu yöntem izinli koleksiyonları da "izin yok" gösteriyordu; yalnız update'e açık kalmış bir koleksiyonu da yakalayamazdı. Bu yüzden iki işlem ayrıldı.

Klasör adı Kişi 4'ün numaralı klasörleriyle (`NN-<kart>`) çakışmasın diye kart kimliğiyle verildi. K4-11'in kendi yetki kanıtı `../11-authz/` altına gelecek; bu klasör yalnız K3-10'un "servisler kendi kullanıcısıyla bağlanıyor mu" sorusunu yanıtlar.
