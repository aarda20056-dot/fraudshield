# Servis DB kullanıcıları (K3-10)

Üretim: `bash services/complaint-soap/scripts/evidence-db-users.sh docs/evidence/mongo/k3-10-service-users` (depo kökünden, yığın ayaktayken; parolalar `.env`'den okunur, dosyalara yazılmaz). Betik veri değiştirmez: yazma yetkisi hiçbir belgeyle eşleşmeyen `updateOne` + `deleteOne` ile sınanır.

| Dosya | İçerik |
|---|---|
| `01-compose-users.txt` | Çalışan konteynerlerin `MONGO_URI` değerindeki kullanıcı (parola maskeli) |
| `02-roles-privileges.txt` | Her kullanıcının kendi bağlantısıyla `connectionStatus` rolleri ve ayrıcalıkları |
| `03-write-probes.txt` | Koleksiyon başına yazma denemesi, beklenenle karşılaştırma |

## Sonuç (2026-12-14)

- **Bağlantı kullanıcıları doğru:** complaint-soap `complaint_soap_rw`, notification `notification_rw`, gateway `gateway_rw` ile bağlanıyor.
- **Yetki dışı yazma henüz reddedilmiyor.** Üç kullanıcı da çalışan veritabanında yerleşik `readWrite` rolünde; `complaint_soap_rw` `institution_complaints` dışına, `gateway_rw` `notifications`'a yazabiliyor (`03-write-probes.txt`'deki AYKIRI satırlar). Kartın teslim ölçütündeki "yetki dışı yazma mongosh'ta reddediliyor" maddesi bu yüzden açık.
  - `complaint_soap_rw` ve `gateway_rw` için depodaki `db/init/00-users.js` de `readWrite` veriyor; en az yetkiye inilmesi K4-11'e bırakılmış (betiğin başındaki not). Rol değişikliği Kişi 4'ün alanı.
  - `notification_rw` için depo `fs_notification` özel rolünü veriyor (#117), ama çalışan veritabanında rol `readWrite`. Init betiği yalnız boş veri klasöründe çalıştığı için bu yığının veritabanı eski rolle kalmış; `db/init/00-users.js` admin olarak yeniden çalıştırılınca düzelir (bkz. `../05-crud/04-notification-rw.txt`: aynı işlem 2026-12-12 tarihinde başka bir ortamda yapılmış).
- Rol kısıtları geldiğinde aynı betik yeniden koşulur; beklenen sonuç her blokta "hepsi beklendiği gibi".

Klasör adı Kişi 4'ün numaralı klasörleriyle (`NN-<kart>`) çakışmasın diye kart kimliğiyle verildi. K4-11'in kendi yetki kanıtı `../11-authz/` altına gelecek; bu klasör yalnız K3-10'un "servisler kendi kullanıcısıyla bağlanıyor mu" sorusunu yanıtlar.
