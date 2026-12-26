# Veri modeli: 24 koleksiyon, sahiplik, örnek belgeler (K4-02)

Bu belge, ortak sözlüğün (`docs/decisions.md`) MongoDB girdisidir. Kesin kaynak [`decisions.md`](../decisions.md) §8 ve §13'tür (çelişkide §13 geçerlidir). Özet tablo [`mongo-design.md`](../mongo-design.md) dosyasındadır, enum değerleri [`enums.md`](../enums.md) dosyasındadır. Adlar İngilizcedir: koleksiyonlar snake_case, alanlar camelCase.

- Veritabanı `fraudshield`, `mongo:7.0`, tek düğüm (standalone). Kurulum için [`setup.md`](setup.md) dosyasına bakın.
- **24 koleksiyon = 23 collection + 1 timeseries** (`risk_events`). `system.*` ve view sayılmaz. GridFS (`evidence`) isteğe bağlıdır ve sayıya dahil değildir.
- Örnek belgeler [`samples/collections/`](samples/collections/) altında koleksiyon başına birer JSON dosyasıdır (MongoDB Extended JSON). Aşağıdaki örnekler bu dosyalardan alınmıştır. Uzun dizeler (SOAP zarfı, kurum kopyasındaki metin) belgede `...` ile kısaltılmıştır, tam halleri JSON dosyalarındadır.
- Kanıt: `bash db/evidence/data-model-samples.sh docs/evidence/mongo/02-data-model` komutu (klasör verilmezse çıktı geçici klasöre yazılır) 33 örnek belgeyi ayrı bir deneme veritabanına yükler. Ardından sayımı (23 + 1 = 24) ve dokuz modelleme biçiminin sorgularını çalıştırır. Çıktı [`docs/evidence/mongo/02-data-model/samples-and-patterns.txt`](../evidence/mongo/02-data-model/samples-and-patterns.txt) dosyasındadır.
- Şema doğrulayıcıları (`$jsonSchema`) ve indeksler bu kartın kapsamında değildir; K4-03'te gelir. Bu belge onların girdisidir.

## 1. Yarı yapısal ve yapısal olmayan veri envanteri (NoSQL 1)

| Veri | Kaynak | Biçim | Koleksiyon.alan | Neden bu sınıfta |
|---|---|---|---|---|
| Kanala göre değişen mesaj | Kullanıcı (POST /messages/analyze) | JSON, kanala göre farklı alan kümesi | `messages` (sms: `senderKind`, `countryCode`; whatsapp: `countryCode`; email: `senderDomain`) | **Yarı yapısal:** ortak çekirdek alanlar sabittir, kanala özel alanlar belgeden belgeye değişir |
| Safe Browsing ham yanıtı | Google Safe Browsing API | Dış API'nin JSON'u (`matches[]`, `threatType`, `cacheDuration`) | `link_checks.rawResponse` | **Yarı yapısal:** biçimi bize değil dış API'ye aittir, olduğu gibi saklanır |
| Denetim ayrıntısı | Gateway (giriş, analiz, ihbar, admin işlemleri) | İşleme göre değişen JSON (`before`/`after`, hata nedeni) | `audit_logs.details` | **Yarı yapısal:** her `action` farklı ayrıntı taşır |
| Bildirim yükü | Gateway → notification | Olaya göre değişen JSON (3 eventType, 3 farklı alan kümesi) | `notifications.payload` | **Yarı yapısal:** HIGH_RISK_DETECTED `{messageId, riskScore, riskLevel, label}`, FAMILY_INVITE `{groupId, email, token}`, COMPLAINT_STATUS_CHANGED `{complaintId, complaintNo, status}` |
| Model hiperparametreleri | ml-service (Kişi 1) | Algoritmaya göre değişen JSON | `model_versions.hyperparams`, `model_versions.metrics` | **Yarı yapısal:** yeni algoritma yeni anahtar getirir, şema değişmez |
| Ayar değeri | Admin (PUT /admin/settings) | Anahtar başına değişen tip | `settings.value` | **Yarı yapısal:** anahtar-değer; değerin tipi anahtara bağlıdır |
| Mesaj metni | Kullanıcı | Serbest Türkçe metin | `messages.text`, `user_feedback.messageText` (kopya) | **Yapısal olmayan:** içinde şema yok; model ve tam metin araması bu metin üzerinde çalışır |
| Eğitim metni | Veri seti (TurkishSMSCollection, toplanan, sentetik, geri bildirim) | Serbest metin | `training_samples.text` | **Yapısal olmayan:** sınıflandırıcının ham girdisi |
| Eğitim içeriği | Seed (ekip yazar) | Markdown gövde | `education_contents.body` | **Yapısal olmayan:** uzun serbest metin, ön yüzde biçimlenir |
| Ham SOAP zarfı | complaint-soap ↔ gateway | XML metni | `complaints.rawSoapEnvelope {request, response}` | **Yapısal olmayan (belge içinde):** XML JSON alanlarına ayrıştırılmadan dize olarak saklanır |
| Kurum tarafı ihbar metni | complaint-soap | Serbest metin | `institution_complaints.messageText` | **Yapısal olmayan:** kurum ihbarı kendi kopyasıyla saklar |
| Kanıt dosyaları (isteğe bağlı) | Ekip | İkili dosya | GridFS `evidence` | **Yapısal olmayan:** sayıya dahil değil |

## 2. Koleksiyon kataloğu

Her koleksiyon için şunlar verilir: amaç, ana alanlar, gömülü mü referans mı kararı ve gerekçesi, yazan, okuyan ve örnek belge. "Yazan" ve "okuyan" sütunları §8 ile birebir aynıdır. Servis bazında ayrıntı §4'teki matristedir. Örneklerdeki kişi, numara ve alan adları uydurmadır: e-postalar `example.com`, alan adları `.example`/`.test`, numaralar `+90555000xxxx` biçimindedir.

### 2.1 users

- **Amaç:** Uygulama hesabı (son kullanıcı ve admin). Son kullanıcılar MongoDB kullanıcısı değildir.
- **Ana alanlar:** `email` (benzersiz), `passwordHash` (bcrypt), `fullName`, `role` (`user | admin`), `preferences {notifications{email, inApp}, shareMessageText}`, `lastLoginAt`, `createdAt`, `updatedAt`.
- **Karar:** `preferences` **gömülü** (bire bir). Her zaman kullanıcıyla birlikte okunur (bildirim servisi alıcı seçerken, GET /users/me), küçüktür ve sınırlıdır. Ayrı bir tercih koleksiyonu açılmaz (§13.3, K3-02).
- **Yazan:** gateway auth (kayıt, PATCH /users/me). `preferences` yalnız notifications modülünün PUT /users/me/notification-preferences ucuyla yazılır (§13.5). Seed demo hesaplarını açar.
- **Okuyan:** hepsi. Örneğin notification alıcı ve tercih için, family daveti kabul ederken okur.

```json
{
  "_id": { "$oid": "6650a0000000000000000001" },
  "email": "ayse.demo@example.com",
  "passwordHash": "$2b$10$C6UzMDM.H6dfI/f/IKcEeO5Z1h9pP0x0Qe1tS3fA2iJ3wqzv7yW9e",
  "fullName": "Ayşe Demo",
  "role": "user",
  "preferences": { "notifications": { "email": true, "inApp": true }, "shareMessageText": false },
  "lastLoginAt": { "$date": "2026-12-09T09:12:00Z" },
  "createdAt": { "$date": "2026-11-20T10:00:00Z" },
  "updatedAt": { "$date": "2026-12-09T09:12:00Z" }
}
```

### 2.2 roles

- **Amaç:** Uygulama rollerinin izin listesi. Gateway'in yetki ara katmanı (`requirePermission`) izinleri buradan okur.
- **Ana alanlar:** `name` (`user | admin`), `permissions[]` (`<module>:<action>`), `createdAt`.
- **Karar:** Arama tablosu. Kullanıcıya rol **adıyla** bağlanır (`users.role` = `roles.name`); kimlik referansı gerekmez, JWT'de de ad taşınır. İki belge vardır ve gateway bunları önbelleğe alır.
- **İzin listesinin tek kaynağı:** Kişi 2'nin `docs/api-conventions.md` §4 tablosu ve `gateway.yaml` içindeki `x-permission` değerleri (#75). 26 izin vardır: `user` rolü 21 izni taşır (admin'e özgü `stats:read` ve dört `admin:*` izni hariç), `admin` rolü 26 iznin hepsini taşır. Seed (K4-05) bu tabloyla birebir aynı olmalıdır, yoksa `requirePermission` geçerli isteklere 403 döner. Yeni bir izin önce o tabloya eklenir.
- **Yazan:** seed. **Okuyan:** gateway yetki ara katmanı.

