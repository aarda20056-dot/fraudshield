# Seed, tutarlılık denetimi ve CRUD kanıtı (K4-05)

`db/seed/seed.js` 22 koleksiyonu ilişkileri tutarlı veriyle doldurur. `training_samples` ve `model_versions` koleksiyonlarına dokunmaz; onları yalnız Kişi 1 aktarır (seed öncesi ve sonrası sayıları karşılaştırılır, değişirse seed hata verir).

## Çalıştırma

Depo kökünden, mongo konteyneri healthy iken (`docker compose up -d mongo`):

```bash
npm ci --workspace db/seed --workspace packages/db-models   # yalnız seed'in paketleri
npm run seed -- --reset            # tam seed (50.000 mesaj)
npm run seed:check                 # tutarlılık denetimi: "SONUÇ: 0 yetim, 0 uyumsuzluk"
```

| Bayrak | Ne yapar |
|---|---|
| `--reset` | Önce 22 koleksiyonu `deleteMany({})` ile boşaltır. `drop()` kullanılmaz: doğrulayıcılar, indeksler ve `risk_events`'in time-series ayarı yerinde kalır. |
| `--small` | Onda bir hacim: 20 kullanıcı, 6 grup, 5.000 mesaj, 150 ihbar, 100 geri bildirim. Gün aralığı yine 180 gündür. |
| `--reference-only` | Yalnız referans veri ve demo hesapları. Yalnız testlerde kullanılır; demo veritabanı tam seed ile kurulur. |
| `--quiet` | Çıktı yazmaz (testler). |

Veri varken `--reset` verilmezse seed hacim verisini ikinci kez yazmaz ve hata verir. Referans veri her koşuda upsert edilir (tekrar çalıştırılabilir).

**Süre:** Erdem'in bilgisayarında (Windows 11, Docker Desktop, `mongo:7.0`) tam seed **yaklaşık 5 sn**, `--small` 1 sn, `npm run seed:check` 13 sn. Çıktı: [`docs/evidence/mongo/05-crud/01-seed.txt`](../../docs/evidence/mongo/05-crud/01-seed.txt).

**Bağlantı:** `SEED_MONGO_URI` verilirse o kullanılır (veritabanı adı dizedeki yoldan alınır). Verilmezse `.env`'deki `MONGO_ADMIN_PASSWORD` ve `MONGO_PORT` ile `mongodb://admin:…@localhost:<port>/fraudshield?authSource=admin`. Seed 22 koleksiyona yazdığı için kök kullanıcıyla çalışır; servis kullanıcılarının hiçbiri buna yetkili değildir (bkz. `notification_rw`).

Seed, doğrulayıcıların hepsi `error` kipinde değilse başlamaz. Eski bir volume'da şemalar güncel değilse önce `bash db/evidence/03-collections.sh` çalıştırın.

## Demo hesapları

Her koşuda (`--reference-only` dahil) oluşur ya da güncellenir. Giriş bilgileri `data/demo-accounts.json` dosyasındadır ve yalnız yerel demo içindir.

| E-posta | Rol | Parola | Not |
|---|---|---|---|
| `demo.korunan@example.com` | user | `Demo1234!` | Demoda grubu kurup `protected` olur. Mesaj geçmişi vardır. |
| `demo.yakin@example.com` | user | `Demo1234!` | Daveti kabul edip `guardian` olur. |
| `demo.admin@example.com` | admin | `Demo1234!` | Geri bildirim onayları ve ayarlar. |

İlk ikisi seed'de hiçbir `family_groups` kaydının üyesi ya da davetlisi değildir; demo "aile daveti → kabul" adımıyla başlar. Faker ile üretilen kullanıcıların ortak parolası `Seed1234!`'tir.

## Ne yüklenir

**Referans veri** (`lib/reference.js`):

