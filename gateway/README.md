# Dolandırıcılık Kalkanı: gateway (`gateway/`)

Express 5 ile yazılmış API gateway (port `8080`). Sözleşmesi [`contracts/openapi/gateway.yaml`](../contracts/openapi/gateway.yaml), kuralları [`docs/api-conventions.md`](../docs/api-conventions.md). Aşama 1'de (K2-03) 35 operasyonun hepsi sözleşmedeki örnek yanıtı döner; hiçbir uç başka servisi ya da veritabanını çağırmaz. MongoDB yalnız izinleri (`roles` koleksiyonu) okumak ve `/health` için kullanılır.

## Gereksinimler

- Node.js 24 ve üstü. Bağımlılıklar depo kökünden kurulur (npm workspaces): kökte `npm ci`.
- Kökteki `.env` içinde `JWT_SECRET` (en az 32 karakter). Üretmek için: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`

## Çalıştırma

```bash
# depo kökünde
npm ci
npm run dev -w gateway        # kökteki .env dosyasını okur, dosya değişince yeniden başlar
npm run start -w gateway      # .env okumaz; değişkenler ortamdan gelir (konteynerdeki komut)
docker compose up -d --build gateway   # imaj depo kökünden gateway/Dockerfile ile derlenir
```

- Swagger UI: http://localhost:8080/api/v1/docs, sağlık ucu: http://localhost:8080/health
- `MONGO_URI` verilmezse (yalnız geliştirmede) izinler sözleşmedeki `x-role` ve `x-permission` değerlerinden türetilir; kullanıcılar ve oturumlar bellekte tutulur, süreç kapanınca silinir. Verildiğinde `roles` koleksiyonundan okunur; Kişi 4'ün seed'i gelene kadar kayıtlar elle eklenir:

  ```bash
  mongosh "<MONGO_URI>" gateway/scripts/seed-dev-roles.mongosh.js
  ```

- MongoDB'ye ulaşılamazsa ya da yanıt vermezse gateway açık kalır ve istekler asılı kalmaz: `/health` yanıtında `services.mongo` `down` olur, korumalı uçlar en geç 3 sn içinde 503 `SERVICE_UNAVAILABLE` döner.

## Ortam değişkenleri

Yalnız `src/config/index.js` içinde okunur ve zod ile doğrulanır.

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8080` | Dinlenen port |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `JWT_SECRET` | – | Erişim belirteci imza anahtarı (HS256); her kipte zorunlu, en az 32 karakter |
| `MONGO_URI` | – | `production` kipinde zorunlu; compose `MONGO_URI_GATEWAY` değerini verir |
| `MODEL_BACKEND` | `stub` | `real` \| `stub`; `/health` yanıtında `modes.modelBackend` |
| `SAFE_BROWSING_MODE` | `mock` | `live` \| `mock`; link-check bağlanınca kullanılacak |
| `COMPLAINT_SOAP_URL` | – (compose: `http://complaint-soap:8001`) | Kurum ihbar servisi; SOAP ucu bunun `/complaint` yolu. Yoksa SOAP istemcisi ve durum eşitleme kapalı |
| `NOTIFICATION_URL` | `http://notification:3002` | Dahili bildirim servisi; aile daveti `FAMILY_INVITE` olayını buraya iletir (2 sn zaman aşımı) |
| `CORS_ORIGIN` | `http://localhost:5173` | Tarayıcıdan erişebilen tek köken; `http(s)://host[:port]` biçiminde, sonda `/` ya da yol olmadan |
| `LOG_LEVEL` | `info` | pino düzeyi (testte `silent`) |
| `OPENAPI_PATH` | depodaki `gateway.yaml` | Swagger UI'ın okuduğu sözleşme dosyası |

## Kurum ihbar servisi: SOAP istemcisi ve durum eşitleme (K3-08)

