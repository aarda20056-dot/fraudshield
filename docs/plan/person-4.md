# Kişi 4 — MongoDB

## [K4-01] MongoDB 7.0'ı auth açık kur; db/ iskeletini ve 7 kullanıcıyı aç

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 9: Yetkilendirme (auth açık kurulum ve servis kullanıcıları); Destek
- **Bağımlılık:** ORT-01 (depo iskeleti ve .env.example); Kişi 2 (docker-compose.yml)

Mongo servisinin compose bloğunu (imaj `mongo:7.0`, adlandırılmış volume, `db/init` bağlaması, healthcheck) hazırlayıp Kişi 2'nin `docker-compose.yml` dosyasına PR ile ver; dosyanın sahibi Kişi 2'dir. Veritabanı adı `fraudshield`, kurulum tek düğümdür (standalone): hocanın cevabına göre 'veri kümeleme' aggregation pipeline demektir, cluster ya da replica set kurulmaz; çok belgeli transaction olmadığı için her yazma tek belgelik atomik işlem olarak tasarlanır. DECISIONS §8'deki 7 veritabanı kullanıcısını ilk günden aç ki her servisin bağlantı dizesi baştan sabit olsun; şimdilik geniş yerleşik rol verilir, en az yetkiye K4-11'de inilir. Init betikleri yalnızca veri klasörü boşken çalışır; değişiklikten sonra `docker compose down -v` gerekir. Sürüm 7.0'da kalır; 8.x'in `$function`/`$accumulator` için kullanımdan kaldırma uyarısı verdiği bilgisi doğrulanacak.

**Yapılacaklar**

- [ ] Klasörleri aç: `db/init`, `db/seed`, `db/aggregations`, `db/evidence` (mongosh kanıt betikleri), `docs/nosql` (belgeler) ve `docs/evidence/mongo` (kanıt çıktıları); ORT-01 iskeletine uy
- [ ] Compose mongo bloğunu yaz: `mongo:7.0`, `mongo_data:/data/db`, `./db/init:/docker-entrypoint-initdb.d:ro`, `mongosh --eval 'db.runCommand({ping:1})'` healthcheck'i; Kişi 2'ye PR aç
- [ ] `db/init/00-users.js`: kök kullanıcı `admin` (`MONGO_INITDB_ROOT_USERNAME=admin`); `fraudshield` veritabanında gateway_rw, link_check_rw, notification_rw, complaint_soap_rw, ml_service (geçici `readWrite`) ve analyst_ro (geçici `read`)
- [ ] Parolaları betiğe gömme, ortam değişkeninden oku (mongosh init betiğinde `process.env` okunabildiği doğrulanacak; olmazsa `.sh` + `mongosh --eval`)
- [ ] ORT-01'deki `.env.example` dosyasına PR ile ekle: MONGO_ADMIN_PASSWORD ve her servis için `mongodb://<kullanıcı>:<parola>@mongo:27017/fraudshield?authSource=fraudshield` biçiminde kendi MONGO_URI değeri
- [ ] mongosh ile `admin` ve `gateway_rw` olarak bağlan; `db.runCommand({ping:1})`, `db.version()`, `db.getUsers()` çıktılarını `docs/evidence/mongo/01-setup/` altına kaydet
- [ ] Auth kanıtı: kimliksiz `db.getCollectionNames()` ve yanlış parolalı bağlantı reddediliyor; Compass bağlantısını kur, ekran görüntüsünü al
- [ ] `docs/nosql/setup.md`: 10-15 satırlık kurulum, sıfırlama (`down -v`), bağlantı dizeleri, standalone kararı ve 7.0 sürüm notu

**Teslim ölçütü:** Temiz klonda `docker compose up -d mongo` sonrası servis healthy; `fraudshield` veritabanında 6 servis kullanıcısı, admin veritabanında `admin` var (toplam 7); kimliksiz komut reddediliyor; mongosh ve Compass kanıtları `docs/evidence/mongo/01-setup/` altında; en az iki ekip üyesi kendi makinesinde bağlandı.

## [K4-02] Veri modeli belgesini yaz: 24 koleksiyon, sahiplik, örnek belgeler

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 1: Yarı yapısal/yapısal olmayan veri modelleri; NoSQL 4: En az 5 veri modeli (tasarım)
- **Bağımlılık:** ORT-02 (sözleşme toplantısı; bu kart ona girdi verir), ORT-03 (hocaya sorular); Kişi 1 (etiketler, scam_patterns ve model alanları), Kişi 2 (REST alan adları, OpenAPI taslağı), Kişi 3 (ihbar ve bildirim alanları)

`docs/nosql/data-model.md` belgesini yaz: DECISIONS §8'deki 24 koleksiyonun her biri için amaç, ana alanlar, gömülü/referans kararı ve gerekçesi, yazan servis ve okuyan/kullanım yeri. Projedeki yarı yapısal verileri (kanala göre değişen `messages`, `link_checks.rawResponse`, `audit_logs.details`, `notifications.payload`, `settings.value`) ve yapısal olmayan verileri (`messages.text`, `training_samples.text`, `education_contents.body`, `complaints.rawSoapEnvelope`) tek tek tanımla. '5 farklı veri modeli' isteri §13.2'deki ekip yorumuyla karşılanır: belgede '5 farklı veri modeli = belge modelleme biçimleri' başlığı altında dokuz satırlık tablo yer alır. Bu belge ortak sözlüğün (`docs/decisions.md`) Mongo girdisidir ve ORT-02'de dondurulur; adlar DECISIONS'taki İngilizce adlardır ve şema kartı (K4-03) dondurmadan önce başlamaz. Başlangıç noktası `plan/mongo_tasarim.md`.

**Yapılacaklar**

