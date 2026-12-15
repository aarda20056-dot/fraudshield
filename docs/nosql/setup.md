# MongoDB kurulumu (K4-01)

**Sürüm ve topoloji.** `mongo:7.0`, tek düğüm (standalone), veritabanı `fraudshield`, auth açık. Hocanın cevabına göre "veri kümeleme" aggregation pipeline demektir; cluster ya da replica set kurulmaz. Çok belgeli transaction kullanılmaz, her yazma tek belgelik atomik işlemdir. 7.0'da kalınır: MongoDB 8.0 sunucu tarafı JavaScript'i (`$function`, `$accumulator`, `$where`) kullanımdan kaldırılmış (deprecated) olarak işaretledi; K4-07'nin UDF kanıtı bu operatörlere dayanır. Kaynak: [8.0 compatibility](https://www.mongodb.com/docs/current/release-notes/8.0-compatibility/), [Server-side JavaScript](https://www.mongodb.com/docs/v8.0/core/server-side-javascript/).

**Çalıştırma** (depo kökünden; mongo bloğu kök `docker-compose.yml` içine `include` ile alınır):

```bash
cp .env.example .env
# MONGO_*_PASSWORD satırlarını rastgele doldur (ya da elle yaz; boş kalırsa compose başlamaz):
for v in ADMIN GATEWAY LINK_CHECK NOTIFICATION COMPLAINT_SOAP ML_SERVICE ANALYST; do
  sed -i "s|^MONGO_${v}_PASSWORD=$|MONGO_${v}_PASSWORD=$(openssl rand -hex 16)|" .env; done
docker compose up -d mongo
docker compose ps mongo                    # STATUS: healthy
bash db/evidence/01-setup.sh               # kendi denemen: çıktılar geçici klasöre yazılır
```

