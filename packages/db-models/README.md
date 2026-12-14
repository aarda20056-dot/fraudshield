# @fraudshield/db-models (K4-04)

Node servislerinin ortak MongoDB katmanı: 24 koleksiyonun Mongoose modelleri, gömülü alt şemalar, `enums.js` (sabit değerlerin tek kaynağı) ve `recordAnalysisStats()` yardımcısı. Sahibi Kişi 4.

| Kim kullanır | Nasıl |
|---|---|
| gateway (Kişi 2, Kişi 3) | modeller, `recordAnalysisStats()`, `enums` |
| link-check (Kişi 2), notification (Kişi 3) | modeller ya da yalnız `enums` |
| seed (K4-05), stats pipeline'ları (K4-06) | modeller, `enums` |
| complaint-soap | **kullanmaz**: kurum benzetimi kendi veri katmanıyla yazar (`decisions.md` §13.7, #95) |
| ml-service (Python) | kullanmaz |

Koleksiyonlar, doğrulayıcılar ve indeksler bu paketten değil `db/init/01-collections.js`'ten gelir. Paket hiçbir koleksiyon ya da indeks açmaz (`autoCreate: false`, `autoIndex: false`); açarsa `risk_events` time-series yerine normal koleksiyon olarak kurulabilirdi.

## Servise bağlama

Kök `package.json` bu klasörü zaten bir npm workspace olarak tanır. Servisin `package.json` dosyasına bağımlılık eklenir ve kökten `npm install` çalıştırılır (indirilen: mongoose ve sürücüsü, yaklaşık 10 MB):

```json
"dependencies": { "@fraudshield/db-models": "0.1.0" }
```

Docker imajında paket de kopyalanmalı (gateway `Dockerfile` örneği, Kişi 2):

```dockerfile
COPY packages/db-models/package.json packages/db-models/
RUN npm ci --workspace gateway --workspace packages/db-models --omit=dev --ignore-scripts
COPY packages/db-models packages/db-models
```

## Kullanım

```js
// ESM (gateway, link-check, notification "type": "module")
import { connect, models, recordAnalysisStats, enums } from '@fraudshield/db-models';
// CommonJS / mongosh: const { connect, models } = require('@fraudshield/db-models');

await connect(process.env.MONGO_URI, { logger, appName: 'gateway' }); // bağlantı/kopma loglanır

const sms = await models.SmsMessage.create({ userId, sender: '+905550000123', text, analysis, links });
// sms.channel === 'sms', sms.senderKind === 'phone', sms.countryCode === 'TR' (sender'dan türetildi)

const history = await models.Message.find({ userId })
  .select('channel sender analysis createdAt')
  .sort({ createdAt: -1 }).limit(20).lean();
```

### Modeller

`User`, `Role`, `FamilyGroup`, `Device`, `Session`, `Message` (+ `SmsMessage`, `WhatsappMessage`, `EmailMessage`), `AnalysisResult`, `LinkCheck`, `ScamCategory`, `ScamPattern`, `ReportedNumber`, `BlacklistedDomain`, `Complaint`, `InstitutionComplaint`, `Notification`, `NotificationTemplate`, `UserFeedback`, `TrainingSample`, `ModelVersion`, `DailyStat`, `RiskEvent`, `AuditLog`, `EducationContent`, `Setting`.

Gömülü alt şemalar (`subschemas`, hepsi `_id: false`): `AnalysisSummary`, `Link`, `Member`, `Invite`, `Preferences`, `StatusEntry`, `Step`, `Trigger`, `SoapEnvelope`.

**Polimorfik `messages`:** discriminator anahtarı `channel`. `models.Message.find()` üç kanalı birlikte döndürür ve her belge kendi alt modelinin örneğidir; `models.SmsMessage.find()` yalnız sms'leri getirir (süzgeç kendiliğinden eklenir). Kanala özel alanlar kaydetmeden önce `sender`'dan türetilir:

| Kanal | Alan |
|---|---|
| sms | `senderKind` (`phone` · `alphanumeric`), phone ise `countryCode` |
| whatsapp | `countryCode` |
| email | `senderDomain` (küçük harf), isteğe bağlı `subject` |

Yalnız `+` ile başlayan numaranın ülkesi çözülür; çözülemezse `countryCode` hiç yazılmaz (doğrulayıcı `null` kabul etmez). Resmî sürücüyle yazan kod aynı kuralı `deriveSenderFields(channel, sender)` ile uygular.

## `recordAnalysisStats()`

```js
recordAnalysisStats(
  { label, riskLevel, riskScore, channel, category, at },
  { db }, // isteğe bağlı: resmî mongodb sürücüsünün Db nesnesi; verilmezse connect() bağlantısı
) // → Promise<{ day: 'YYYY-MM-DD', hour: 'HH' }>
```

| Alan | Değer |
|---|---|
| `label` | `normal` · `advertisement` · `fraud` |
| `riskLevel` | `low` · `medium` · `high`. **Burada hesaplanmaz**, gateway settings eşikleriyle hesaplayıp verir |
| `riskScore` | 0-100 |
| `channel` | `sms` · `whatsapp` · `email` |
| `category` | en yüksek ağırlıklı tetikleyicinin `categorySlug` değeri; verilmezse ya da `null` ise `other` |
| `at` | analiz anı; `messages.createdAt` ile aynı değer verilmeli. Verilmezse şimdi |

Ne yapar:

1. `daily_stats` içinde günün belgesine `$inc` ile upsert: `totals.count`, `totals.riskScoreSum`, `totals.label.<label>`, `totals.riskLevel.<riskLevel>`, `totals.channel.<channel>`, `hourly.<HH>.count`, `hourly.<HH>.fraud`. Gün ve saat `Europe/Istanbul`'a göredir (`2026-12-09T21:30Z` → `_id: '2026-12-10'`, `hourly['00']`).
2. `risk_events`'e bir olay ekler: `{ ts: at, meta: { label, riskLevel, channel, category }, riskScore }`.

`risk_events` time-series olduğu için sunucu doğrulayıcısı yoktur; girdi burada denetlenir ve geçersizse veritabanına gitmeden `TypeError` atılır. İki yazma tek transaction değildir (tek düğümlü kurulumda transaction yok); ikincisi hata verirse çağıran loglar.

Gateway messages modülünde (`persist` adımı, K2-08 #110) resmî sürücüyle bağlanan kod için:

```js
import { createStatsRecorder } from '@fraudshield/db-models';
const analyze = createAnalyzer({ /* ... */ recordAnalysisStats: createStatsRecorder(mongo.client.db()) });
```

## Stats pipeline'ları (`@fraudshield/db-models/pipelines`, K4-06)

Dört stats ucunun pipeline üreticileri saf fonksiyonlardır (mongoose'a bağımlı değil; mongosh betikleri de `require` ile alır). Her biri `{weeks, limit, now}` alır ve **tek belge** döndüren bir pipeline verir; o belge REST yanıt gövdesidir.

```js
const { STATS, normalizeParams } = require('@fraudshield/db-models/pipelines');
const { collection, build } = STATS.summary; // summary · weekly-by-category · top-reported-numbers · malicious-domains
const [body] = await db.collection(collection).aggregate(build(normalizeParams(req.query))).toArray();
```

`normalizeParams()` geçersiz `weeks` (1-26) ya da `limit` (1-50) için `RangeError` atar. Ayrıntı ve kanıt: `docs/nosql/aggregation.md`, grafik eşlemesi: `docs/nosql/stats-mapping.md`.

## Kurallar

- **`.lean()`:** yalnız okunan ve yanıta giden sorgularda `.lean()` kullanın (geçmiş listesi, stats, admin listeleri). Düz nesne döner, Mongoose belge nesnesi kurulmaz, hızlıdır. Belgeyi değiştirip `save()` edecekseniz `.lean()` kullanmayın.
- **`.select()`:** listelerde yalnız gereken alanları isteyin (`.select('channel sender analysis createdAt')`). `users.passwordHash` varsayılan olarak gelmez; giriş kodu `.select('+passwordHash')` ile ister. Kullanıcıyı yanıta koyarken `user.toSafeJSON()` kullanın (`JSON.stringify(user)` da parolayı çıkarır).
- **Mixed alanlar** (`notifications.payload`, `audit_logs.details`, `link_checks.rawResponse`, `model_versions.hyperparams`, `settings.value`): içini değiştirip `save()` edecekseniz önce `doc.markModified('payload')` çağırın, yoksa Mongoose değişikliği görmez. `updateOne({$set})` ile yazarken gerekmez.
- **Yazma sahipliği** `docs/nosql/data-model.md` §4'teki matristir: ör. `notifications`'ı yalnız notification servisi yazar, `training_samples` ve `model_versions`'ı yalnız Kişi 1.
- **Yeni alan ya da enum değeri:** önce `db/init/01-collections.js` (ya da `enums.js`), sonra model; ardından `npm run check:schema -w packages/db-models` 0 fark vermeli.

## `enums.js`: tek kaynak

`docs/enums.md`'deki değerlerin kod karşılığı. `db/init/01-collections.js` `$jsonSchema` enum'larını bu dosyadan üretir (mongosh `require` ile alır). Bu yüzden dosya CommonJS'tir ve hiçbir pakete bağımlı değildir. Compose, dosyayı mongo konteynerinde `/packages/db-models/enums.js` yoluna salt okunur bağlar (`db/docker-compose.mongo.yml`).

```js
import { enums } from '@fraudshield/db-models';
import { LABELS, CHANNELS } from '@fraudshield/db-models/enums.js';
```

## Test ve fark betiği

```bash
npm test -w packages/db-models
# Mongo testleriyle birlikte (geçici bir veritabanı açılır ve sonunda silinir):
TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/?authSource=admin" npm test -w packages/db-models

npm run check:schema -w packages/db-models   # Mongoose ↔ $jsonSchema: alan, tip, enum, zorunluluk, null
```

`TEST_MONGO_URI` yoksa 9 Mongo testi atlanır, kalan 10 test yine çalışır. Fark betiği init betiğini Node'dan `require` eder: `db` yokken betik şemaları uygulamaz, yalnız tanımları dışa verir (`scripts/init-schema.js`). Aynı tanımlar testlerde koleksiyonları geçici veritabanına kurar, yani testler gerçek doğrulayıcılara karşı çalışır.