- **İstemci** [`src/clients/complaintSoapClient.js`](src/clients/complaintSoapClient.js): `contracts/wsdl/complaint.wsdl`'den `soap` paketiyle üretilir, gerçek HTTP ile `COMPLAINT_SOAP_URL/complaint`'e gider. `createComplaint(data, {requestId})` ve `getComplaintStatus(complaintNo, {requestId})` sonuçla birlikte o çağrının ham zarflarını `rawSoapEnvelope {request, response}` olarak döner. Her çağrı 5 sn ile sınırlıdır ve `requestId` `X-Request-Id` başlığıyla gider (complaint-soap logunda aynı değer görünür).
- **Hatalar** (hepsinde `rawSoapEnvelope`): `ComplaintFaultError` (`faultCode`: `INVALID_REQUEST` · `COMPLAINT_NOT_FOUND` · `INTERNAL_ERROR`), `ComplaintServiceUnavailableError` (bağlantı yok ya da SOAP olmayan HTTP yanıtı), `ComplaintTimeoutError` (5 sn).
- **Tembel kurulum:** istemci ilk çağrıda kurulur, başarısız kurulum saklanmaz; complaint-soap gateway'den sonra açılırsa yeniden başlatmadan bağlanılır. Modüllere `deps.complaintSoapClient` olarak gelir (`COMPLAINT_SOAP_URL` yoksa `null`).
- **Durum eşitleme** [`src/jobs/complaintStatusSync.js`](src/jobs/complaintStatusSync.js): 60 sn'de bir `received` ve `in_review` ihbarlar için `GetComplaintStatus`; değişimde `status`, `statusHistory[]` satırı (`note: GetComplaintStatus: <DURUM>`) ve ihbar sahibine `COMPLAINT_STATUS_CHANGED`. Tur kendi `requestId`'siyle iki çağrıyı da işaretler; önceki tur bitmeden yenisi başlamaz; kuruma ulaşılamayan turda kayıt `failed` yapılmaz, yalnızca loglanır; bildirim hatası eşitlemeyi durdurmaz. Yalnız `MONGO_URI` varken çalışır.

## Geliştirme belirteci

Gerçek giriş Aşama 2'de gelir. O zamana kadar belirteç betikle üretilir (15 dakika geçerli, `NODE_ENV=production` iken çalışmaz):

```bash
npm run token:dev -w gateway -- --role user     # ya da --role admin
curl -H "Authorization: Bearer <belirteç>" http://localhost:8080/api/v1/users/me
```

`user` belirteciyle `GET /api/v1/stats/summary` 403 `FORBIDDEN`, belirteçsiz istek 401 `UNAUTHORIZED` döner.

## Test ve lint

```bash
npm test -w gateway           # node:test + supertest; veritabanı ve ağ gerekmez
npm run lint -w gateway       # ESLint
```

`test/contract.test.js` sözleşmedeki her operasyonu dener: yol var mı, yanıt şemaya uyuyor mu, dönen gövde sözleşmedeki örnekle aynı mı, liste zarfı, 401, 403, izin adı ve geçersiz yol parametresi. Test çıktısının başındaki "response validation coverage" satırları kapsamı sayıyla yazar: 35 operasyonun 33'ü şemaya karşı doğrulanır, 2'si gövdesiz 204 döner. auth modülü gerçek veriyle çalıştığı için sözleşme testi onun gövdesini örnekle karşılaştırmaz; her istekten önce `test/fixtures.js` ile kayıtları hazırlar. `TEST_MONGO_URI` verilirse auth testleri bellek içi depoya ek olarak gerçek MongoDB'de, Kişi 4'ün doğrulayıcılarıyla da koşar: `TEST_MONGO_URI=mongodb://<kullanıcı>:<parola>@localhost:27017/fraudshield_test?authSource=admin npm test -w gateway`. `test/server.test.js` `src/server.js` dosyasını ayrı bir süreç olarak boş bir portta başlatır. Modüle özel testler `test/modules/` altındadır.

## Klasör yapısı

```
gateway/
  Dockerfile            derleme bağlamı depo köküdür
  scripts/              dev-token.js, seed-dev-roles.mongosh.js
  src/
    server.js           gerçek bağımlılıkları kurar ve dinler
    app.js              createApp(...): Express uygulaması, port açmaz (testler bunu kullanır)
    config/             ortam değişkenleri
    middleware/         requestId, authenticate, requirePermission, validate, errorHandler
    lib/                hata sınıfı, sayfalama, ortak zod şemaları, roles deposu, belirteçler, writeAuditLog
    data/               mongoStore.js ve aynı arayüzlü memoryStore.js (users, sessions, devices, audit_logs)
    routes/health.js    kökteki GET /health
    clients/            gRPC, link-check, notification ve SOAP istemcileri (sonraki kartlar)
    modules/
      index.js          modül kaydı (tek yer)
      <ad>/             index.js (yollar), handlers.js, schemas.js, mocks/<operationId>.json (auth'ta yok)
  test/                 ortak testler, helpers.js ve modules/<ad>.test.js
```

Modül sahipleri: `auth`, `messages`, `complaints` Kişi 2; `family`, `notifications` Kişi 3; `stats`, `education`, `admin` Kişi 4. Bir modüle uç ekleme adımları: [`docs/api-conventions.md`](../docs/api-conventions.md) §12.