- [ ] Yarı yapısal / yapısal olmayan veri envanteri tablosu: veri | kaynak | biçim | koleksiyon.alan | neden bu sınıfta (en az 8 satır)
- [ ] 24 koleksiyonun her biri için örnek belge (JSON); `messages` için sms, whatsapp ve email olmak üzere üç ayrı örnek; §13.3 biçimleri birebir: `users.preferences {notifications{email, inApp}, shareMessageText}`, `family_groups.invites[] {email, token, role, expiresAt, acceptedAt}`, `scam_patterns {code, categorySlug, type, pattern, weight, isActive}`, `user_feedback` içinde `messageText` ve `usedInModelVersion`, `complaints.rawSoapEnvelope {request, response}`
- [ ] Gömülü mü referans mı karar tablosu ve gerekçeleri (birlikte mi okunuyor, dizi sınırlı mı, 16 MB sınırı); ilişki diyagramını Mermaid ile çiz
- [ ] Servis-koleksiyon sahiplik matrisi (§8'den): gateway modülleri, link-check, notification, complaint-soap, ml-service ve seed × 24 koleksiyon × okur/yazar; her satırda en az bir yazan ve bir okuyan olsun; `notifications`'ı (readAt dahil) yalnız notification yazar, `audit_logs`'u gateway yazar ve `admin` DB kullanıcısı okur
- [ ] ORT-02'de birleştirilen `docs/enums.md` için enum girdisi: channel (sms | whatsapp | email), label (normal | advertisement | fraud), riskLevel (low 0-39, medium 40-69, high 70-100), `complaints.status`, kurum durumları, `notifications.status` ve bildirim kanalı (email | in_app), eventType, verdict/source, role (user | admin), üyelik rolü (protected | guardian), `user_feedback.status`, `steps[].name`
- [ ] '5 farklı veri modeli = belge modelleme biçimleri' tablosu (dokuz satır): bire bir gömülü (users.preferences), bire çok gömülü (messages.links[], family_groups.members[]), bire çok referanslı (messages → users), çoka çok (analysis_results.matchedPatternIds ↔ scam_patterns), ağaç (scam_categories), bucket (daily_stats), polimorfik (messages, kanala göre), zaman serisi (risk_events), anahtar-değer (settings); her satırda kanıt sorgusu
- [ ] ORT-03 girdisi: Mongo tarafında hâlâ açık iki soruyu yaz ('iç içe koleksiyon = gömülü belge/dizi mi', '`$function` yeterli mi'); karara bağlananları (kümeleme = aggregation, 5 veri modeli yorumu, 23 + 1 sayımı) soru olarak yazma, belgede karar olarak geçir
- [ ] KVKK notu: numara maskeleme, parola özeti (bcrypt), seed veride gerçek kişi verisi olmaması, guardian'ın mesaj metnini yalnızca `users.preferences.shareMessageText = true` ise görmesi, `notifications.payload` ve e-postanın mesaj metni taşımaması, `user_feedback.messageText` kopyasını yalnız admin ucu ve ml_service'in okuması
- [ ] OpenAPI girdisi: Kişi 2'nin `contracts/openapi/gateway.yaml` taslağına stats (4), education (2) ve admin (4) uçlarının istek/yanıt şeması taslağını ve birer örnek yanıtı PR ile ver (stats parametreleri `weeks` ve `limit`; `/stats/summary` yanıtı `{weeks, total, byLabel, byRiskLevel, fraudRate, activeModelVersion}`; liste zarfı `{items, page, limit, total}`; `/admin/settings` anahtarları `risk.mediumThreshold` ve `risk.highThreshold`); Kişi 2'nin sahte yanıtları ve Kişi 5'in sahte API'si bu örnekleri kullanır, şemaların son hali K4-08 ve K4-09'daki OpenAPI adımlarında verilir

**Teslim ölçütü:** `docs/nosql/data-model.md` depoda; 24 koleksiyonun 24'ü için örnek belge var ve §13.3'teki alan biçimleriyle birebir; envanter tablosu en az 8 satır; sahiplik matrisi §8 ile birebir ve boş satırı yok; dokuz satırlık modelleme biçimi tablosu belgede; stats, education ve admin gruplarındaki 10 ucun şema taslağı ve örnek yanıtları Kişi 2'nin OpenAPI taslağına PR olarak girdi; enum girdisi `docs/enums.md` PR'ına eklendi ve ORT-02'de Kişi 1, Kişi 2, Kişi 3 onayladı.

## [K4-03] 24 koleksiyonu $jsonSchema doğrulayıcı ve özel tiplerle oluştur

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 2: En az 20 koleksiyon; NoSQL 4: En az 5 veri modeli
- **Bağımlılık:** K4-01, K4-02; ORT-02 (sözlük dondurulduktan sonra başlar); Kişi 1 (training_samples, model_versions alanları), Kişi 3 (institution_complaints, notifications alanları)

`db/init/01-collections.js` betiğinde 23 koleksiyonu `db.createCollection(name, {validator: {$jsonSchema: {...}}, validationLevel: 'strict', validationAction: 'error'})` ile, 24. koleksiyon `risk_events`'i time-series olarak oluştur. Time-series koleksiyonu ilk insert'ten önce açılmalıdır, sonradan dönüştürülemez ve doğrulayıcı kabul etmeyebilir (doğrulanacak). Enum'lar ORT-02'de dondurulan sözlükten gelir: channel sms | whatsapp | email, label normal | advertisement | fraud, riskLevel low | medium | high (dördüncü bant yok), `complaints.status` pending | received | in_review | resolved | rejected | failed, `notifications.status` queued | sent | failed. Tuzaklar: sayılar için `bsonType: 'number'` yaz, `additionalProperties: false` kullanırsan `_id` ve Mongoose'un `__v` alanını listele, tarihleri `date` tipinde sakla (yoksa TTL ve hafta gruplaması çalışmaz). Bu aşamada doğrulama yalnızca mongosh ve küçük sabit belgelerle yapılır.

**Yapılacaklar**

- [ ] `ensureCollection(name, schema)` yardımcısı: koleksiyon yoksa `createCollection`, varsa `db.runCommand({collMod: name, validator: ...})`; betik tekrar çalıştırılabilir olsun
- [ ] 12 şema: users, roles (`permissions[]` `<module>:<action>` biçiminde), family_groups, devices, sessions, messages, analysis_results, link_checks, scam_categories {slug, name, parentId, ancestors[], level}, scam_patterns {code, categorySlug, type: keyword | regex, pattern, weight, isActive}, reported_numbers, blacklisted_domains
- [ ] 11 şema: complaints (`complaintNo` biçimi `CMP-<yıl>-<8 karakter>`), institution_complaints, notifications, notification_templates, user_feedback (`messageText` ve `usedInModelVersion` dahil), training_samples, model_versions (son ikisinin alanları Kişi 1'den), daily_stats, audit_logs, education_contents, settings (`_id` anahtar: risk.mediumThreshold, risk.highThreshold)
- [ ] Gömülü yapıların iç şemaları: `messages.analysis` {label, riskScore 0-100, riskLevel, modelVersion}, `messages.links[]` {url, verdict, source (null olabilir)}, `family_groups.members[]` {userId, role: protected | guardian, joinedAt} ve `invites[]` {email, token, role, expiresAt, acceptedAt}, `users.preferences` {notifications{email, inApp}, shareMessageText}, `complaints.statusHistory[]` ve `rawSoapEnvelope` {request, response}, `analysis_results.steps[]` {name, durationMs}
- [ ] `risk_events`: `{timeseries: {timeField: 'ts', metaField: 'meta', granularity: 'hours'}}`; TTL indeksleri (`sessions.expiresAt` 7 günlük yenileme belirteci için, `link_checks.expiresAt`; `expireAfterSeconds: 0`); upsert'lerin dayandığı benzersiz indeksler (`users.email`, `link_checks.urlHash`, `reported_numbers.number`, `scam_patterns.code`, `scam_categories.slug`, `complaints` {userId, messageId}, `institution_complaints.complaintNo` ve `clientReferenceNo`, `devices` {userId, deviceKey}, `training_samples.textHash`, `model_versions.version`) ve Kişi 1'in aktarımı için `training_samples` {label, split} bileşik indeksi
- [ ] Negatif test `db/evidence/validator-test.mongosh.js`: 23 koleksiyonun her birine 1 geçerli 1 geçersiz belge; geçersizde kod 121 (DocumentValidationFailure) ve `errInfo`; sözlük dışı bir channel, riskLevel ya da label değerinin reddedildiğini ayrıca göster
- [ ] Sayım kanıtı `db/evidence/count-collections.mongosh.js`: `db.getCollectionInfos({type: 'collection'})` adlarından `system.` ile başlayanları (system.buckets.risk_events, system.views) ele → 23 collection; `risk_events` `type: 'timeseries'` olarak ayrı satırda → 23 + 1 = 24; view sayılmaz (7.0'daki çıktı biçimi betikte doğrulanacak)
- [ ] Modelleme biçimi kanıtı (sabit belgelerle): K4-02'deki '5 farklı veri modeli = belge modelleme biçimleri' tablosunun dokuz satırının her biri için bir mongosh sorgusu (ör. polimorfik `messages` 3 kanal, ağaç `scam_categories.ancestors`, bucket `daily_stats` `$inc` upsert, çoka çok `matchedPatternIds` → `$lookup` scam_patterns, time-series insert); TTL silmesinin yaklaşık 60 sn içinde gözlenmesi
- [ ] Opsiyonel: GridFS `evidence` bucket'ına betikle 1 dosya yükle ve indir (sha256 aynı); koleksiyon sayısına dahil etme

**Teslim ölçütü:** Sıfırdan `docker compose up` sonrası sayım betiği tam 24 ad listeliyor (23 collection + 1 timeseries; system.* ve view hariç); 23 koleksiyonun 23'ünde doğrulayıcı tanımlı; validator-test betiğindeki tüm geçersiz belgeler 121 koduyla reddediliyor, geçerliler kabul ediliyor; dokuz modelleme biçiminin dokuzu birer mongosh sorgusuyla kanıtlandı (ister en az 5); çıktılar `docs/evidence/mongo/03-collections/` altında.

## [K4-04] packages/db-models: Mongoose modelleri ve gömülü alt şemalar

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 3: En az 2 iç içe koleksiyon; NoSQL 4: En az 5 veri modeli (polimorfik model)
- **Bağımlılık:** K4-03; Kişi 2 (workspace düzeni, paketin gateway'e alınması, recordAnalysisStats çağrısı)

Ortak Mongoose modellerini `packages/db-models/` paketinde yaz; gateway, link-check ve notification bu paketi kullanır. Python ile yazılan ml-service ve kurum benzetimi complaint-soap kullanmaz (complaint-soap kendi veri katmanıyla yazar, `decisions.md` §13.7, #95); `institution_complaints` modeli seed (K4-05) ve fark betiği için pakette yine vardır. Her modelde koleksiyon adını `{collection: 'user_feedback'}` gibi açıkça ver, yoksa Mongoose adı kendisi çoğullaştırıp 25. bir koleksiyon açar. İç içe yapıları `{_id: false}` alt şemaları olarak tanımla; polimorfik `messages` için `discriminatorKey: 'channel'` (sms | whatsapp | email) kullan. İndeks ve doğrulayıcıların tek kaynağı init betikleridir: bağlantıda `autoIndex: false` ve `autoCreate: false` olmalı, aksi halde `risk_events` normal koleksiyon olarak açılabilir. `recordAnalysisStats()` yardımcısı bu pakettedir ve Kişi 2'nin messages modülü çağırır; riskLevel ise bu pakette hesaplanmaz, yalnızca gateway hesaplar ve modele hazır değer olarak verir.

**Yapılacaklar**

- [ ] Paket iskeleti: `packages/db-models/package.json`, npm workspaces ile servislere bağlama (Kişi 2 ile), `connect(uri)` yardımcısı (`autoIndex: false`, `autoCreate: false`, bağlantı ve kopma logları)
- [ ] Alt şemalar (hepsi `_id: false`): AnalysisSummary, Link, Member, Invite {email, token, role, expiresAt, acceptedAt}, Preferences {notifications{email, inApp}, shareMessageText}, StatusEntry, Step {name, durationMs}
- [ ] 24 model ve toplu dışa aktarım; `timestamps: true`; yarı yapısal alanlar (`details`, `rawResponse`, `payload`, `hyperparams`, `settings.value`) `Schema.Types.Mixed` ve `markModified` notu
- [ ] Message discriminator'ları: SmsMessage, WhatsappMessage, EmailMessage; kanala özel alanlar `sender` değerinden türetilir (ör. senderKind, countryCode, senderDomain)
- [ ] `enums.js`: LABELS, RISK_LEVELS, CHANNELS (sms, whatsapp, email), NOTIFICATION_CHANNELS (email, in_app), EVENT_TYPES, COMPLAINT_STATUSES, NOTIFICATION_STATUSES, VERDICTS, LINK_SOURCES, ROLES, MEMBER_ROLES, FEEDBACK_STATUSES, STEP_NAMES (classify, link_check, reported_number, persist, notify); `$jsonSchema` enum'ları da aynı dosyadan üretilsin (tek kaynak)
- [ ] Yardımcılar: `User.toSafeJSON()` (passwordHash'i çıkarır) ve `recordAnalysisStats({label, riskLevel, riskScore, channel, category, at})` (`daily_stats` `$inc` upsert + `risk_events` insert; gün sınırı `Europe/Istanbul`; Kişi 2'nin messages modülü `persist` adımında çağırır; `category` çağırandan hazır gelir: en yüksek ağırlıklı tetikleyicinin `categorySlug` değeri, tetikleyici yoksa `other`; `risk_events.meta.category` alanına yazılır)
- [ ] Birim testleri (test veritabanı ya da mongodb-memory-server; sürüm uyumu doğrulanacak): üye ekle/çıkar, davet ekle ve `acceptedAt` yaz, mesaja link ekle, `statusHistory` kaydı ekle, discriminator ayrımı, `recordAnalysisStats()` iki çağrıda sayaç 2
- [ ] Mongoose şeması ↔ `$jsonSchema` fark betiği (alan ve enum karşılaştırması) ve README: kullanım örneği, `recordAnalysisStats()` imzası, `.lean()` ve `select()` kuralı

**Teslim ölçütü:** `npm test -w packages/db-models` en az 8 testle geçiyor; 24 model init betiğiyle açılmış veritabanına bağlanınca hiçbir yeni koleksiyon ya da indeks oluşmuyor (öncesi/sonrası `getCollectionInfos` aynı); 6 gömülü yapı (preferences, analysis, links[], members[], invites[], statusHistory[]) test belgelerinin `findOne()` çıktısında görülüyor; fark betiği 0 fark raporluyor; `recordAnalysisStats()` imzası README'de ve Kişi 2'ye bildirildi.

## [K4-05] Seed betiğini yaz; mongosh CRUD betikleriyle dört işlemi kanıtla

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 5: CRUD; NoSQL 2: En az 20 koleksiyon (dolu ve ilişkili)
- **Bağımlılık:** K4-03, K4-04; Kişi 1 (services/ml-service/patterns/scam_patterns.json), Kişi 3 (bildirim şablonu metinleri)

`db/seed/seed.js` (Node + @faker-js/faker, tekrarlanabilirlik için `faker.seed(42)`) 22 koleksiyonu ilişkileri tutarlı veriyle doldurur; `training_samples` ve `model_versions` koleksiyonlarına dokunmaz, onları yalnızca Kişi 1 aktarır. `scam_patterns` elle yazılmaz; Kişi 1'in dışa aktardığı `services/ml-service/patterns/scam_patterns.json` dosyasından alanları değiştirmeden yüklenir. `db/evidence/crud.mongosh.js` içinde Create, Read, Update ve Delete için çalışır örnekler yaz; her örneğin başına DECISIONS §3'teki hangi uca karşılık geldiğini yorum olarak ekle. Bu aşamanın teslimi mongosh çıktısıdır; aynı işlemlerin API üzerinden izi K4-09 ve K4-11'de alınır. Tuzaklar: sıfırlarken `drop()` değil `deleteMany({})` kullan (drop doğrulayıcı ve indeksleri de siler); boş filtreli `updateMany`/`deleteMany` tüm koleksiyonu etkiler.

**Yapılacaklar**

- [ ] Referans veri: roles (user, admin + `<module>:<action>` biçiminde permissions[]; liste Kişi 2'nin yetki ara katmanıyla aynı), settings (`risk.mediumThreshold` = 40, `risk.highThreshold` = 70), scam_categories (3 seviye, yaklaşık 25; kalıp dosyasındaki her categorySlug bir `slug` olarak bulunur; ayrıca tetikleyicisi olmayan analiz ve ihbarlar için `other` kategorisi), notification_templates (3 eventType × 2 kanal: email, in_app; metinler Kişi 3'ten), education_contents (en az 8), blacklisted_domains (`.example`/`.test` uzantılı), scam_patterns (dosyadan)
- [ ] Hacim verisi: 200 users, 60 family_groups (kurucu `protected`, davetliler `guardian`; kabul edilmiş ve bekleyen invites[]), 50.000 messages (%70 sms, %20 whatsapp, %10 email; %60 normal, %25 advertisement, %15 fraud) ve analysis_results, link_checks, complaints + institution_complaints (`CMP-<yıl>-<8 karakter>`), notifications, user_feedback (`messageText` kopyasıyla), reported_numbers, audit_logs, 180 günlük daily_stats + risk_events; `insertMany(..., {ordered: false})` ile 5.000'lik partiler
- [ ] Bayraklar: `--reset` (deleteMany), `--small` (onda bir hacim), `--reference-only` (yalnız referans veri; yalnızca testlerde kullanılır, demo veritabanı tam seed ile kurulur); bilinen parolalı demo hesapları (`--reference-only` dahil her koşuda oluşur): demoda grubu kurup protected olacak 1 user, daveti kabul edip guardian olacak 1 user (ikisi seed'de hiçbir family_groups kaydının üyesi değildir; demo 'aile daveti → kabul' adımıyla başlar), 1 admin
- [ ] Tutarlılık betiği: yetim referans 0; `daily_stats` toplamları = `analysis_results` sayıları; her riskLevel kendi riskScore bandında; her `scam_patterns.categorySlug`, `risk_events.meta.category` ve `complaints.category` değeri bir `scam_categories.slug` (`other` dahil); `notifications.payload` içinde mesaj metni yok; training_samples ve model_versions sayıları seed öncesi/sonrası aynı; koleksiyon başına belge sayısı tablosu
- [ ] Create ve Read örnekleri: `insertOne`, `insertMany`; projeksiyon, `$in`, `$gte`, `$regex`, `links: {$elemMatch: {verdict: 'malicious'}}`, sıralama + sayfalama, `countDocuments`, `distinct`
- [ ] Update örnekleri: `$set`, `$inc`, `$push` (`complaints.statusHistory`), `arrayFilters` (`'invites.$[i].acceptedAt'`), `upsert` + `$setOnInsert` (reported_numbers, settings anahtarları), `findOneAndUpdate` (user_feedback pending → approved), `bulkWrite`
- [ ] Delete örnekleri: `deleteOne`, `deleteMany`, `$pull` ile üye çıkarma; kullanıcı silme sırası (sessions, devices, messages, users) sıralı ve yeniden çalıştırılabilir
- [ ] Dört işlemin dördü en az 6 koleksiyonda gösterilsin: users, messages, family_groups, complaints, reported_numbers, settings
- [ ] Her işlemin önce/sonra belge çıktısını `docs/evidence/mongo/05-crud/` altına kaydet; `npm run seed` komutunu ve süresini README'ye yaz

**Teslim ölçütü:** `npm run seed -- --reset` doğrulayıcılar 'error' kipindeyken tek komutla hatasız bitiyor; 22 koleksiyonda belge var, messages en az 50.000, training_samples ve model_versions sayıları değişmedi; `scam_patterns` belge sayısı kalıp dosyasındaki kayıt sayısına eşit; tutarlılık betiği 0 yetim ve 0 uyumsuzluk raporluyor; crud.mongosh.js `mongosh --file` ile hatasız çalışıyor ve en az 20 örnek içeriyor (her türden en az 4); önce/sonra çıktıları `docs/evidence/mongo/05-crud/` altında.

## [K4-06] Dört stats pipeline'ını ve ek aggregation kanıtlarını yaz

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 6: Kümeleme ve fonksiyonlar
- **Bağımlılık:** K4-04, K4-05; Kişi 5 (grafiklerin beklediği yanıt biçimi)

Hocanın cevabına göre isterdeki 'veri kümeleme' aggregation pipeline demektir; bu kart o isterin ana kanıtıdır ve cluster kurulumu içermez. Dört stats ucunun her biri için bir pipeline yaz; kaynaklar §13.3'te sabittir: summary ← daily_stats, weekly-by-category ← risk_events, top-reported-numbers ← complaints + reported_numbers, malicious-domains ← messages.links[]; her pipeline ön yüzde tek bir grafiğe ya da kutucuğa karşılık gelir (4 = 4). Pipeline üreticileri `packages/db-models/pipelines/` altında `({weeks, limit})` alan saf fonksiyonlardır; `db/aggregations/*.mongosh.js` betikleri bunları `require` ile alıp çalıştırır, K4-08'de gateway aynı fonksiyonları kullanır ve REST'e giden bu dört pipeline yalnızca yerleşik operatör içerir. Zaman birimi haftadır: `$dateTrunc` (`unit: 'week'`, `startOfWeek: 'monday'`, `timezone: 'Europe/Istanbul'`), yoksa gece yarısı civarındaki kayıtlar yanlış haftaya düşer. Bu aşamanın teslimi mongosh çıktısı ve Kişi 5'e verilen örnek JSON'dur.

**Yapılacaklar**

- [ ] summary: daily_stats → `$match` (son `weeks` hafta) → `$group` (toplam; normal, advertisement, fraud; low, medium, high) → `$project` (`$round`, `$cond` ile fraud oranı)
- [ ] weekly-by-category: risk_events → `$match` (ts, son `weeks` hafta) → `$group` ({week: `$dateTrunc`, category: '$meta.category'}) → `$lookup` scam_categories (`slug` üzerinden ad ve üst kategori) → `$sort`; veri olmayan haftaların 0 ile doldurulması pipeline üreticisinin işidir
- [ ] top-reported-numbers: complaints → `$match` (createdAt, son `weeks` hafta) → `$group` ({reportedNumber, week}) → `$group` (numara: toplam, weeks[]) → `$sort` → `$limit` (`limit`) → `$lookup` reported_numbers (reportCount, firstReportedAt); numarayı `$concat` + `$substrCP` ile maskele
- [ ] malicious-domains: messages → `$match` (createdAt) → `$unwind` links → `$match` (verdict: 'malicious') → alan adını `$regexFind` ile çıkar → `$group` → `$sort` → `$limit` (`limit`) → `$lookup` blacklisted_domains
- [ ] Sağlama pipeline'ı: analysis_results → `$facet` {byLabel, byChannel, byRiskLevel: `$bucket` (boundaries [0, medium, high, 101]; eşikler settings'teki `risk.mediumThreshold` ve `risk.highThreshold` değerleri)}; toplamlar summary ile birebir aynı olmalı
- [ ] Ek kanıt pipeline'ları (yalnız mongosh): `$graphLookup` (scam_categories alt ağacı + kalıp sayısı), `$setWindowFields` (daily_stats 7 günlük hareketli ortalama), `$merge` (analysis_results'tan daily_stats'i yeniden hesaplama)
- [ ] Örnek JSON: dört ucun yanıt gövdesini `docs/nosql/samples/stats-*.json` olarak yaz; Kişi 5'e (sahte API'si için) ve Kişi 2'ye (OpenAPI şemaları için) ver
- [ ] Her pipeline için amaç, kısa `explain` özeti ve aşama/operatör kullanım tablosu; `$match` başta, `$lookup` yabancı alanı indeksli; çıktılar `docs/evidence/mongo/06-aggregation/` altında

**Teslim ölçütü:** 4 stats + 4 ek pipeline `mongosh --file` ile seed veride boş olmayan sonuç döndürüyor; dört stats pipeline'ının kaynak koleksiyonları §13.3 ile aynı; `$match`, `$group`, `$lookup`, `$unwind`, `$facet`, `$bucket`, `$graphLookup`, `$setWindowFields` ve `$merge` aşamalarının her biri en az bir kez kullanıldı; summary toplamları sağlama pipeline'ı ile aynı; dört örnek JSON Kişi 5'e teslim edildi; dört stats pipeline'ında `$function`/`$accumulator` yok.

## [K4-07] Kullanıcı tanımlı fonksiyonlar: $function ve $accumulator (mongosh)

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 7: Kullanıcı tanımlı fonksiyon
- **Bağımlılık:** K4-05, K4-06; ORT-03 ('$function yeterli mi' sorusunun cevabı; beklenmeden başlanır)

Kullanıcı tanımlı fonksiyonları yalnızca mongosh kanıt betiklerinde yaz; REST'e giden pipeline'lara girmezler. `$function` ile `riskLevel(score, medium, high)` (üç bant: low 0-39, medium 40-69, high 70-100; eşikler `settings`'teki `risk.mediumThreshold` ve `risk.highThreshold` anahtarlarından okunup argüman olarak verilir) ve `maskPhone(number)`; `$accumulator` ile `init`, `accumulate`, `merge`, `finalize` adımlı özel biriktirici. Gövdeler `db/evidence/udf.js` içinde tek yerde durur ve `load()` ile yüklenir. Hocaya sorulan '`$function` yeterli mi' sorusu ORT-03'te hâlâ açıktır; bu yüzden `$function`, `$accumulator` ve kabuk yardımcıları birlikte kanıtlanır, cevap hangisi olursa olsun kanıt hazır olur. Sunucu tarafı JavaScript yerleşik operatörlerden yavaştır; bunu aynı işin `$switch` karşılığıyla ölçerek göster.

**Yapılacaklar**

- [ ] `$function` ile riskLevel: eşikleri `db.settings` içinden oku, `{$function: {body: riskLevel, args: ['$riskScore', medium, high], lang: 'js'}}` olarak ver; analysis_results'ta saklanan riskLevel ile karşılaştır, uyumsuz belge sayısı 0 olmalı
- [ ] `$function` ile maskPhone ('+90 5** *** ** 47'); reported_numbers üzerinde en çok ihbar edilen 10 numara raporunda kullan
- [ ] `$accumulator` ile özel biriktirici: fraud analizlerinde kategori başına en sık 10 tetikleyici terim (`triggers[].term`); Türkçe küçük harfte İ/ı için açık eşleme (motorun `toLocaleLowerCase('tr')` desteği doğrulanacak)
- [ ] Fonksiyon gövdelerini `db/evidence/udf.js` içinde tanımla; `db/evidence/udf-demo.mongosh.js` bunları `load()` ile alsın
- [ ] mongosh yardımcıları: `fraudshield.userSummary(email)`, `fraudshield.weeklyReport(weekStart)`; `load()` ya da `.mongoshrc.js` ile yükleme
- [ ] `$function` ile `$switch` süre karşılaştırması: 50.000 belgede `explain('executionStats')`, her ölçüm 3 kez, ortanca tabloya
- [ ] Koruma testi: `packages/db-models/pipelines/` altında `$function` ya da `$accumulator` geçerse başarısız olan test
- [ ] Rapor notu: `system.js` ve `db.eval` geçmişi (eski yol kaldırıldı; güncel yol 4.4 ile gelen bu iki operatör), `security.javascriptEnabled` ayarı, 8.x kullanımdan kaldırma uyarısı (doğrulanacak), ne zaman yerleşik operatör seçilir; ORT-03 cevabı gelince notu güncelle

**Teslim ölçütü:** 2 `$function` ve 1 `$accumulator` içeren betik seed veride doğru sonuç veriyor (10 örnek girdi elle doğrulandı; riskLevel karşılaştırmasında 0 uyumsuzluk); udf.js `load()` ile yüklenip 2 kabuk yardımcısı çalışıyor; `$function` / `$switch` süre tablosu `docs/evidence/mongo/07-udf/` altında; koruma testi geçiyor.

## [K4-08] Gateway stats modülünü yaz: dört uç, dört pipeline

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 6: Kümeleme ve fonksiyonlar; Node.js/Vue.js ile yazılmış API; Mimariye uygun API
- **Bağımlılık:** K4-06; Kişi 2 (gateway çekirdeği, JWT ve rol ara katmanı, OpenAPI dosyası)

`gateway/src/modules/stats/` modülünü yaz: GET `/api/v1/stats/summary`, `/stats/weekly-by-category`, `/stats/top-reported-numbers` ve `/stats/malicious-domains`; dördü de yalnızca `admin` rolüne açıktır. Her uç K4-06'daki tek bir pipeline üreticisini çağırır, böylece mongosh çıktısı ile API yanıtı aynı tanımdan gelir. Ortak parametreler `weeks` (varsayılan 8) ve `limit` (varsayılan 10) değerleridir. Kimlik doğrulama, rol kontrolü, hata gövdesi (`{code, message, details, requestId}`) ve modül kalıbı Kişi 2'nin gateway çekirdeğinden alınır; sen yalnızca modülü yazarsın. Bu uçlar Aşama 3'te hazır olmalıdır, çünkü Kişi 5'in panosu bunlara bağlanır ve senden sonra gelir.

**Yapılacaklar**

- [ ] Modül iskeleti: routes, controller, service dosyaları; Kişi 2'nin modül kalıbına, hata biçimine ve requestId kullanımına uy
- [ ] Yetki: JWT + `role = admin` (Kişi 2'nin ara katmanı, `roles` koleksiyonundaki `stats:` izinleriyle); belirteçsiz 401, `user` rolü 403
- [ ] Sorgu parametreleri: dört uç da `weeks` (varsayılan 8; 1-26) ve `limit` (varsayılan 10; 1-50) kabul eder; `limit` yalnız top-reported-numbers ve malicious-domains sonucunu keser; geçersiz değerde 400
- [ ] Dört controller: pipeline üreticisi → `Model.aggregate()`; kaynaklar summary ← daily_stats, weekly-by-category ← risk_events, top-reported-numbers ← complaints + reported_numbers, malicious-domains ← messages.links[]
- [ ] summary yanıtı: `{weeks, total, byLabel{normal, advertisement, fraud}, byRiskLevel{low, medium, high}, fraudRate, activeModelVersion}`; `activeModelVersion` model_versions'taki `isActive: true` kaydından okunur (§8: admin özeti)
- [ ] OpenAPI: dört ucun yol, parametre ve yanıt şemalarını Kişi 2'nin `contracts/openapi/gateway.yaml` dosyasına PR olarak ver; Swagger UI'da (`/api/v1/docs`) dört ucun göründüğünü denetle
- [ ] Testler (supertest, seed veri): 200, 400, 401, 403; her ucun yanıtı aynı parametrelerle çalışan mongosh pipeline çıktısına eşit
- [ ] Uç ↔ pipeline ↔ grafik tablosu (4 satır) `docs/nosql/stats-mapping.md`; §13.1'e göre katman notu (stats REST hizmeti = iş hizmeti, packages/db-models = bileşen gerçekleme, MongoDB = operasyonel bileşenler) Kişi 2'nin 6 katman tablosuna girdi; `.http` istek dosyası; uçların hazır olduğunu Kişi 5'e bildir

**Teslim ölçütü:** Dört uç admin belirteciyle 200 dönüyor; parametresiz çağrı `weeks=8`, `limit=10` ile aynı sonucu veriyor; yanıtlar K4-06'daki örnek JSON biçiminde ve değerler mongosh pipeline çıktısıyla aynı; `user` rolü 403, belirteçsiz istek 401 alıyor; modül testleri CI'da geçiyor; eşleme tablosu ve `.http` dosyası depoda.

## [K4-09] education ve admin modüllerini yaz; API üzerinden CRUD izini çıkar

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 5: CRUD (API üzerinden); Node.js/Vue.js ile yazılmış API; Mimariye uygun API
- **Bağımlılık:** K4-05, K4-08; Kişi 2 (gateway çekirdeği, analiz akışı, OpenAPI dosyası), Kişi 1 (ml-service'in user_feedback okuması); ORT-04 (entegrasyon günü)

`gateway/src/modules/education/` (GET `/education-contents`, GET `/education-contents/:slug`) ve `gateway/src/modules/admin/` (GET `/admin/feedback?status=pending`, PATCH `/admin/feedback/:id`, GET ve PUT `/admin/settings`) modüllerini yaz. Admin'in onayladığı `user_feedback` kayıtlarını ml-service yeniden eğitimde okur ve kullandıklarına `usedInModelVersion` yazar; `settings` içindeki `risk.mediumThreshold` ve `risk.highThreshold` değerlerini gateway 60 sn önbellekle okur, yani bu iki uç iki gerçek tüketiciyi besler. Her admin yazma işlemi `audit_logs` koleksiyonuna kayıt düşer; bu koleksiyonun REST ucu yoktur, kayıtlar `admin` DB kullanıcısıyla mongosh ya da Compass'tan okunur. Aşama 2'de mongosh ile gösterdiğin CRUD işlemlerini burada API üzerinden izle: her çağrının önce/sonra belgesini mongosh ile kaydet. İzin Delete adımı ve en az yetkili kullanıcılarla tekrarı K4-11'dedir.

**Yapılacaklar**

- [ ] education (kaynak `education_contents` koleksiyonu): GET `/education-contents` (page, limit, category = `categorySlug`; yanıt zarfı `{items, page, limit, total}`, listede `body` dönmez) ve GET `/education-contents/:slug` (yoksa 404); giriş yapmış her role açık
- [ ] GET `/admin/feedback?status=pending`: `{items, page, limit, total}` zarfında liste; `messageText` (user_feedback'teki kopya; metin için messages'a sorgu yok), modelin etiketi (`messageId` üzerinden `messages.analysis.label`), `isCorrect`, `suggestedLabel` ve `note` alanlarıyla
- [ ] PATCH `/admin/feedback/:id` {status: approved | rejected}: `{_id, status: 'pending'}` koşullu güncelleme; daha önce karar verilmişse 409; `reviewedBy`, `reviewedAt` yaz; `usedInModelVersion` alanına dokunma (onu ml_service yazar)
- [ ] GET, PUT `/admin/settings`: anahtarlar `risk.mediumThreshold` (40) ve `risk.highThreshold` (70); PUT yalnız bu anahtarları günceller (bilinmeyen anahtar 400); 0 < mediumThreshold < highThreshold ≤ 100 kuralı
- [ ] Her admin yazma işleminde `audit_logs` kaydı: actorId, action, resource, details (önceki ve yeni değer), requestId; okuma kanıtı `admin` DB kullanıcısıyla mongosh sorgusu ve Compass ekran görüntüsü
- [ ] Yetki ve girdi doğrulama: admin uçlarında `role = admin`; gövdede `$` ile başlayan anahtarları reddet; altı ucun şemalarını Kişi 2'nin OpenAPI dosyasına PR ile ver
- [ ] Testler: 200, 400, 401, 403, 404, 409; onaydan sonra kaydın `status: 'approved'` olduğu ve ml_service kullanıcısıyla okunup `usedInModelVersion` yazılabildiği (Kişi 1 ile)
- [ ] API CRUD izi `docs/evidence/mongo/09-api-crud/`: Read (education, feedback, settings), Update (feedback onayı, settings), Create (audit_logs kaydı); her çağrı için `.http` isteği + mongosh önce/sonra belgesi
- [ ] ORT-04 entegrasyon gününde yazma izi betiği `db/evidence/analyze-trace.mongosh.js`: tek POST `/messages/analyze` sonrası messages, analysis_results, daily_stats ve risk_events kayıtlarını denetle (`recordAnalysisStats()` çağrısının izi); eşik değişikliğinin en geç 60 sn sonra riskLevel'e yansıdığını göster

**Teslim ölçütü:** Altı uç testlerden geçiyor (200/400/401/403/404/409); onay sonrası `db.user_feedback.findOne()` çıktısında status, reviewedBy ve reviewedAt var; PUT sonrası `db.settings.find()` iki anahtarın yeni değerini gösteriyor; her admin yazma işlemi için 1 `audit_logs` kaydı oluşuyor ve `admin` DB kullanıcısıyla okunuyor; iz klasöründe en az 6 API çağrısının önce/sonra belgesi var; entegrasyon gününde analyze-trace betiği 4 koleksiyonda beklenen kaydı buluyor.

## [K4-10] İndeksleri tasarla; explain ile önce/sonra ölç, grafikleri eşle

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 8: Sorgu performansı; NoSQL 10: Ön yüz (grafik ↔ pipeline eşleşmesi desteği)
- **Bağımlılık:** K4-05, K4-06, K4-08; Kişi 5 (admin panosu), Kişi 2 ve Kişi 3 (sorgu envanteri)

`db/init/02-indexes.js` içinde performans indekslerini tanımla ve `docs/nosql/performance.md` raporunda en az 5 sorgu için önce/sonra ölçümü ver. Bileşik indekste ESR kuralını uygula (Equality → Sort → Range): `find({userId, 'analysis.label': 'fraud', 'analysis.riskScore': {$gte: 70}}).sort({createdAt: -1})` için `{userId: 1, 'analysis.label': 1, createdAt: -1, 'analysis.riskScore': 1}`. Ölçümde `explain('executionStats')` çıktısından aşama (COLLSCAN / IXSCAN), totalKeysExamined, totalDocsExamined, nReturned ve executionTimeMillis değerlerini tabloya yaz; indeksi silmek yerine `hideIndex` / `unhideIndex` kullan. Bu aşamada Kişi 5'in panosu da hazırdır: dört grafiğin/kutucuğun dört stats ucuyla ve dört pipeline'la birebir eşleştiğini burada kanıtla. Tuzaklar: koleksiyon başına tek text indeks olur; her indeks yazmayı yavaşlatır.

**Yapılacaklar**

- [ ] Sorgu envanteri: API'nin en sık çalıştırdığı 10 sorguyu Kişi 2 ve Kişi 3 ile listele (filtre, sıralama, projeksiyon)
- [ ] `02-indexes.js`: bileşik ESR (messages), metin (`{text: 'text'}`, `default_language: 'turkish'`; dil desteği doğrulanacak), partial (`notifications` {nextAttemptAt: 1}, filtre `status: 'queued'`), multikey (`family_groups` 'members.userId' ve 'invites.token', `messages` 'links.verdict'), benzersiz + partial (`model_versions` {isActive: 1})
- [ ] 5 sorgu için önce/sonra explain tablosu (50.000+ messages; her ölçüm 3 kez, ortanca)
- [ ] Covered query: `blacklisted_domains` üzerinde `{domain: 1, isActive: 1}` + projeksiyon `{_id: 0, domain: 1, isActive: 1}` → totalDocsExamined 0; tam ve partial indeks boyutu karşılaştırması
- [ ] Stats pipeline'ları için indeks (`complaints` {createdAt: 1, reportedNumber: 1}, `messages` {'links.verdict': 1, createdAt: -1}) ve dört ucun varsayılan parametrelerle (`weeks=8`, `limit=10`) önce/sonra süreleri
- [ ] Bucket kazancı: summary'yi daily_stats'ten ve ham analysis_results'tan çalıştırıp süreleri karşılaştır
- [ ] Profiler (`db.setProfilingLevel(1, {slowms: 50})`) ve `$indexStats` ile yavaş sorguları ve kullanılmayan indeksleri raporla; kullanılmayanı kaldır
- [ ] Grafik eşleşmesi (Kişi 5 ile): panodaki 4 grafik/kutucuk ↔ 4 uç ↔ 4 pipeline; ekrandaki değer = uç yanıtı = mongosh çıktısı, ekran görüntüsüyle; `docs/nosql/stats-mapping.md` dosyasını güncelle

**Teslim ölçütü:** performance.md içinde en az 5 sorgu için önce/sonra tablosu var; her birinde totalDocsExamined / nReturned oranı ve süre iyileşmesi sayısal; en az 6 indeks türü (benzersiz, bileşik-ESR, text, TTL, partial, multikey, covered arasından) kullanıldı; `db.messages.getIndexes()` ve explain çıktıları `docs/evidence/mongo/10-performance/` altında; 4 grafiğin 4'ü için ekran görüntüsü + uç yanıtı + mongosh çıktısı eşleşiyor.

## [K4-11] 7 DB kullanıcısını en az yetkiye indir; yetkileri test et

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 4
- **İster:** NoSQL 9: Yetkilendirme; NoSQL 5: CRUD (API izinin tamamı)
- **Bağımlılık:** K4-01, K4-02, K4-09; Kişi 1, Kişi 2, Kişi 3 (servislerin bağlantı dizeleri ve gerçek erişim ihtiyaçları)

`db/init/03-roles.js` içinde `db.createRole` ile altı özel rol tanımla ve K4-01'de geçici geniş rolle açılan altı servis kullanıcısını bunlara indir; yedinci kullanıcı `admin`'dir. Kaynak, K4-02'deki sahiplik matrisidir: her servis yalnızca kendi yazdığı ve okuduğu koleksiyonlara erişir. Örneğin gateway `institution_complaints` koleksiyonunu hiç göremez ve kuruma yalnızca SOAP ile ulaşır; `notifications` koleksiyonunu readAt dahil yalnız notification servisi yazar, gateway_rw orada yalnız okur ve okundu işaretini servisin dahili uçlarına iletir. Tuzak: ayrıcalıklar toplanır, çıkarılamaz; `audit_logs` koleksiyonunu yalnız-ekleme yapmak için veritabanı geneli yetki yerine koleksiyon koleksiyon ayrıcalık listesi yazman gerekir. Veritabanı kullanıcıları ile uygulama rollerini (`roles` koleksiyonu ve JWT `role`: user | admin) raporda açıkça ayır: son kullanıcılar MongoDB kullanıcısı değildir, guardian ise uygulama rolü değil aile grubu üyelik rolüdür.

**Yapılacaklar**

- [ ] Rol-ayrıcalık matrisi: 7 kullanıcı × 24 koleksiyon × eylem (find, insert, update, remove); §8 sahiplik matrisinden türet
- [ ] `03-roles.js`: `createRole` ile gateway_rw, link_check_rw, notification_rw, complaint_soap_rw, ml_service, analyst_ro; `grantRolesToUser` + `revokeRolesFromUser` ile geçici `readWrite`/`read` rolünü kaldır
- [ ] gateway_rw: kendi yazdığı koleksiyonlarda okuma-yazma (settings dahil); `audit_logs` yalnız insert; roles, scam_categories, scam_patterns, education_contents, model_versions, blacklisted_domains ve notifications yalnız find; institution_complaints, training_samples, link_checks erişim yok
- [ ] link_check_rw (link_checks okuma-yazma; blacklisted_domains find, insert, update), notification_rw (notifications okuma-yazma, readAt güncellemesi dahil; notification_templates, family_groups, users find), complaint_soap_rw (yalnız institution_complaints)
- [ ] ml_service (training_samples, model_versions yazma; user_feedback find + update: `usedInModelVersion`; scam_patterns find) ve analyst_ro (stats koleksiyonlarında find; `users` yerine maskeli `v_users_masked` görünümü); `audit_logs`'u yalnız `admin` okur
- [ ] Test betiği `db/evidence/authz-test.mongosh.js`: en az 8 negatif (kod 13; ör. gateway_rw ile `db.notifications.updateOne()` (readAt), `db.audit_logs.findOne()` ve `db.audit_logs.deleteMany({})`, complaint_soap_rw ile `db.users.findOne()`, ml_service ile `db.messages.findOne()`, analyst_ro ile insert) ve en az 6 pozitif senaryo (ör. `admin` ile audit_logs okuma, notification_rw ile readAt yazma)
- [ ] Kanıt çıktıları `docs/evidence/mongo/11-authz/` altında: `db.getRole('gateway_rw', {showPrivileges: true})`, `db.getUsers()`, `db.runCommand({connectionStatus: 1, showPrivileges: true})`
- [ ] Uygulama düzeyi: `roles` koleksiyonundaki `<module>:<action>` biçimli `permissions[]` ↔ gateway yetki ara katmanı eşleme tablosu (Kişi 2 ile); her kullanıcı sorgusunda `userId` filtresi
- [ ] Servisleri dar yetkili kullanıcılarla yeniden başlat ve API CRUD izini dört işlemle tamamla: K4-09 adımları + Delete (POST `/auth/logout` → sessions kaydı silinir; DELETE `/family-groups/:id/members/:userId` → `$pull`) + PATCH `/notifications/:id/read` sonrası readAt'in notification_rw ile yazıldığı; loglarda yetki hatası 0

**Teslim ölçütü:** 6 özel rol ve 7 kullanıcı betikle oluşuyor, hiçbir servis kullanıcısında yerleşik `readWrite` kalmadı; test betiğindeki en az 8 negatif ve 6 pozitif senaryo beklenen sonucu veriyor (gateway_rw'nin notifications'a yazamadığı ve audit_logs'u okuyamadığı dahil); tüm servisler dar yetkiyle çalışırken API CRUD izi (Create, Read, Update, Delete) hatasız tamamlanıyor; matris ve uygulama/veritabanı rol ayrımı `docs/nosql/authz.md` içinde.

## [K4-12] NoSQL raporu ve kanıt satırlarını tamamla; demo veritabanını hazırla

- **Aşama:** Aşama 5 – Test, rapor, sunum
- **Sorumlu:** Kişi 4
- **İster:** Destek (NoSQL 1-10 raporu ve kanıt tablosu); NoSQL 10: Ön yüz (kanıt satırı)
- **Bağımlılık:** K4-03, K4-05, K4-06, K4-07, K4-09, K4-10, K4-11; Kişi 5 (ön yüz ekran görüntüleri); ORT-03 (açık iki sorunun cevabı), ORT-05 (kod dondurma), ORT-06 (rapor gözden geçirme), ORT-07 (demo senaryosu), ORT-08 (teslim paketi ve kanıt tablosu; bu kart girdi verir)

NoSQL raporunun tek sahibi sensin; kanıt tablosunun sahibi ORT-08'dir (`docs/evidence-table.md`), ORT-07 (demo senaryosu) ve ORT-08 kartlarına yalnızca girdi verirsin. ORT-08'e verdiğin NoSQL satırlarını `docs/nosql/evidence-table.md` içinde hazırla; 10 isterin her biri için satır aç: ister | nasıl karşılandı | betik ya da dosya yolu | çıktı ya da ekran görüntüsü | rapor bölümü. Tüm kanıt betikleri tek komutla (`npm run nosql:evidence`) temiz kurulumda yeniden üretilebilir olmalı ve çıktılarını `docs/evidence/mongo/` altına yazmalıdır. Demo DECISIONS §11 ve §13.6'ya göre gerçek servislerle ve tam seed ile yapılır: veritabanı `npm run seed -- --reset` ile geçmiş veriler ve demo hesapları dahil kurulur ki admin panosundaki dört grafik dolu görünsün (`--reference-only` yalnızca testlerde); demo mesajları canlı analiz edilir. Tuzak: demo makinesinde eski volume kalırsa init betikleri çalışmaz; `.env` dosyasını ve yedekleri depoya koyma.

**Yapılacaklar**

- [ ] `npm run nosql:evidence`: sayım, doğrulayıcı testi, CRUD, aggregation, UDF, explain ve yetki betiklerini sırayla çalıştırıp çıktıları `docs/evidence/mongo/` altına yazar
- [ ] Kanıt satırları (ORT-08'deki `docs/evidence-table.md` tablosunun NoSQL bölümüne girer): NoSQL 1-10 için 10 satır, boş hücre yok; NoSQL 10 satırı Kişi 5'in ekran görüntüleri ve `stats-mapping.md` ile dolar
- [ ] NoSQL raporunu ders şablonuna göre yaz (`docs/nosql/report.md` → PDF): veri modeli, 24 koleksiyon (23 collection + 1 timeseries), iç içe yapılar, '5 farklı veri modeli = belge modelleme biçimleri' başlıklı dokuz satırlık tablo, CRUD, kümeleme (= aggregation pipeline; cluster yok), kullanıcı tanımlı fonksiyon, performans, yetkilendirme, ön yüz
- [ ] Rapora ekle: Mermaid ilişki diyagramı, sahiplik matrisi, 4 = 4 grafik eşleme tablosu, API CRUD izi, önce/sonra explain tablosu, rol matrisi
- [ ] MongoDB sürüm davranışıyla ilgili 'doğrulanacak' notlarının hepsini kapat; ORT-03'te açık kalan iki sorunun ('iç içe koleksiyon = gömülü belge/dizi mi', '`$function` yeterli mi') cevabına göre terimleri güncelle, cevap gelmediyse varsayımı raporda açıkça yaz
- [ ] Demo veritabanı (tam seed): `docker compose down -v` → `up -d` → `npm run seed -- --reset` (`--reference-only` değil; admin panosundaki dört grafik dolu görünmeli); ardından Kişi 1 `training_samples` ve `model_versions` aktarımını yeniden çalıştırır ve ml-service yeniden başlatılır (seed bu iki koleksiyona dokunmaz, kalıplar seed'den sonra yüklenir); temiz makinede (ya da bir ekip arkadaşının bilgisayarında) baştan sona prova
- [ ] Ortak kartlara girdi: ORT-07 için 5 dakikalık NoSQL demo akışı (Compass'ta 24 koleksiyon → gömülü belge → canlı analizin izi → stats grafiği ve pipeline'ı → explain önce/sonra → yetki reddi), ORT-08 için genel kanıt tablosunun NoSQL satırları, ORT-06 için rapor taslağı
- [ ] Koleksiyon başına 3 örnek belgeyi `mongoexport` ile `docs/nosql/samples/` altına çıkar; kişisel veri içermediğini denetle
- [ ] Opsiyonel: `mongodump --gzip --archive` ile demo yedeği al, ayrı veritabanına geri yükleyip belge sayılarını karşılaştır (time-series'te ad değiştirerek geri yükleme doğrulanacak)

**Teslim ölçütü:** `npm run nosql:evidence` temiz kurulumda hatasız bitiyor ve `docs/evidence/mongo/` altını dolduruyor; kanıt tablosunda 10 isterin 10'unda dosya yolu ve çıktı/ekran görüntüsü var; rapor PDF'i teslim klasöründe ve dokuz satırlık modelleme biçimi tablosunu içeriyor; demo veritabanı belgelenen üç komutla tam seed ile sıfırdan kuruluyor, admin panosundaki dört grafik dolu görünüyor ve prova bir kez baştan sona yapıldı.
