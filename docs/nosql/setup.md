# MongoDB kurulumu (K4-01)

**Sürüm ve topoloji.** `mongo:7.0`, tek düğüm (standalone), veritabanı `fraudshield`, auth açık. Hocanın cevabına göre "veri kümeleme" aggregation pipeline demektir; cluster ya da replica set kurulmaz. Çok belgeli transaction kullanılmaz, her yazma tek belgelik atomik işlemdir. 7.0'da kalınır: MongoDB 8.0 sunucu tarafı JavaScript'i (`$function`, `$accumulator`, `$where`) kullanımdan kaldırılmış (deprecated) olarak işaretledi; K4-07'nin UDF kanıtı bu operatörlere dayanır. Kaynak: [8.0 compatibility](https://www.mongodb.com/docs/current/release-notes/8.0-compatibility/), [Server-side JavaScript](https://www.mongodb.com/docs/v8.0/core/server-side-javascript/).

**Çalıştırma** (depo kökünden; kök `docker-compose.yml` gelene kadar):

```bash
cp .env.example .env
# MONGO_*_PASSWORD satırlarını rastgele doldur (ya da elle yaz):
for v in ADMIN GATEWAY LINK_CHECK NOTIFICATION COMPLAINT_SOAP ML_SERVICE ANALYST; do
  sed -i "s|^MONGO_${v}_PASSWORD=$|MONGO_${v}_PASSWORD=$(openssl rand -hex 16)|" .env; done
docker compose --env-file .env -f db/docker-compose.mongo.yml up -d mongo
docker compose --env-file .env -f db/docker-compose.mongo.yml ps   # STATUS: healthy
bash db/evidence/01-setup.sh               # kanıtlar: docs/evidence/mongo/01-setup/
```

Kök `docker-compose.yml` (Kişi 2) geldiğinde blok `include: [db/docker-compose.mongo.yml]` ile alınır ve komut `docker compose up -d mongo` olur.

**Sıfırlama.** `db/init/` altındaki betikler yalnızca `mongo_data` volume'u boşken çalışır. Init betiği ya da parola değişince: `docker compose ... down -v` ve tekrar `up -d`. `down -v` tüm veriyi siler.

**Kullanıcılar** (`db/init/00-users.js`, parolalar `.env`'den):

| Kullanıcı | Veritabanı | Rol (geçici, K4-11'de daraltılacak) |
|---|---|---|
| admin | admin | root (entrypoint açar) |
| gateway_rw, link_check_rw, notification_rw, complaint_soap_rw, ml_service | fraudshield | readWrite |
| analyst_ro | fraudshield | read |

**Bağlantı dizeleri.** Servisler compose ağında `MONGO_URI_<SERVİS>` değişkenini kullanır: `mongodb://<kullanıcı>:<parola>@mongo:27017/fraudshield?authSource=fraudshield`. Makineden (mongosh/Compass) aynı dizede `mongo` yerine `localhost` yazılır. Port yalnızca `127.0.0.1`'e açıktır. Admin için: `mongodb://admin:<parola>@localhost:27017/?authSource=admin`.