- macOS'ta `sed -i` yerine `sed -i ''` yazın. Windows'ta komutları Git Bash ya da WSL içinde çalıştırın.
- Kök compose kullanılmadan yalnız mongo kaldırmak için: `docker compose --env-file .env -f db/docker-compose.mongo.yml up -d mongo` (`--env-file .env` şart, yoksa compose `.env`'i `db/` altında arar ve parola hatası verir).
- `01-setup.sh` çıktıyı varsayılan olarak geçici bir klasöre (`${TMPDIR:-/tmp}/fraudshield-evidence/01-setup`) yazar, böylece depodaki kanıt dosyaları değişmez. Depodaki kanıtı bilerek yenilemek için klasörü argüman olarak verin: `bash db/evidence/01-setup.sh docs/evidence/mongo/01-setup`.

**Sıfırlama.** `db/init/` altındaki betikler yalnızca `mongo_data` volume'u boşken çalışır. Init betiği ya da parola değişince: `docker compose ... down -v` ve tekrar `up -d`. `down -v` tüm veriyi siler. Veriyi silmeden: kullanıcı ve roller için `bash db/apply-users.sh` (aşağıda), şemalar için `bash db/evidence/03-collections.sh` (K4-03).

**Kullanıcılar** (`db/init/00-users.js`, parolalar `.env`'den):

| Kullanıcı | Veritabanı | Rol (K4-11, `db/init/03-roles.js`) |
|---|---|---|
| admin | admin | root (entrypoint açar) |
| gateway_rw | fraudshield | fs_gateway |
| link_check_rw | fraudshield | fs_link_check |
| notification_rw | fraudshield | fs_notification |
| complaint_soap_rw | fraudshield | fs_complaint_soap |
| ml_service | fraudshield | fs_ml_service |
| analyst_ro | fraudshield | fs_analyst (`users` yerine maskeli `v_users_masked` görünümü) |

Her servis yalnız kendi koleksiyonlarına erişir; matris ve gerekçeler: [`authz.md`](authz.md). `00-users.js` kullanıcıları rolsüz açar, rolü `03-roles.js` verir.

**Eski volume'da roller nasıl güncellenir (#159).** `00-users.js` ya da `03-roles.js` sonradan değiştiyse bu değişiklik eski volume'a kendiliğinden ulaşmaz. Veriyi silmeden depodaki hâle getirmek için, mongo konteyneri çalışırken depo kökünden:

```bash
bash db/apply-users.sh --check   # yalnız kullanıcı → rol listesi, hiçbir şey değiştirmez
bash db/apply-users.sh           # 00-users.js ve 03-roles.js'i admin olarak yeniden çalıştırır; önce/sonra listesini yazar
```

Betik konteynerin içinde ve konteynerin kendi ortam değişkenleriyle çalışır; `.env` okumaz, parola yazmaz. Tekrar çalıştırılabilir: var olan kullanıcıda parolayı (konteynerin ortamındaki değerle) yeniden yazar; 03-roles.js özel rolleri günceller, fazla rolleri kaldırır. `.env`'de bir parolayı değiştirdiyseniz önce `docker compose up -d mongo` ile konteyneri yeniden oluşturun. Örnek çıktı ve `notification_rw` yetki denemesi: [`../evidence/mongo/k4-apply-users/`](../evidence/mongo/k4-apply-users/).

**Bağlantı dizeleri.** Servisler compose ağında `MONGO_URI_<SERVİS>` değişkenini kullanır: `mongodb://<kullanıcı>:<parola>@mongo:27017/fraudshield?authSource=fraudshield`. Makineden (mongosh/Compass) aynı dizede `mongo` yerine `localhost` yazılır. Port yalnızca `127.0.0.1`'e açıktır. Admin için: `mongodb://admin:<parola>@localhost:27017/?authSource=admin`.

**Makinede yerel MongoDB varsa.** Bilgisayarında servis olarak MongoDB kurulu olanlarda 27017 doludur: `up` "ports are not available" hatası verir, konteyner kapalıyken `localhost:27017` dizesi de yerel sunucuya gidip parola doğru olsa bile `Authentication failed` döner. `.env` içinde `MONGO_PORT` değerini değiştirin (ör. `MONGO_PORT=27018`) ve Compass/mongosh dizesinde de bu portu yazın: `mongodb://gateway_rw:<parola>@localhost:27018/fraudshield?authSource=fraudshield`. Servislerin `MONGO_URI_*` dizeleri değişmez, çünkü onlar compose ağı içinde `mongo:27017` kullanır. (Kanıt betiği konteynerin içinden bağlandığı için bu ayardan etkilenmez.)

## Koleksiyonlar ve şema doğrulama (K4-03)

`db/init/01-collections.js`, 24 koleksiyonu açar: 23'ü `$jsonSchema` doğrulayıcılı collection (`validationLevel: strict`, `validationAction: error`), 1'i time-series (`risk_events`). Upsert'lerin dayandığı benzersiz indeksleri ve TTL indekslerini (`sessions.expiresAt`, `link_checks.expiresAt`) de kurar. Alan listeleri ve enum'lar [`data-model.md`](data-model.md) ve [`../enums.md`](../enums.md) ile birebir aynıdır. Kurala uymayan belge `121 DocumentValidationFailure` ile reddedilir.

- **Var olan veritabanı.** Volume'u K4-03'ten önce oluşmuş olanlarda init betiği çalışmaz. Veriyi silmeden şemaları getirmek için `bash db/evidence/03-collections.sh` yeterli: betik koleksiyon yoksa açar, varsa `collMod` ile doğrulayıcıyı günceller. Tekrar çalıştırılabilir.
- **Kanıt.** `bash db/evidence/03-collections.sh` dört çıktı üretir: uygulama, sayım (23 + 1 = 24; `system.*` ve view hariç), doğrulayıcı testi (her koleksiyona 1 geçerli + 1 geçersiz belge, sözlük dışı değerler, örnek belgelerin tamamı, TTL silmesi) ve dokuz modelleme biçimi (doğrulayıcılı koleksiyonlarda). Depodaki kanıt: [`../evidence/mongo/03-collections/`](../evidence/mongo/03-collections/).
- **Neden `additionalProperties: false` yok.** Mongoose belgeye `__v`, alt belge dizilerine `_id` ekler ve yeni sürümler alan ekleyebilir. Zorunlu alanlar `required`, değerler `enum`/`pattern`/`minimum`/`maximum` ile korunur. Yalnız `daily_stats.hourly` kapalıdır: saat anahtarı `00`-`23` dışında olamaz.
- **Sayılar ve tarihler.** Sayılar `bsonType: 'number'` (int, long, double hepsi geçer). Tarihler `date` tipindedir; metin tarih reddedilir, çünkü TTL ve hafta gruplaması yalnız `date` ile çalışır.
- **`risk_events` doğrulayıcısız.** MongoDB 7.0 time-series koleksiyonuna doğrulayıcı vermeye izin vermez (`'timeseries' is not allowed with 'validator'`). Sunucu `ts` alanını yine zorunlu tutar ve tarih olmayan `ts`'yi reddeder. `meta` alanlarının sözlük denetimi yazan tarafta (gateway, `packages/db-models`) yapılır.

## Performans indeksleri (K4-10)

`db/init/02-indexes.js`, 01-collections.js'ten sonra 10 performans indeksi kurar (ESR bileşik, Türkçe text, multikey, kapsayan, benzersiz + partial). Var olan bir volume'a getirmek ve ölçümü tekrarlamak için `bash db/evidence/10-performance.sh` (önce 02-indexes.js'i uygular, sonra hideIndex/unhideIndex ile önce/sonra ölçer; veriyi değiştirmez). Sonuçlar: [`performance.md`](performance.md). Ölçüm geçici bir kopyada yapılır; `fraudshield` verisi, profiler kayıtları ve ayarları değişmez (`bash db/evidence/performance-safety.sh` bunu hata senaryosuyla birlikte sınar).

## Seed (K4-05)

Şemalar kurulduktan sonra demo verisi tek komutla yüklenir: `npm run seed -- --reset` (tam hacim, yaklaşık 5 sn), ardından `npm run seed:check`. Bayraklar, demo hesapları ve ayrıntılar: [`../../db/seed/README.md`](../../db/seed/README.md).

Var olan bir volume'da `notification_rw` kullanıcısının dar yetkisini (`fs_notification`) almak için `bash db/apply-users.sh` çalıştırılır (yukarıda "Eski volume'da roller nasıl güncellenir").