| Koleksiyon | Kaynak |
|---|---|
| `roles` | [`docs/api-conventions.md`](../../docs/api-conventions.md) §4 tablosu koşu anında okunur: `user` 21, `admin` 26 izin. Ayrıştırma `gateway/test/helpers.js` ile aynıdır; test `seed-dev-roles.mongosh.js` listesiyle de karşılaştırır. |
| `settings` | `risk.mediumThreshold` = 40, `risk.highThreshold` = 70 (#104'ün okuduğu anahtarlar). Var olan değer ezilmez; `--reset` ile 40/70'e döner. |
| `scam_categories` | 3 seviye, 27 düğüm. Kalıp dosyasındaki altı `categorySlug` ve `other` yapraktır (`ancestors[]` + `parentId`). |
| `scam_patterns` | [`services/ml-service/patterns/scam_patterns.json`](../../services/ml-service/patterns/scam_patterns.json), alanlar değiştirilmeden (`replaceOne`). Belge sayısı = dosyadaki kayıt sayısı (24). |
| `notification_templates` | Kişi 3'ün `services/notification/templates/notification-templates.json` dosyası (#117). Dosya ana dalda yoksa `data/notification-templates.fallback.json` (o dosyanın birebir kopyası) kullanılır; #117 birleşince kopya silinir. |
| `education_contents` | `data/education-contents.json`, 10 içerik. |
| `blacklisted_domains` | 15 alan adı, eTLD+1 (`.example` / `.test`), `source: 'seed'`, `expiresAt` ve `urlHash` yok: TTL seed kayıtlarını silmez (#105). |

**Hacim verisi** (`lib/volume.js`, `faker.seed(42)`, tarihler koşu anına göre son 180 gün):

- 200 kullanıcı (3 demo dahil), 60 aile grubu: kurucu `protected`, davetliler `guardian`; kabul edilmiş ve bekleyen davetler.
- 50.000 mesaj: %70 sms, %20 whatsapp, %10 email; %60 normal, %25 advertisement, %15 fraud. Kanala özel alanlar `deriveSenderFields()` ile türetilir.
- Her mesaj için `analysis_results` ve `risk_events`. Tetikleyiciler ml-service'in kuralıyla (normalize + kalıp dosyası) bulunur; `matchedPatternIds` gerçek `scam_patterns._id` değerleridir, kategori en ağır tetikleyicinin slug'ı ya da `other`. `riskLevel` settings eşiklerinden, malicious linkte puan en az `risk.highThreshold`.
- `daily_stats` 180 gün: `recordAnalysisStats()` ile aynı anahtarlar, toplamları `analysis_results` ile birebir.
- İhbarlar (`complaints` + `institution_complaints`, `CMP-<yıl>-<8 karakter>`), `reported_numbers` (sayaç = ihbar sayısı), bildirimler (3 olay, alıcı ve kanal kuralları `notification-contract.md` §3 ile; payload mesaj metni taşımaz), `user_feedback` (`messageText` kopyası), `devices`, `sessions`, `link_checks`, `audit_logs`.
- `complaintNo` almış her ihbarda `lastSyncedAt` vardır (açık olanlarda seed anından bir dakika önce). Durum eşitleme işi turda 100 ihbar sorar ve hiç sorulmamış olanı önce alır; alan olmasaydı seed'den sonra açılan ihbar, seed'in yüzlerce açık ihbarının arkasında dakikalarca beklerdi.
- SOAP zarfları `docs/soap-examples.md` ile aynıdır: sarmalayıcı `CreateComplaint`, ad alanı `urn:fraudshield:complaint:v1` (#93).
- `audit_logs.action` değerleri: `auth.login.success`, `auth.login.failure`, `complaints.create`, `admin.feedback.review`, `admin.settings.update`. Liste Kişi 2'nin #136'daki kararıyla kesinleşince güncellenir.
- Analiz akışı `audit_logs` yazmaz (data-model §10 kararı).

**TTL ve seed:** `link_checks` kuralda 30 dk (clean) ya da `cacheDuration` (malicious) kalır. Seed kayıtları demo boyunca TTL ile silinmesin diye 30 gün sonra dolar. `sessions` son 7 günde görülen cihazlar için açılır ve gerçek 7 günlük ömrüyle dolar.

## Tutarlılık denetimi (`check.js`)

Bir uyumsuzluk bile varsa çıkış kodu 1 olur. Denetlenenler: yetim referanslar (22 ilişki ve bildirim yükündeki üç kimlik), `messages` ↔ `analysis_results` bire bir, `reportCount` = ihbar sayısı, `daily_stats` = `analysis_results` (gün sınırı Europe/Istanbul, kanal için `messages`), her `riskLevel` kendi bandında, bütün kategori alanları `scam_categories.slug` içinde, `notifications.payload` yalnız izin verilen anahtarlarda, `scam_patterns` = kalıp dosyası, `roles` = §4 ve koleksiyon başına belge sayısı. Çıktı: [`02-seed-check.txt`](../../docs/evidence/mongo/05-crud/02-seed-check.txt).

## CRUD kanıtı

`db/evidence/crud.mongosh.js`: 39 örnek (Create 9, Read 12, Update 10, Delete 8). `users`, `messages`, `family_groups`, `complaints`, `reported_numbers` ve `settings` koleksiyonlarının her birinde dört işlem de vardır. Her örneğin başında DECISIONS §3'teki ucu yazılıdır, önce/sonra belgesi basılır. Betik yazdığı her şeyi `crud.` önekiyle işaretler ve sonda siler; seed verisini yalnız okur.

```bash
bash db/evidence/05-crud.sh docs/evidence/mongo/05-crud   # seed --reset + denetim + CRUD, kanıtı yeniler
SKIP_SEED=1 bash db/evidence/05-crud.sh                  # seed'i atla, çıktı geçici klasöre
```

## Testler

```bash
npm test -w db/seed                                                   # veritabanısız testler
TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w db/seed
```

Mongo testi geçici bir veritabanına init betiğinin şemalarını kurar, `--reference-only`'yi iki kez, ardından `--reset --small`'u çalıştırır, `check.js`'in 0 uyumsuzluk verdiğini ve Kişi 1 koleksiyonlarının değişmediğini denetler, sonra veritabanını siler.

## `notification_rw` yetkisi (#117)

Şablonları artık seed yazdığı için `notification_rw` geniş `readWrite` yerine `fs_notification` özel rolündedir (`db/init/00-users.js`): `notifications` üzerinde find, insert, update ve createIndex; `notification_templates`, `family_groups`, `users` üzerinde yalnız find (`notification-contract.md` §8.1). `services/notification/scripts/load-templates.js` bu yüzden seed kullanıcısıyla (admin bağlantı dizesiyle) çalıştırılmalıdır. Var olan volume'a rolü getirmek için `00-users.js` admin olarak yeniden çalıştırılır (parolalar `.env`'den gelir); deneme çıktısı: [`04-notification-rw.txt`](../../docs/evidence/mongo/05-crud/04-notification-rw.txt).