```json
[
  { "_id": { "$oid": "6650a0000000000000000011" }, "name": "user",
    "permissions": ["auth:read-profile", "auth:update-profile", "auth:list-devices",
                    "messages:analyze", "messages:list", "messages:read", "messages:feedback",
                    "complaints:create", "complaints:list", "complaints:read",
                    "family:create-group", "family:read-group", "family:invite", "family:accept-invite",
                    "family:remove-member", "family:read-alerts",
                    "notifications:list", "notifications:mark-read", "notifications:read-preferences",
                    "notifications:update-preferences", "education:read"],
    "createdAt": { "$date": "2026-11-20T10:00:00Z" } },
  { "_id": { "$oid": "6650a0000000000000000012" }, "name": "admin",
    "permissions": ["auth:read-profile", "auth:update-profile", "auth:list-devices",
                    "messages:analyze", "messages:list", "messages:read", "messages:feedback",
                    "complaints:create", "complaints:list", "complaints:read",
                    "family:create-group", "family:read-group", "family:invite", "family:accept-invite",
                    "family:remove-member", "family:read-alerts",
                    "notifications:list", "notifications:mark-read", "notifications:read-preferences",
                    "notifications:update-preferences", "stats:read", "education:read",
                    "admin:read-feedback", "admin:review-feedback", "admin:read-settings", "admin:update-settings"],
    "createdAt": { "$date": "2026-11-20T10:00:00Z" } }
]
```

### 2.3 family_groups

- **Amaç:** Aile grubu. Grubu kuran kişi `protected` rolündedir, daveti kabul eden kişi `guardian` olur (§4).
- **Ana alanlar:** `name`, `ownerId` → users, `members[] {userId, role: protected | guardian, joinedAt}`, `invites[] {email, token, role, expiresAt, acceptedAt}`, `createdAt`, `updatedAt`.
- **Karar:** `members[]` ve `invites[]` **gömülü** (bire çok). Grup her zaman üyeleriyle birlikte okunur: bildirim servisi `members.role = guardian` olanları arar. Dizi sınırlıdır, bir ailede birkaç kişi olur. Davet kabulü tek belgelik atomik bir güncellemedir: `arrayFilters` ile `invites.$[i].acceptedAt` yazılır ve aynı işlemde `$push members` yapılır. Bu yüzden transaction gerekmez. Üyelerin `userId` alanı ise users'a **referanstır**, çünkü kullanıcı birden çok grupta olabilir ve profili ayrı değişir.
- **Yazan:** gateway family. **Okuyan:** notification (alıcı seçimi), gateway family (GET /family-groups/mine, /family-alerts).

```json
{
  "_id": { "$oid": "6650a0000000000000000021" },
  "name": "Demir Ailesi",
  "ownerId": { "$oid": "6650a0000000000000000001" },
  "members": [
    { "userId": { "$oid": "6650a0000000000000000001" }, "role": "protected", "joinedAt": { "$date": "2026-12-01T18:00:00Z" } },
    { "userId": { "$oid": "6650a0000000000000000002" }, "role": "guardian", "joinedAt": { "$date": "2026-12-01T18:20:00Z" } }
  ],
  "invites": [
    { "email": "mehmet.demo@example.com", "token": "inv_7f3c2a9e5b1d4c08", "role": "guardian",
      "expiresAt": { "$date": "2026-12-08T18:00:00Z" }, "acceptedAt": { "$date": "2026-12-01T18:20:00Z" } },
    { "email": "zeynep.demo@example.com", "token": "inv_0a6b9e2f4d7c1e35", "role": "guardian",
      "expiresAt": { "$date": "2026-12-12T09:00:00Z" }, "acceptedAt": null }
  ],
  "createdAt": { "$date": "2026-12-01T18:00:00Z" },
  "updatedAt": { "$date": "2026-12-05T09:00:00Z" }
}
```

### 2.4 devices

- **Amaç:** Kullanıcının giriş yaptığı cihazlar (GET /users/me/devices, ayarlar ekranı).
- **Ana alanlar:** `userId` → users, `deviceKey` (istemci `deviceId` gönderirse o değer aynen; göndermezse `ua-sha256:` + User-Agent'ın 64 karakterlik SHA-256 özeti, kısaltılmadan), `userAgent`, `lastSeenAt`, `createdAt`. `{userId, deviceKey}` benzersizdir.
- **Karar:** **Referanslı** (ayrı koleksiyon). Her girişte upsert edilir ve sayısı sınırsız büyüyebilir. Kullanıcı belgesine gömülseydi her girişte users belgesi yeniden yazılırdı.
- **Yazan:** gateway auth (girişte upsert). **Okuyan:** GET /users/me/devices.

```json
{
  "_id": { "$oid": "6650a0000000000000000031" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "deviceKey": "ua-sha256:7124951cbda949e3fadca39f0ad22f42d42b06379f4ef381c709e9a7476669d3",
  "userAgent": "Mozilla/5.0 (Linux; Android 14) Chrome/131.0",
  "lastSeenAt": { "$date": "2026-12-09T09:12:00Z" },
  "createdAt": { "$date": "2026-11-20T10:05:00Z" }
}
```

### 2.5 sessions

- **Amaç:** Yenileme belirteçleri. Belirtecin kendisi değil, yalnız SHA-256 özeti saklanır. Ömrü 7 gündür.
- **Ana alanlar:** `userId` → users, `deviceId` → devices, `refreshTokenHash`, `expiresAt`, `createdAt`.
- **Karar:** **Referanslı** ve **TTL**. `expiresAt` alanında `expireAfterSeconds: 0` indeksi vardır (K4-03), bu yüzden süresi dolan kayıtları MongoDB kendisi siler. Silici dakikada bir çalıştığı için gateway süreyi sorguda da denetler.
- **Yazan:** gateway auth. **Okuyan:** gateway auth (/auth/refresh, /auth/logout).

```json
{
  "_id": { "$oid": "6650a0000000000000000041" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "deviceId": { "$oid": "6650a0000000000000000031" },
  "refreshTokenHash": "fd38351c89b74b5401e341c67263f9eef5a702e77cf1ce7c3d24d17a1f3bda75",
  "expiresAt": { "$date": "2026-12-16T09:12:00Z" },
  "createdAt": { "$date": "2026-12-09T09:12:00Z" }
}
```

### 2.6 messages (polimorfik, üç örnek)

- **Amaç:** Kullanıcının analiz ettirdiği mesaj. Geçmiş ekranı bu koleksiyondan okur.
- **Ana alanlar (ortak):** `userId` → users, `channel` (`sms | whatsapp | email`), `sender` (gönderensiz mesajda `null`; o zaman kanala özel alan yazılmaz, #110), `text`, `analysis {label, riskScore, riskLevel, modelVersion}`, `links[] {url, verdict, source}`, `createdAt`.
- **Kanala özel alanlar** (`sender` değerinden türetilir, K4-04'te Mongoose discriminator'ı `channel` olur):
  - sms: `senderKind` (`phone | alphanumeric`) ve `countryCode` (yalnız `phone` ise)
  - whatsapp: `countryCode`
  - email: `senderDomain`
  - Türetme kuralı (Kişi 2, K2-08 persist adımı): sms'te `sender` boşlukları silindikten sonra `^\+?[0-9]{7,15}$` ise `phone`, değilse `alphanumeric`. `countryCode` yalnız `phone` ve whatsapp için ISO 3166-1 alfa-2 (`+90…` → `TR`), çözümlenemezse `null`. `senderDomain` `@` işaretinden sonraki kısım, küçük harfle.
- **Karar:**
  - **Polimorfik:** üç kanal tek koleksiyonda tutulur. Geçmiş ekranı üçünü birlikte listeler ve ortak indeksler (`userId`, `createdAt`, `analysis.label`) üçüne de hizmet eder.
  - **`analysis` gömülü özet:** geçmiş listesi `analysis_results` ile `$lookup` yapmadan etiket ve risk gösterir. Ayrıntılar `analysis_results` koleksiyonunda kalır (genişletilmiş referans deseni).
  - **`links[]` gömülü:** linkler mesajla birlikte yazılır ve okunur, dizisi küçüktür. `malicious-domains` istatistiği `$unwind links` ile buradan hesaplanır.
  - **`userId` referans:** bire çok; bir kullanıcının binlerce mesajı olur ve 16 MB sınırı nedeniyle mesajlar users belgesine gömülemez.
- **Yazan:** gateway messages. **Okuyan:** geçmiş ekranı. Ayrıca stats (malicious-domains), complaints (ihbarda metin ve gönderen), family (/family-alerts, yalnız `shareMessageText = true` ise metin) ve admin (geri bildirim listesinde model etiketi).

```json
{
  "_id": { "$oid": "6650a0000000000000000051" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "channel": "sms",
  "sender": "+905550000123",
  "senderKind": "phone",
  "countryCode": "TR",
  "text": "Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi doğrulamak için http://guvenli-giris.example/dogrula adresine girip şifrenizi giriniz. Acil!",
  "analysis": { "label": "fraud", "riskScore": 92, "riskLevel": "high", "modelVersion": "v1.0" },
  "links": [ { "url": "http://guvenli-giris.example/dogrula", "verdict": "malicious", "source": "safe_browsing" } ],
  "createdAt": { "$date": "2026-12-09T09:15:00Z" }
}
```

```json
{
  "_id": { "$oid": "6650a0000000000000000052" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "channel": "whatsapp",
  "sender": "+905550000456",
  "countryCode": "TR",
  "text": "Bu hafta sonu tüm ürünlerde %40 indirim! Katalog için mağazamıza bekleriz.",
  "analysis": { "label": "advertisement", "riskScore": 35, "riskLevel": "low", "modelVersion": "v1.0" },
  "links": [],
  "createdAt": { "$date": "2026-12-08T14:02:00Z" }
}
```

```json
{
  "_id": { "$oid": "6650a0000000000000000053" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "channel": "email",
  "sender": "kargo@hizli-teslimat.test",
  "senderDomain": "hizli-teslimat.test",
  "text": "Gönderiniz teslim edilemedi. Yeniden gönderim ücreti 12,90 TL için bağlantıya tıklayın: https://hizli-teslimat.test/ode",
  "analysis": { "label": "fraud", "riskScore": 74, "riskLevel": "high", "modelVersion": "v1.0" },
  "links": [ { "url": "https://hizli-teslimat.test/ode", "verdict": "unknown", "source": null } ],
  "createdAt": { "$date": "2026-12-07T20:41:00Z" }
}
```

Üçüncü örnekte link-check'e ulaşılamamıştır. Bu durumda `verdict: unknown` ve `source: null` olur (§13.3).

### 2.7 analysis_results

- **Amaç:** Bir analizin tam kaydı. Detay ekranı ve sağlama pipeline'ı bundan okur, REST `AnalysisResult` yanıtı bundan üretilir. Yanıttaki `id` **mesajın** kimliğidir (`messages._id`) ve `GET /messages/{id}` aynı kimlikle çalışır. `analysis_results._id` dışarı verilmez.
- **Ana alanlar:** `messageId` → messages, `userId`, `label`, `probabilities {normal, advertisement, fraud}`, `riskScore`, `riskLevel`, `modelVersion`, `triggers[] {term, category, weight, patternCode}`, `matchedPatternIds[]` → scam_patterns, `recommendations[]`, `familyNotified`, `steps[] {name, durationMs}`, `createdAt`.
- **Karar:**
  - **messages'a referans** (bire bir): mesaj listesi bu ağır alanları taşımaz ve ayrıntı yalnız detay ekranında gerekir.
  - **`triggers[]` ve `steps[]` gömülü:** sınırlı dizilerdir ve kayıtla birlikte okunur.
  - **`matchedPatternIds[]` scam_patterns'a referans dizisi** (çoka çok): bir analiz birden çok kalıba uyar ve bir kalıp binlerce analizde geçer.
  - **`userId` bilerek kopyalanır:** "kullanıcının analizleri" sorgusu messages ile birleştirme yapmadan çalışır.
- **Yazan:** gateway messages. **Okuyan:** detay ekranı (GET /messages/:id), complaints (ihbar kategorisi için `triggers`), stats (sağlama pipeline'ı, yalnız mongosh).

```json
{
  "_id": { "$oid": "6650a0000000000000000061" },
  "messageId": { "$oid": "6650a0000000000000000051" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "label": "fraud",
  "probabilities": { "normal": 0.03, "advertisement": 0.05, "fraud": 0.92 },
  "riskScore": 92,
  "riskLevel": "high",
  "modelVersion": "v1.0",
  "triggers": [
    { "term": "şifrenizi", "category": "credential-request", "weight": 0.9, "patternCode": "CRED-001" },
    { "term": "Acil", "category": "urgency", "weight": 0.3, "patternCode": "URG-001" }
  ],
  "matchedPatternIds": [ { "$oid": "6650a0000000000000000091" }, { "$oid": "6650a0000000000000000092" } ],
  "recommendations": ["Bağlantıya tıklamayın.", "Bankanızı resmi numarasından arayın."],
  "familyNotified": true,
  "steps": [
    { "name": "classify", "durationMs": 41 }, { "name": "link_check", "durationMs": 212 },
    { "name": "reported_number", "durationMs": 3 }, { "name": "persist", "durationMs": 9 },
    { "name": "notify", "durationMs": 27 }
  ],
  "createdAt": { "$date": "2026-12-09T09:15:00Z" }
}
```

### 2.8 link_checks

- **Amaç:** Safe Browsing sonuçlarının önbelleği.
- **Ana alanlar:** `urlHash` (normalleştirilmiş URL'nin SHA-256 özeti, benzersiz), `url`, `domain`, `verdict`, `source`, `rawResponse` (ham API yanıtı), `checkedAt`, `expiresAt`.
- **Karar:** **Önbellek ve TTL.** Kayıt mesajdan bağımsızdır, çünkü aynı URL birçok mesajda geçer. Anahtar `urlHash` ile upsert yapılır. `clean` kayıt 30 dakika, `malicious` kayıt API'nin verdiği `cacheDuration` kadar kalır. `unknown` önbelleğe yazılmaz.
- **Yazan ve okuyan:** yalnız link-check.

```json
{
  "_id": { "$oid": "6650a0000000000000000071" },
  "urlHash": "8e1fa411ee68209f3de67e54649e952360838f9c53ad614a7ceaa3df12a95d0e",
  "url": "http://guvenli-giris.example/dogrula",
  "domain": "guvenli-giris.example",
  "verdict": "malicious",
  "source": "safe_browsing",
  "rawResponse": { "matches": [ { "threatType": "SOCIAL_ENGINEERING", "platformType": "ANY_PLATFORM",
    "threat": { "url": "http://guvenli-giris.example/dogrula" }, "cacheDuration": "300s" } ] },
  "checkedAt": { "$date": "2026-12-09T09:15:00Z" },
  "expiresAt": { "$date": "2026-12-09T09:20:00Z" }
}
```

### 2.9 scam_categories (ağaç)

- **Amaç:** Dolandırıcılık kategorileri. Ağaç 3 seviyeli ve yaklaşık 25 düğümlüdür (seed). Tetikleyicisi olmayan analiz ve ihbarlar için ayrıca `other` kategorisi vardır.
- **Ana alanlar:** `slug` (anahtar, benzersiz), `name`, `parentId` → scam_categories, `ancestors[]` (ataların slug'ları, kökten aşağı), `level`.
- **Karar:** **Ağaç**, iki yapı birlikte tutulur. `parentId` ebeveyn referansıdır ve `$graphLookup` bunu kullanır. `ancestors[]` ata dizisidir ve alt ağacı tek bir indeksli sorguyla bulmayı sağlar: `{ancestors: 'phishing'}`. Ata dizisinde slug tutulur: okunabilir olur ve diğer koleksiyonlar da kategoriye slug ile bağlanır (`scam_patterns.categorySlug`, `education_contents.categorySlug`, `complaints.category`, `risk_events.meta.category`).
- **Yazan:** seed. **Okuyan:** stats (`$lookup`, `$graphLookup`). ml-service bu koleksiyonu okumaz: kategoriyi yalnız `scam_patterns.categorySlug` alanından alır ve slug değerleri Kişi 1'in kalıp dosyasından gelir (K1-03). Slug'ın adını ve üst kategorisini stats ve education bulur. Tetikleyici yoksa `other` değerini ml-service değil gateway koyar.

```json
[
  { "_id": { "$oid": "6650a0000000000000000081" }, "slug": "phishing", "name": "Oltalama", "parentId": null, "ancestors": [], "level": 1 },
  { "_id": { "$oid": "6650a0000000000000000082" }, "slug": "bank-phishing", "name": "Banka oltalaması",
    "parentId": { "$oid": "6650a0000000000000000081" }, "ancestors": ["phishing"], "level": 2 },
  { "_id": { "$oid": "6650a0000000000000000083" }, "slug": "credential-request", "name": "Şifre / kimlik isteme",
    "parentId": { "$oid": "6650a0000000000000000082" }, "ancestors": ["phishing", "bank-phishing"], "level": 3 },
  { "_id": { "$oid": "6650a0000000000000000084" }, "slug": "other", "name": "Diğer", "parentId": null, "ancestors": [], "level": 1 }
]
```

Ağacın üst seviyeleri (`phishing`, `bank-phishing`) bu belgede örnek olarak verilmiştir. Kesin ağaç K4-05 seed'indedir ([`db/seed/lib/reference.js`](../../db/seed/lib/reference.js), 3 seviye, 27 düğüm); Kişi 1'in kalıp dosyasındaki her `categorySlug` bir yapraktır. `enums.md` dosyasındaki yedi slug (`urgency`, `credential-request`, `prize-reward`, `institution-impersonation`, `suspicious-link`, `money-transfer`, `other`) ağacın yapraklarıdır.

### 2.10 scam_patterns

- **Amaç:** Kural tabanlı tetikleyiciler. ml-service açılışta yükler, gateway `pattern_code` değerini `matchedPatternIds` alanına eşler.
- **Ana alanlar (§13.3, birebir):** `code` (benzersiz), `categorySlug` → scam_categories.slug, `type` (`keyword | regex`), `pattern`, `weight`, `isActive`.
- **Karar:** Arama tablosu. Kategoriye slug ile bağlanır. Belgeler `services/ml-service/patterns/scam_patterns.json` dosyasından **alanları değiştirilmeden** yüklenir. Fazladan alan eklenmez ki Kişi 1'in dosyasıyla birebir kalsın. ml-service kalıpları **normalize edilmiş** metinde arar (`şifre` → `sifre`), bu yüzden `pattern` da Türkçe karaktersiz, küçük harfli biçimde yazılır. `weight` 0-1 arası ondalık sayıdır.
- **Yazan:** seed (Kişi 1'in dosyasından). **Okuyan:** ml-service, gateway messages.
- Aşağıdaki iki örnek belge K4-05'te kalıp dosyasıyla eşitlendi (#41): `URG-001` ağırlığı 0.3, `CRED-001` kalıbı dosyadaki genişletilmiş hâli.

```json
[
  { "_id": { "$oid": "6650a0000000000000000091" }, "code": "CRED-001", "categorySlug": "credential-request", "type": "regex",
    "pattern": "(sifre|parola|sms kodu)(nizi|niz)?\\s*(giriniz|girin|gonderin|gonderiniz|paylasin|paylasiniz)", "weight": 0.9, "isActive": true },
  { "_id": { "$oid": "6650a0000000000000000092" }, "code": "URG-001", "categorySlug": "urgency", "type": "keyword",
    "pattern": "acil", "weight": 0.3, "isActive": true }
]
```

### 2.11 reported_numbers

- **Amaç:** İhbar edilen numaraların sayacı.
- **Ana alanlar:** `number` (benzersiz, `complaints.reportedNumber` ile aynı değer), `reportCount`, `firstReportedAt`, `lastReportedAt`.
- **Karar:** **Sayaç ve upsert.** `{number}` anahtarıyla `$inc: {reportCount: 1}`, `$setOnInsert: {firstReportedAt}` ve `$set: {lastReportedAt}` uygulanır. Ayrı bir belgedir: analiz akışında "bu gönderen daha önce ihbar edildi mi?" sorusu tek bir indeksli okumayla cevaplanır, complaints koleksiyonunu saymak gerekmez.
- **Yazan:** gateway complaints. **Okuyan:** analiz akışı (yalnız `recommendations` uyarısı için), stats (top-reported-numbers).

```json
{
  "_id": { "$oid": "6650a0000000000000000101" },
  "number": "+905550000123",
  "reportCount": 3,
  "firstReportedAt": { "$date": "2026-11-28T11:00:00Z" },
  "lastReportedAt": { "$date": "2026-12-09T09:20:00Z" }
}
```

### 2.12 blacklisted_domains

- **Amaç:** Bilinen kötü alan adları. link-check akışının ilk adımıdır.
- **Ana alanlar:** `domain`, `source` (`seed | safe_browsing`), `isActive`, `note`, `addedAt`; yalnız `safe_browsing` kayıtlarında `urlHash` (eşleşen URL'nin SHA-256'sı, 64 hex) ve `expiresAt` (Google yanıtındaki `cacheDuration` sonu).
- **Karar:** Arama tablosu. `{domain, source}` benzersizdir: aynı alan adı hem seed'de hem Safe Browsing'den gelmiş olabilir, link-check bu ikiliye upsert yapar (#105). `{domain, isActive}` indeksi kapsayan (covered) sorguya izin verir (K4-10). `{expiresAt}` TTL indeksi süresi biten `safe_browsing` kayıtlarını siler; seed kayıtlarında `expiresAt` yoktur, silinmez.
- **Google kuralı (#105):** Safe Browsing kaynaklı kayıt alan adının tamamını değil yalnız eşleşen URL'yi (`urlHash`) ve yalnız `expiresAt`'e kadar kapsar. link-check sorgusu: `{domain, isActive: true, $or: [{source: 'seed'}, {source: 'safe_browsing', urlHash, expiresAt: {$gt: now}}]}`.
- **Yazan:** seed ve link-check (Safe Browsing `malicious` derse ekler). **Okuyan:** link-check, stats (malicious-domains `$lookup`).

```json
{
  "_id": { "$oid": "6650a0000000000000000111" },
  "domain": "guvenli-giris.example",
  "source": "safe_browsing",
  "isActive": true,
  "note": "Safe Browsing SOCIAL_ENGINEERING",
  "urlHash": "3b1f0c2d9a8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a",
  "expiresAt": { "$date": "2026-12-09T09:20:00Z" },
  "addedAt": { "$date": "2026-12-09T09:15:00Z" }
}
```

### 2.13 complaints

- **Amaç:** Kullanıcının ihbarı (gateway tarafı).
- **Ana alanlar:** `userId`, `messageId` (`{userId, messageId}` benzersizdir, tekrar edilirse 409 döner), `reportedNumber`, `category` (slug), `clientReferenceNo`, `complaintNo` (`CMP-<yıl>-<8 karakter>`), `status`, `statusHistory[] {status, at, note}`, `rawSoapEnvelope {request, response}` (zarflar `docs/soap-examples.md` ile aynı; sarmalayıcı öğe `CreateComplaint`, `CreateComplaintRequest` diye öğe yoktur), `createdAt`, `updatedAt`.
- **Karar:**
  - **`statusHistory[]` gömülü:** ihbar ekranı geçmişi kayıtla birlikte gösterir. Dizi sınırlıdır, en çok altı durum olur. Durum değişikliğinde `$set status` ve `$push statusHistory` tek atomik güncellemede yapılır.
  - **`rawSoapEnvelope` gömülü:** ham XML dizeleridir ve GET /complaints/:id yanıtında aynen döner.
  - **Kurum kaydı ayrı koleksiyondadır** (`institution_complaints`). Sahibi ve DB kullanıcısı farklıdır ve SOA sınırını gösterir.
  - **`lastSyncedAt` (K3-08 / #120; doğrulayıcıda `date`, isteğe bağlı; indeks `{status: 1, lastSyncedAt: 1, _id: 1}`):** durum eşitleme işinin kurumu bu ihbar için en son sorduğu zaman (gateway saati). İş her turda açık ihbarları `{lastSyncedAt: 1}` sırasıyla alır (hiç sorulmamış olan alan yokken en başa gelir) ve sorduğu her kayda yazar; böylece 100'den fazla açık ihbar turlar boyunca sırayla sorulur. API yanıtlarında dönmez. Kurumdan gelen durum satırlarında `statusHistory[].at` kurumun `updatedAt` değeridir (`docs/soap-examples.md` §6).
- **Yazan:** gateway complaints (durum eşitleme işi Kişi 3'te). **Okuyan:** ihbar ekranları, stats (top-reported-numbers).

```json
{
  "_id": { "$oid": "6650a0000000000000000121" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "messageId": { "$oid": "6650a0000000000000000051" },
  "reportedNumber": "+905550000123",
  "category": "credential-request",
  "clientReferenceNo": "6650a0000000000000000051",
  "complaintNo": "CMP-2026-7K2Q9XHB",
  "status": "in_review",
  "statusHistory": [
    { "status": "pending", "at": { "$date": "2026-12-09T09:20:00Z" }, "note": null },
    { "status": "received", "at": { "$date": "2026-12-09T09:20:01Z" }, "note": "CreateComplaint OK" },
    { "status": "in_review", "at": { "$date": "2026-12-09T09:21:00Z" }, "note": "GetComplaintStatus: IN_REVIEW" }
  ],
  "rawSoapEnvelope": {
    "request": "<?xml version=\"1.0\" encoding=\"utf-8\"?><soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\"><soap:Body><CreateComplaint xmlns=\"urn:fraudshield:complaint:v1\"><clientReferenceNo>6650a0000000000000000051</clientReferenceNo><reportedNumber>+905550000123</reportedNumber><messageText>Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi http://guvenli-giris.example/dogrula adresinden giriniz. Acil!</messageText><category>credential-request</category><reporterId>6650a0000000000000000001</reporterId></CreateComplaint></soap:Body></soap:Envelope>",
    "response": "<?xml version=\"1.0\" encoding=\"utf-8\"?><soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\"><soap:Body><CreateComplaintResponse xmlns=\"urn:fraudshield:complaint:v1\"><complaintNo>CMP-2026-7K2Q9XHB</complaintNo><status>RECEIVED</status><receivedAt>2026-12-09T09:20:01Z</receivedAt></CreateComplaintResponse></soap:Body></soap:Envelope>"
  },
  "createdAt": { "$date": "2026-12-09T09:20:00Z" },
  "updatedAt": { "$date": "2026-12-09T09:21:00Z" }
}
```

`clientReferenceNo` ihbar edilen mesajın kimliğidir (24 hex). Bir mesaja tek ihbar düştüğü için benzersizdir ve yeniden denemede aynı değer gider, böylece kurum tarafı bu alanla idempotent olur. Kişi 2 onayladı, Kişi 3'ün onayı bekleniyor.

### 2.14 institution_complaints

- **Amaç:** Kurumun (simüle edilen dış sistemin) kendi ihbar kaydı.
- **Ana alanlar:** `complaintNo` (benzersiz), `clientReferenceNo` (benzersiz; aynı istek yeniden gelirse aynı `complaintNo` döner), `reportedNumber`, `messageText`, `category`, `reporterId` (dize), `status` (`RECEIVED | IN_REVIEW | RESOLVED | REJECTED`), `receivedAt`, `updatedAt`.
- **Karar:** **Bağımsız koleksiyon.** Kurum tarafı gateway'in koleksiyonlarını görmez. Mesaj metnini ve bildireni kendi kopyası olarak SOAP isteğinden alır (`reporterId` ObjectId değil dizedir, çünkü dış sistemin kimliğidir). complaints ile bağı `complaintNo` / `clientReferenceNo` üzerindendir, veritabanı referansı yoktur.
- **Yazan ve okuyan:** yalnız complaint-soap.

```json
{
  "_id": { "$oid": "6650a0000000000000000131" },
  "complaintNo": "CMP-2026-7K2Q9XHB",
  "clientReferenceNo": "6650a0000000000000000051",
  "reportedNumber": "+905550000123",
  "messageText": "Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. ...",
  "category": "credential-request",
  "reporterId": "6650a0000000000000000001",
  "status": "IN_REVIEW",
  "receivedAt": { "$date": "2026-12-09T09:20:01Z" },
  "updatedAt": { "$date": "2026-12-09T09:21:00Z" }
}
```

### 2.15 notifications

- **Amaç:** Alıcı başına, kanal başına bildirim kaydı (bildirim merkezi). `GET /family-alerts` bu koleksiyonu değil `messages` kayıtlarını okur (decisions §13.7).
- **Ana alanlar:** `userId` (alıcı; FAMILY_INVITE'ta hesabı olmayan davetli için `null` olur, adres `payload.email` alanındadır), `eventType`, `channel` (`email | in_app`), `payload` (olaya göre değişir, **mesaj metni taşımaz**), `title` ve `body` (şablondan üretilen başlık ve metin; şüpheli mesajın metnini ve linkini taşımaz), `dedupeKey` (`<eventType>:<olay anahtarı>:<alıcı>:<channel>`, **benzersiz indeksli**; aynı olay iki kez gelirse ikinci kayıt açılmaz), `status` (`queued | sent | failed`; `in_app` doğrudan `sent` yazılır), `attempts` (e-posta gönderim denemesi; `in_app` için 0), `nextAttemptAt`, `lastError`, `readAt`, `sentAt`, `createdAt`. Alanların kaynağı: `docs/notification-contract.md` §4.
- **Karar:** **Referanslı ve yarı yapısal.** Bildirimler sınırsız büyür, bu yüzden users belgesine gömülmez. Yeniden deneme durumu ayrı bir kuyrukta değil, kayıt üzerinde (`attempts`, `nextAttemptAt`) tutulur (§6).
- **Yazan:** **yalnız notification** (`readAt` dahil). **Okuyan:** gateway notifications modülü (bildirim merkezi). gateway_rw bu koleksiyonu yalnız okur.

```json
[
  { "_id": { "$oid": "6650a0000000000000000141" }, "userId": { "$oid": "6650a0000000000000000002" },
    "eventType": "HIGH_RISK_DETECTED", "channel": "in_app",
    "payload": { "messageId": "6650a0000000000000000051", "riskScore": 92, "riskLevel": "high", "label": "fraud" },
    "title": "Yüksek riskli mesaj", "body": "Ayşe Demo yüksek riskli (92/100) bir mesaj aldı.",
    "dedupeKey": "HIGH_RISK_DETECTED:6650a0000000000000000051:6650a0000000000000000002:in_app",
    "status": "sent", "attempts": 0, "nextAttemptAt": null, "lastError": null, "readAt": null,
    "sentAt": { "$date": "2026-12-09T09:15:01Z" }, "createdAt": { "$date": "2026-12-09T09:15:01Z" } },
  { "_id": { "$oid": "6650a0000000000000000142" }, "userId": { "$oid": "6650a0000000000000000002" },
    "eventType": "HIGH_RISK_DETECTED", "channel": "email",
    "payload": { "messageId": "6650a0000000000000000051", "riskScore": 92, "riskLevel": "high", "label": "fraud" },
    "title": "Yüksek riskli mesaj", "body": "Ayşe Demo yüksek riskli (92/100) bir mesaj aldı.",
    "dedupeKey": "HIGH_RISK_DETECTED:6650a0000000000000000051:6650a0000000000000000002:email",
    "status": "queued", "attempts": 1, "nextAttemptAt": { "$date": "2026-12-09T09:16:01Z" },
    "lastError": "connect ECONNREFUSED mailpit:1025", "readAt": null, "sentAt": null,
    "createdAt": { "$date": "2026-12-09T09:15:01Z" } }
]
```

### 2.16 notification_templates

- **Amaç:** Bildirim metin şablonları. 3 olay × 2 kanal = 6 belge vardır ve metinleri Kişi 3 yazar.
- **Ana alanlar:** `eventType`, `channel`, `subject` (in_app için boş olabilir), `body` (`{{değişken}}` yer tutuculu), `variables[]`, `updatedAt`. `{eventType, channel}` benzersizdir.
- **Karar:** Arama tablosu. Metin değiştirmek kod değişikliği gerektirmez (K3'ün teslim ölçütü).
- **Yazan:** seed. **Okuyan:** notification.

```json
{
  "_id": { "$oid": "6650a0000000000000000151" },
  "eventType": "HIGH_RISK_DETECTED",
  "channel": "email",
  "subject": "Aile üyenize yüksek riskli bir mesaj geldi",
  "body": "Merhaba {{recipientName}}, {{protectedName}} adlı aile üyenize {{riskScore}}/100 risk puanlı bir mesaj geldi. Lütfen kendisiyle iletişime geçin; bağlantılara tıklamamasını hatırlatın.",
  "variables": ["recipientName", "protectedName", "riskScore"],
  "updatedAt": { "$date": "2026-11-20T10:00:00Z" }
}
```

### 2.17 user_feedback

- **Amaç:** Kullanıcının "model doğru mu?" geri bildirimi. Admin onaylar, ml-service yeniden eğitimde kullanır.
- **Ana alanlar:** `userId`, `messageId` → messages, `messageText` (**kopya**), `isCorrect`, `suggestedLabel`, `note`, `status` (`pending | approved | rejected`), `reviewedBy`, `reviewedAt`, `usedInModelVersion`, `createdAt`, `updatedAt` (kullanıcı geri bildirimini değiştirince gateway yazar, #137).
- **Karar:** **Referans ve bilinçli metin kopyası.** ml_service DB kullanıcısı `messages` koleksiyonunu okuyamaz (en az yetki), bu yüzden eğitim metni geri bildirime kopyalanır (§13.3). Kopyayı yalnız admin ucu ve ml_service okur (KVKK, §7). Onay `{_id, status: 'pending'}` koşullu güncellemesiyle yapılır: aynı kayda ikinci karar verilirse 409 döner. Yeniden eğitim (K1-10) yalnız `status: approved` **ve** `isCorrect: false` olan kayıtları kullanır, `usedInModelVersion` alanını da yalnız onlara yazar.
- **Yazan:** gateway messages (oluşturma), admin (onay), ml_service (yalnız `usedInModelVersion`). **Okuyan:** ml-service (yeniden eğitim), GET /admin/feedback.

```json
{
  "_id": { "$oid": "6650a0000000000000000161" },
  "userId": { "$oid": "6650a0000000000000000001" },
  "messageId": { "$oid": "6650a0000000000000000052" },
  "messageText": "Bu hafta sonu tüm ürünlerde %40 indirim! Katalog için mağazamıza bekleriz.",
  "isCorrect": false,
  "suggestedLabel": "normal",
  "note": "Bildiğim mağaza, reklam değil bilgilendirme.",
  "status": "approved",
  "reviewedBy": { "$oid": "6650a0000000000000000003" },
  "reviewedAt": { "$date": "2026-12-09T11:00:00Z" },
  "usedInModelVersion": "v1.1",
  "createdAt": { "$date": "2026-12-08T14:05:00Z" },
  "updatedAt": { "$date": "2026-12-08T14:05:00Z" }
}
```

### 2.18 training_samples

- **Amaç:** Modelin eğitim verisi. Aktarımın tek sahibi Kişi 1'dir, seed bu koleksiyona dokunmaz.
- **Ana alanlar (K1-09):** `sampleId`, `text`, `label`, `source` (`turkish_sms | collected | synthetic | feedback`), `sourceUrl`, `templateId`, `split` (`train | val | test`), `datasetVersion`, `textHash` (normalize edilmiş metnin SHA-256 özeti, önek olmadan 64 karakterlik küçük harfli hex; benzersiz, upsert anahtarı), `createdAt`. Geri bildirimden gelen örneklerde ayrıca `feedbackId` bulunur.
- **Karar:** **Serbest metin ve düz belge.** `{label, split}` bileşik indeksi sınıf × bölme sayımına hizmet eder (K4-03).
- **Yazan:** ml-service betikleri (Kişi 1). **Okuyan:** eğitim.

```json
{
  "_id": { "$oid": "6650a0000000000000000171" },
  "sampleId": "syn-000001",
  "text": "Kargo: Gonderiniz adres eksikligi nedeniyle teslim edilemedi. 24 saat icinde adresinizi guncelleyin: hxxps://bit.ly/xxxx",
  "label": "fraud",
  "source": "synthetic",
  "sourceUrl": null,
  "templateId": "kargo-01",
  "split": "train",
  "datasetVersion": "dataset_v1",
  "textHash": "6138677c32faa37c7183fd03ed0f83a34f151d5650eb72c98a0ea7474f657cc6",
  "createdAt": { "$date": "2026-12-18T16:21:31.095Z" }
}
```

### 2.19 model_versions

- **Amaç:** Eğitilmiş model sürümleri. Aynı anda yalnız biri `isActive: true` olabilir (kısmi benzersiz indeks, K4-03).
- **Ana alanlar (K1-09, K1-10):** `version` (benzersiz), `algorithm`, `hyperparams {}`, `datasetVersion`, `datasetHash`, `classCounts {}`, `metrics {macroF1, perClass[], confusionMatrix}`, `isActive`, `trainedAt`. Yeniden eğitilen sürümde ayrıca `parentVersion` ve `feedbackCount` bulunur.
- **Karar:** **Yarı yapısal, gömülü metrikler.** Metrikler ve hiperparametreler sürümle birlikte okunur ve sürümden sürüme anahtarları değişebilir.
- **Yazan:** ml-service (seed dokunmaz). **Okuyan:** gateway (modelVersion), stats (`/stats/summary.activeModelVersion`).

```json
{
  "_id": { "$oid": "6650a0000000000000000181" },
  "version": "v1.0",
  "algorithm": "TF-IDF (word + char_wb) + LogisticRegression",
  "hyperparams": { "C": 10.0, "word_ngram": [1, 2], "char_ngram": [3, 5], "classWeight": "balanced", "maxIter": 1000, "seed": 42 },
  "datasetVersion": "dataset_v1",
  "datasetHash": "6162bc25c1146d69f8580e333804c0d8ba56563bd474d26ceaeed571703380b8",
  "classCounts": { "normal": 1602, "advertisement": 1729, "fraud": 207 },
  "metrics": {
    "split": "test",
    "macroF1": 0.9048,
    "fraudRecall": 0.7083,
    "perClass": [
      { "label": "normal", "precision": 0.9885, "recall": 0.9942, "f1": 0.9913, "support": 345 },
      { "label": "advertisement", "precision": 0.9838, "recall": 0.9838, "f1": 0.9838, "support": 371 },
      { "label": "fraud", "precision": 0.7727, "recall": 0.7083, "f1": 0.7391, "support": 24 }
    ],
    "confusionMatrix": [[343, 0, 2], [3, 365, 3], [1, 6, 17]],
    "val": { "macroF1": 0.9346, "fraudRecall": 0.7917 }
  },
  "sklearnVersion": "1.9.1",
  "isActive": true,
  "trainedAt": { "$date": "2026-12-18T16:45:38Z" }
}
```

Metrikler 740 mesajlık test bölmesinden, `val` altındakiler doğrulama bölmesindendir. `classCounts` eğitim bölmesinin sınıf sayılarıdır.

### 2.20 daily_stats (bucket)

- **Amaç:** Günlük ön hesaplanmış sayaçlar. `/stats/summary` bundan okur.
- **Ana alanlar:** `_id` (`'YYYY-MM-DD'`, gün sınırı `Europe/Istanbul`), `date` (o günün İstanbul gece yarısı, UTC olarak), `totals {count, riskScoreSum, label{normal, advertisement, fraud}, riskLevel{low, medium, high}, channel{sms, whatsapp, email}}`, `hourly {"HH": {count, fraud}}`, `updatedAt`.
- **Karar:** **Bucket deseni.** Her analizde `recordAnalysisStats()` günün belgesine `$inc` ile upsert yapar. Böylece summary 50.000 mesajı taramaz, en çok 182 günlük belgeyi okur (26 hafta). `_id` gün dizesidir, bu yüzden upsert anahtarı ek indeks istemez.
- **Yazan:** gateway messages (`recordAnalysisStats()`). **Okuyan:** stats (summary).

```json
{
  "_id": "2026-12-09",
  "date": { "$date": "2026-12-08T21:00:00Z" },
  "totals": {
    "count": 142, "riskScoreSum": 4130,
    "label": { "normal": 88, "advertisement": 33, "fraud": 21 },
    "riskLevel": { "low": 101, "medium": 19, "high": 22 },
    "channel": { "sms": 99, "whatsapp": 29, "email": 14 }
  },
  "hourly": { "09": { "count": 17, "fraud": 4 }, "10": { "count": 21, "fraud": 2 } },
  "updatedAt": { "$date": "2026-12-09T10:59:00Z" }
}
```

### 2.21 risk_events (time-series)

- **Amaç:** Her analiz için bir olay. Haftalık kategori grafiği bundan okur.
- **Ana alanlar:** `ts` (timeField), `meta {label, riskLevel, channel, category}` (metaField), `riskScore`.
- **Karar:** **Zaman serisi koleksiyonu**: `{timeField: 'ts', metaField: 'meta', granularity: 'hours'}`. MongoDB olayları zaman kovalarında sıkıştırarak saklar ve zaman aralığı sorguları hızlıdır. İlk insert'ten önce açılmalıdır, sonradan dönüştürülemez (K4-03). `meta.category` en yüksek ağırlıklı tetikleyicinin `categorySlug` değeridir, tetikleyici yoksa `other` olur (§13.6).
- **Yazan:** gateway messages (`recordAnalysisStats()`). **Okuyan:** stats (weekly-by-category).

```json
{
  "_id": { "$oid": "6650a0000000000000000191" },
  "ts": { "$date": "2026-12-09T09:15:00Z" },
  "meta": { "label": "fraud", "riskLevel": "high", "channel": "sms", "category": "credential-request" },
  "riskScore": 92
}
```

### 2.22 audit_logs

- **Amaç:** Giriş, analiz, ihbar ve admin işlemlerinin denetim izi. REST ucu yoktur.
- **Ana alanlar:** `actorId`, `actorRole`, `action` (`<module>.<işlem>`: `auth.login.success`, `auth.login.failure`, `messages.analyze`, `complaints.create`, `admin.feedback.review`, `admin.settings.update`), `resource {type, id}`, `details {}` (işleme göre değişir; parola ve belirteç **yazılmaz**), `requestId` (gateway'in `crypto.randomUUID()` ile ürettiği UUID; aynı değer `X-Request-Id` başlığında ve hata gövdesinde), `at`.
- **Karar:** **Yalnız ekleme** (append-only). Kayıt güncellenmez ve silinmez. Ayrı bir koleksiyondur, çünkü sınırsız büyür ve okuyanı farklıdır.
- **Yazan:** gateway (Kişi 2'nin `writeAuditLog` yardımcısı: auth, messages, complaints, admin). **Okuyan:** `admin` DB kullanıcısı (mongosh/Compass).

```json
{
  "_id": { "$oid": "6650a0000000000000000201" },
  "actorId": { "$oid": "6650a0000000000000000003" },
  "actorRole": "admin",
  "action": "admin.settings.update",
  "resource": { "type": "settings", "id": "risk.highThreshold" },
  "details": { "before": 70, "after": 75 },
  "requestId": "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d",
  "at": { "$date": "2026-12-09T11:30:00Z" }
}
```

### 2.23 education_contents

- **Amaç:** Bilgilendirme içerikleri (en az 8 belge, seed).
- **Ana alanlar:** `slug` (benzersiz), `title`, `summary`, `body` (Markdown), `categorySlug` → scam_categories.slug, `tags[]`, `publishedAt`, `updatedAt`.
- **Karar:** Serbest metin. Kategoriye slug ile bağlanır. Liste ucu `body` alanını döndürmez (projeksiyon).
- **Yazan:** seed. **Okuyan:** education uçları.

```json
{
  "_id": { "$oid": "6650a0000000000000000211" },
  "slug": "sifre-isteyen-mesajlar",
  "title": "Şifrenizi isteyen mesajlara dikkat",
  "summary": "Bankalar ve kurumlar SMS ile şifre, SMS kodu ya da kart bilgisi istemez.",
  "body": "## Nasıl anlaşılır?\nMesaj aciliyet duygusu yaratır ve bir bağlantıya tıklayıp şifrenizi girmenizi ister...\n\n## Ne yapmalı?\nBağlantıya tıklamayın, kurumu resmi numarasından arayın, mesajı ihbar edin.",
  "categorySlug": "credential-request",
  "tags": ["banka", "şifre", "oltalama"],
  "publishedAt": { "$date": "2026-11-25T08:00:00Z" },
  "updatedAt": { "$date": "2026-11-25T08:00:00Z" }
}
```

### 2.24 settings (anahtar-değer)

- **Amaç:** Çalışırken değiştirilebilen ayarlar. Şimdilik iki anahtar vardır.
- **Ana alanlar:** `_id` (anahtar: `risk.mediumThreshold`, `risk.highThreshold`), `value`, `description`, `updatedBy`, `updatedAt`.
- **Karar:** **Anahtar-değer.** Anahtar doğrudan `_id` alanındadır, bu yüzden okuma ve upsert ek indeks istemez. Gateway değerleri 60 saniye önbellekte tutar. PUT kuralı: 0 < mediumThreshold < highThreshold ≤ 100 (K4-09). MongoDB tek sunucu olduğu için çok belgeli işlem (transaction) yoktur; eşzamanlı iki PUT'un ikisi de eski değere göre geçerli sayılıp kuralı bozmasın diye güncellemeler `risk.thresholdsLock` belgesindeki kısa süreli kilitle (`value {token, until, undo}`, 5 sn) sıraya alınır. Kilit her alınışta `token`'ı bir artırır; sahibi iki eşik belgesini bu numarayla işaretler (`fence`) ve her yazım `{_id, fence: token}` koşulludur. Bu yüzden süresi dolmuş bir sahip, geri alma yazımı dahil, hiçbir şey yazamaz ve 503 döner. Eski değerler yazımdan önce `undo`'da saklanır; `undo`'nun silinip kilidin bırakılması tek atomik güncellemedir. Sahip ondan önce durursa yarım kalan değişikliği sonraki sahip geri alır. Bu belge ayar değildir; GET /admin/settings ve gateway önbelleği yalnız iki eşiği okur.
- **Yazan:** admin settings ucu (ilk değerler seed'den). **Okuyan:** gateway (risk eşikleri; malicious link tabanı `risk.highThreshold`).

```json
[
  { "_id": "risk.mediumThreshold", "value": 40, "description": "medium bandının alt sınırı",
    "updatedBy": null, "updatedAt": { "$date": "2026-11-20T10:00:00Z" } },
  { "_id": "risk.highThreshold", "value": 70, "description": "high bandının alt sınırı; malicious link tabanı",
    "updatedBy": null, "updatedAt": { "$date": "2026-11-20T10:00:00Z" } }
]
```

## 3. Gömülü mü referans mı: karar tablosu

Ölçütler: (1) Birlikte mi okunuyor? (2) Dizi sınırlı mı? (3) 16 MB belge sınırı tehlikede mi? (4) Alt veri bağımsız mı güncelleniyor ya da başka yerden mi okunuyor? (5) Güncellemenin tek belgede atomik kalması gerekiyor mu?

| İlişki | Karar | Gerekçe |
|---|---|---|
| users → preferences | Gömülü (bire bir) | Her zaman kullanıcıyla okunur, küçük ve sabit boyutlu |
| family_groups → members[], invites[] | Gömülü (bire çok) | Grupla birlikte okunur, dizi birkaç elemanlı; davet kabulü tek belgede atomik |
| family_groups.members[].userId → users | Referans | Kullanıcı birden çok gruptadır, profili bağımsız değişir |
| messages → analysis | Gömülü özet + analysis_results'a referans | Liste ekranı `$lookup` istemez; ağır ayrıntı (triggers, steps, probabilities) ayrı belgede |
| messages → links[] | Gömülü | Mesajla yazılır ve okunur, dizi küçük |
| messages → users | Referans (bire çok) | Bir kullanıcının mesaj sayısı sınırsız; gömülse 16 MB sınırına dayanır |
| analysis_results ↔ scam_patterns | Referans dizisi (çoka çok) | İki taraf da bağımsız; kalıp binlerce analizde geçer |
| analysis_results → triggers[], steps[] | Gömülü | Sınırlı diziler, kayıtla okunur |
| complaints → statusHistory[], rawSoapEnvelope | Gömülü | İhbar ekranı birlikte gösterir; durum değişimi `$set` ve `$push` ile atomik |
| complaints ↔ institution_complaints | Bağ yok (iş anahtarı: complaintNo) | Farklı servis ve farklı DB kullanıcısı; SOA sınırı |
| scam_categories → üst kategori | Referans (`parentId`) + ata dizisi (`ancestors[]`) | `$graphLookup` ve tek sorguda alt ağaç |
| scam_patterns, education_contents, complaints, risk_events → kategori | Slug ile bağ | Okunabilir; kategori `_id` değişse bile bağ kopmaz |
| user_feedback → messages | Referans + `messageText` kopyası | ml_service messages'ı okuyamaz (en az yetki) |
| devices, sessions, notifications, audit_logs → users | Referans | Sınırsız büyür; ayrı yaşam döngüsü (TTL, append-only) |
| daily_stats, risk_events | Ön hesaplanmış / zaman serisi | Okuma maliyetini yazma anına taşır |

### İlişki diyagramı

```mermaid
erDiagram
    users ||--o{ messages : "userId"
    users ||--o{ devices : "userId"
    users ||--o{ sessions : "userId"
    devices ||--o{ sessions : "deviceId"
    users ||--o{ family_groups : "ownerId / members[].userId"
    users ||--o{ complaints : "userId"
    users ||--o{ notifications : "userId (alıcı)"
    users ||--o{ user_feedback : "userId"
    users ||--o{ audit_logs : "actorId"
    roles ||--o{ users : "name = role"
    messages ||--|| analysis_results : "messageId"
    messages ||--o| complaints : "messageId"
    messages ||--o{ user_feedback : "messageId"
    analysis_results }o--o{ scam_patterns : "matchedPatternIds[]"
    scam_categories ||--o{ scam_categories : "parentId"
    scam_categories ||--o{ scam_patterns : "slug = categorySlug"
    scam_categories ||--o{ education_contents : "slug = categorySlug"
    complaints ||--|| institution_complaints : "complaintNo (iş anahtarı)"
    complaints }o--|| reported_numbers : "reportedNumber = number"
    notification_templates ||--o{ notifications : "eventType + channel"
    model_versions ||--o{ analysis_results : "version = modelVersion"
    model_versions ||--o{ user_feedback : "version = usedInModelVersion"
    training_samples }o--o| user_feedback : "feedbackId"
```

Diyagrama girmeyenler: `link_checks` ve `blacklisted_domains` (URL ve alan adı üzerinden), `daily_stats` ve `risk_events` (analizlerden türetilir) ve `settings`. Gömülü yapılar (preferences, members[], invites[], analysis, links[], statusHistory[], triggers[], steps[]) koleksiyon olmadıkları için kutu olarak değil, kendi belgelerinin içinde gösterilir (§2).

## 4. Servis–koleksiyon sahiplik matrisi

Kaynak §8 ve §13. **Y** = yazar (insert/update/delete), **O** = okur, **Y/O** = ikisi. Gateway modülleri ayrı sütunlardır; hepsi `gateway_rw` DB kullanıcısıyla bağlanır. "Kişi" sütunu, kaydı yazan modülün ya da servisin sahibidir.

| Koleksiyon | auth | messages | complaints | family | notifications (modül) | stats | education | admin | link-check | notification (servis) | complaint-soap | ml-service | seed | admin DB kullanıcısı |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| users | Y/O | | | O | Y (preferences) | | | | | O | | | Y | |
| roles | O | | | | | | | | | | | | Y | |
| family_groups | | | | Y/O | | | | | | O | | | Y | |
| devices | Y/O | | | | | | | | | | | | Y | |
| sessions | Y/O | | | | | | | | | | | | Y | |
| messages | | Y/O | O | O | | O | | O | | | | | Y | |
| analysis_results | | Y/O | O | | | O | | | | | | | Y | |
| link_checks | | | | | | | | | Y/O | | | | Y | |
| scam_categories | | | | | | O | | | | | | | Y | |
| scam_patterns | | O | | | | | | | | | | O | Y | |
| reported_numbers | | O | Y/O | | | O | | | | | | | Y | |
| blacklisted_domains | | | | | | O | | | Y/O | | | | Y | |
| complaints | | | Y/O | | | O | | | | | | | Y | |
| institution_complaints | | | | | | | | | | | Y/O | | Y | |
| notifications | | | | | O | | | | | Y/O | | | Y | |
| notification_templates | | | | | | | | | | O | | | Y | |
| user_feedback | | Y | | | | | | Y/O | | | | Y/O (usedInModelVersion) | Y | |
| training_samples | | | | | | | | | | | | Y/O | | |
| model_versions | | O | | | | O | | | | | | Y/O | | |
| daily_stats | | Y | | | | O | | | | | | | Y | |
| risk_events | | Y | | | | O | | | | | | | Y | |
| audit_logs | Y | Y | Y | | | | | Y | | | | | Y | O |
| education_contents | | | | | | | O | | | | | | Y | |
| settings | | O | | | | | | Y/O | | | | | Y | |

Denetim: 24 satırın her birinde en az bir Y ve en az bir O vardır. `training_samples` ve `model_versions` satırlarında seed yazmaz, aktarım yalnız Kişi 1'dedir. `notifications` koleksiyonunu (readAt dahil) yalnız notification servisi yazar. Seed yalnız demo geçmişi için doldurur (K4-05). `audit_logs` koleksiyonunu gateway yazar, `admin` DB kullanıcısı okur. `complaint-soap` yalnız `institution_complaints` koleksiyonuna dokunur.

## 5. "5 farklı veri modeli" = belge modelleme biçimleri (NoSQL 4)

Bu, ekibin yorumudur (§13.2). İster en az 5 biçim istiyor, bizde 9 biçim var. Her satırdaki sorgu `db/evidence/data-model-samples.mongosh.js` içinde örnek belgeler üzerinde çalıştırıldı. Çıktısı [`02-data-model/samples-and-patterns.txt`](../evidence/mongo/02-data-model/samples-and-patterns.txt) dosyasındadır. K4-03'te aynı sorgular gerçek şemalı koleksiyonlarda tekrar çalıştırılacak.

| # | Modelleme biçimi | Bizdeki örnek | Kanıt sorgusu |
|---|---|---|---|
| 1 | Bire bir gömülü | `users.preferences` | `db.users.find({'preferences.notifications.inApp': true}, {email: 1, preferences: 1})` |
| 2 | Bire çok gömülü | `messages.links[]`, `family_groups.members[]` | `db.messages.find({links: {$elemMatch: {verdict: 'malicious'}}})` · `db.family_groups.aggregate([{$unwind: '$members'}, {$match: {'members.role': 'guardian'}}])` |
| 3 | Bire çok referanslı | `messages` → `users` | `db.messages.aggregate([{$lookup: {from: 'users', localField: 'userId', foreignField: '_id', as: 'user'}}, {$group: {_id: {$first: '$user.email'}, messageCount: {$sum: 1}}}])` |
| 4 | Çoka çok | `analysis_results.matchedPatternIds` ↔ `scam_patterns` | `db.analysis_results.aggregate([{$lookup: {from: 'scam_patterns', localField: 'matchedPatternIds', foreignField: '_id', as: 'patterns'}}])` |
| 5 | Ağaç | `scam_categories` | `db.scam_categories.find({ancestors: 'phishing'})` · `$graphLookup` (`connectFromField: '_id'`, `connectToField: 'parentId'`) |
| 6 | Bucket | `daily_stats` | `db.daily_stats.updateOne({_id: '2026-12-09'}, {$inc: {'totals.count': 1, ...}}, {upsert: true})` |
| 7 | Polimorfik | `messages` (kanala göre) | `$objectToArray` ile her kanalın ortak çekirdek dışındaki alanları: sms → senderKind, countryCode; whatsapp → countryCode; email → senderDomain |
| 8 | Zaman serisi | `risk_events` | `db.getCollectionInfos({name: 'risk_events'})[0].type === 'timeseries'` · `$group` `meta.category` |
| 9 | Anahtar-değer | `settings` | `db.settings.find({_id: {$in: ['risk.mediumThreshold', 'risk.highThreshold']}})` |

## 6. Enum girdisi (`docs/enums.md`)

ORT-02'de birleştirilen `enums.md`, Mongo tarafının bütün enum'larını zaten taşıyor ve bu belgedeki örnekler onunla birebir aynı. Bu kartla `enums.md` dosyasına "Mongo'ya özgü değerler (K4-02)" bölümü eklendi. Bu bölüm daha önce yalnız kart metinlerinde geçen değerleri tek tabloya toplar:

- `messages.senderKind`
- `blacklisted_domains.source`
- `training_samples.source` ve `split` (Kişi 1)
- `audit_logs.action`
- `daily_stats` sayaç anahtarları

## 7. KVKK notu

- **Numara maskeleme:** telefon numaraları veritabanında tam saklanır (ihbar ve sayaç bunlara dayanır). Kullanıcıya ve rapora dönen her çıktıda maskelenir: `+90 5** *** ** 47`. Bunu `top-reported-numbers` pipeline'ı `$concat` + `$substrCP` ile, mongosh kanıtı `maskPhone()` UDF'siyle yapar (K4-06, K4-07). analyst_ro kullanıcısı `users` yerine maskeli `v_users_masked` görünümünü görür (K4-11).
- **Parola:** yalnız bcrypt özeti (`passwordHash`). Yenileme belirtecinin de yalnız SHA-256 özeti saklanır (`sessions.refreshTokenHash`). `User.toSafeJSON()` özeti yanıttan çıkarır (K4-04).
- **Seed verisi:** gerçek kişi verisi içermez. Adlar faker ile üretilir, e-postalar `example.com`, alan adları `.example`/`.test`, numaralar kurgusaldır.
- **Guardian'ın gördüğü:** guardian varsayılan olarak yalnız risk özetini görür. Mesaj metni yalnız korunan kişinin `users.preferences.shareMessageText = true` tercihiyle ve yalnız GET /family-alerts yanıtında eklenir.
- **Bildirimler:** `notifications.payload` ve e-posta mesaj metnini ve şüpheli linki **taşımaz**. Yalnız `messageId`, risk puanı, risk düzeyi ve etiket taşır (örnek §2.15).
- **Geri bildirim kopyası:** `user_feedback.messageText` alanını yalnız admin ucu (GET /admin/feedback) ve `ml_service` DB kullanıcısı okur. analyst_ro okuyamaz (K4-11).
- **Denetim izi:** `audit_logs.details` parola, belirteç ya da mesaj metni içermez.
- **Kurum kopyası:** `institution_complaints.messageText` yalnız ihbar edilen mesajı taşır ve yalnız complaint_soap_rw okur.

## 8. ORT-03 girdisi

**Karara bağlananlar** (soru olarak sorulmaz, bu belgede karar olarak geçer):

- "Veri kümeleme" aggregation pipeline demektir; cluster ya da replica set kurulmaz (hocanın cevabı).
- "5 farklı veri modeli" belge modelleme biçimleri olarak yorumlanır ve dokuz biçim kanıtlanır (§5, ekip yorumu).
- Koleksiyon sayımı 23 collection + 1 timeseries = 24'tür, `system.*` ve view sayılmaz. Örnek yüklemede doğrulandı.

**Mongo tarafında hâlâ açık iki soru:**

1. İsterdeki "en az 2 iç içe koleksiyon" gömülü belge ve dizi mi demek? Biz böyle yorumluyoruz ve 6 gömülü yapı gösteriyoruz: `preferences`, `analysis`, `links[]`, `members[]`, `invites[]`, `statusHistory[]`.
2. "Kullanıcı tanımlı fonksiyon" için `$function` yeterli mi? Cevap gelene kadar `$function`, `$accumulator` ve kabuk yardımcıları birlikte kanıtlanır (K4-07).

## 9. OpenAPI girdisi (Kişi 2'ye)

`contracts/openapi/gateway.yaml` henüz yok ve sahibi Kişi 2'dir. Bu yüzden stats (4), education (2) ve admin (4) gruplarındaki 10 ucun şema taslağı ve örnek yanıtları ayrı bir dosyada verildi: [`openapi-k4-endpoints.yaml`](openapi-k4-endpoints.yaml). Dosya tek başına geçerli bir OpenAPI 3.0 belgesidir: `paths` ve `components` bölümleri Kişi 2'nin dosyasına aynen taşınabilir. Kişi 2'nin sahte yanıtları ve Kişi 5'in sahte API'si buradaki `example` değerlerini kullanabilir. Kişi 2 bu 10 ucu #75'te `contracts/openapi/gateway.yaml` içine taşıdı (ortak `Error`, `PageEnvelope`, `IdPath` bileşenleri ve `x-owner`, `x-role`, `x-permission` alanlarıyla). **#75 birleştikten sonra tek kaynak `gateway.yaml` dosyasıdır**; bu dosya yalnız K4-02 girdisinin kaydı olarak kalır, K4-08 ve K4-09 değişiklikleri `gateway.yaml`'a PR ile yapılır.

## 10. Açık noktalar ve sonraki kartlara notlar

- **ml_service ve scam_categories (kapandı):** Kişi 1 PR #73'te doğruladı: ml-service bu koleksiyonu okumuyor, kategoriyi `scam_patterns.categorySlug` alanından alıyor. Bu yüzden ml_service yetki listesi değişmez (en az yetki). `decisions.md` §8 ve `mongo-design.md` tablosundaki "ml-service kategori kodları" ifadesi bu PR'da kaldırıldı.
- **`clientReferenceNo` biçimi:** mesaj kimliği (24 hex). Kişi 2 onayladı, Kişi 3'ün onayı bekleniyor.
- **Analiz akışı audit_logs yazar mı? Karar (Kişi 4, 2026-12-26): yazar.** Gateway her analizde bir `messages.analyze` kaydı ekler (`gateway/src/modules/messages/analysis.js`). Kayıt kimin hangi mesajı ne zaman analiz ettirdiğini tutar; `details` boştur, mesaj metni ve analiz sonucu yazılmaz. 2026-12-10 tarihli ilk karar, veri tekrarını önlemek için "yazmaz" idi. K2-08 bu kaydı yazacak biçimde birleştiği için belge koda uyduruldu. Seed bu kaydı üretmez.
- **`users.phone` kaldırıldı:** sözleşmede, kayıt ve profil uçlarında ve ekranlarda telefon alanı yok, yazan olmayacaktı. KVKK açısından da gereksiz kişisel veri. `mongo-design.md` satırı da düzeltildi.
- **Kategori ağacının üst seviyeleri:** örnekteki `phishing` ve `bank-phishing` gösterim amaçlıdır. Kesin ağaç K4-05 seed'inde kurulur ve yedi yaprak slug değişmez.
- **Özet biçimi:** SHA-256 özetleri (`textHash`, `datasetHash`, `urlHash`, `refreshTokenHash`) önek olmadan 64 karakterlik küçük harfli hex olarak saklanır (`hashlib.sha256(...).hexdigest()` / `crypto.createHash('sha256').digest('hex')`). İstisna `devices.deviceKey`: kaynağı ayırt etmek için öneklidir (`ua-sha256:` + 64 hex) ya da istemcinin gönderdiği `deviceId` değeridir.
- **Sürüm davranışı:** 7.0'da time-series koleksiyonunun `getCollectionInfos` çıktısı `type: 'timeseries'` olarak görüldü ve sayım betiği `system.buckets.*` satırını eledi (çıktı §5). Time-series koleksiyonunda `$jsonSchema` desteği K4-03'te denenecek.
