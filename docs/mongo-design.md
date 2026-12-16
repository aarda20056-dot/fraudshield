# Dolandırıcılık Kalkanı — MongoDB Tasarım Özeti (Kişi 4)

Kesin kaynak: [`docs/decisions.md`](decisions.md) §8 ve §13 (çelişkide §13 geçerli). Veritabanı `fraudshield` · imaj `mongo:7.0` (standalone, auth açık) · **24 koleksiyon = 23 collection + 1 timeseries** (`risk_events`); `system.*` ve view sayılmaz. GridFS (`evidence`) opsiyonel, sayıya dahil değil.
Adlar İngilizce: koleksiyon snake_case, alan camelCase. Ortak Mongoose modelleri, pipeline üreticileri ve `recordAnalysisStats()` yardımcısı `packages/db-models/` altında; betikler `db/` (init, seed, aggregations, evidence); belgeler `docs/nosql/`; kanıt çıktıları `docs/evidence/mongo/`.

## 1. Koleksiyonlar

| # | Koleksiyon | Ana alanlar | Modelleme biçimi | Yazan | Okuyan / kullanım |
|---|---|---|---|---|---|
| 1 | users | email, passwordHash, fullName, role, preferences{notifications{email, inApp}, shareMessageText} | Bire bir gömülü | gateway auth | hepsi |
| 2 | roles | name (user, admin), permissions[] (`<module>:<action>`) | Arama tablosu | seed | gateway yetki ara katmanı |
| 3 | family_groups | name, ownerId, members[], invites[] | Bire çok gömülü | gateway family | notification (alıcı seçimi) |
| 4 | devices | userId, deviceKey, userAgent, lastSeenAt | Referanslı; upsert | gateway auth (girişte upsert) | GET /users/me/devices |
| 5 | sessions | userId, deviceId, refreshTokenHash, expiresAt (7 gün) | TTL | gateway auth | yenileme belirteci |
| 6 | messages | userId, text, sender, channel, kanala özel alanlar, analysis{}, links[] | Polimorfik (channel); bire çok gömülü; users'a referans | gateway messages | geçmiş ekranı; stats (malicious-domains) |
| 7 | analysis_results | messageId, label, probabilities{}, riskScore, riskLevel, modelVersion, triggers[], matchedPatternIds[], steps[] | Referanslı; scam_patterns ile çoka çok | gateway messages | detay ekranı; sağlama pipeline'ı |
| 8 | link_checks | urlHash, url, verdict, rawResponse{}, expiresAt | Önbellek + TTL | link-check | link-check |
| 9 | scam_categories | slug, name, parentId, ancestors[], level (seed'de `other` kategorisi de bulunur) | Ağaç | seed | stats, education (ml-service okumaz; kategori scam_patterns.categorySlug alanından) |
| 10 | scam_patterns | code, categorySlug, type, pattern, weight, isActive | Arama tablosu | seed (`services/ml-service/patterns/scam_patterns.json`) | ml-service açılışta yükler; gateway pattern_code → matchedPatternIds |
| 11 | reported_numbers | number (= complaints.reportedNumber), reportCount, firstReportedAt, lastReportedAt | Sayaç (upsert) | gateway complaints | analiz akışı (yalnız recommendations uyarısı); stats |
| 12 | blacklisted_domains | domain, source, isActive, addedAt | Arama tablosu | seed + link-check | link-check; stats ($lookup) |
| 13 | complaints | userId, messageId, reportedNumber, category, clientReferenceNo, complaintNo (`CMP-<yıl>-<8 karakter>`), status, statusHistory[], rawSoapEnvelope{request, response} | Gömülü geçmiş; ham XML | gateway complaints | ihbar ekranları; stats (top-reported-numbers) |
| 14 | institution_complaints | complaintNo, clientReferenceNo, reportedNumber, messageText, category, reporterId, status, receivedAt, updatedAt | Kurum tarafı, ayrı sahiplik | complaint-soap | complaint-soap |
| 15 | notifications | userId (null olabilir: hesabı olmayan davetli), eventType, channel, payload{} (mesaj metni taşımaz), title, body, dedupeKey (benzersiz), status, attempts, nextAttemptAt, lastError, readAt, sentAt | Referanslı; yarı yapısal | **yalnız notification** (readAt dahil) | bildirim merkezi (gateway yalnız okur; family-alerts messages'tan okur, §13.7) |
| 16 | notification_templates | eventType, channel, subject, body, variables[] (3 olay × 2 kanal = 6 belge) | Arama tablosu | seed | notification |
| 17 | user_feedback | userId, messageId, messageText, isCorrect, suggestedLabel, note, status, reviewedBy, reviewedAt, usedInModelVersion, createdAt, updatedAt | Referanslı + metin kopyası | gateway messages; admin onayı; ml_service (usedInModelVersion) | ml-service yeniden eğitim; GET /admin/feedback |
| 18 | training_samples | sampleId, text, label, source, split, textHash (upsert anahtarı) | Serbest metin | ml-service betikleri (yalnız Kişi 1; seed dokunmaz) | eğitim |
| 19 | model_versions | version, algorithm, trainedAt, metrics{}, hyperparams{}, isActive | Yarı yapısal | ml-service (seed dokunmaz) | gateway (modelVersion), admin özeti |
| 20 | daily_stats | _id 'YYYY-MM-DD', date, totals{}, hourly{} | Bucket | gateway messages (`recordAnalysisStats()`, $inc upsert) | stats (summary) |
| 21 | risk_events | ts, meta{label, riskLevel, channel, category}, riskScore (`category` = en yüksek ağırlıklı tetikleyicinin categorySlug'ı, yoksa `other`; `complaints.category` ile aynı kural) | Zaman serisi | gateway messages (`recordAnalysisStats()`) | stats (weekly-by-category) |
| 22 | audit_logs | actorId, actorRole, action, resource{}, details{}, requestId, at | Yalnız ekleme | gateway (giriş, ihbar, admin işlemleri) | `admin` DB kullanıcısı (mongosh/Compass); REST ucu yok |
| 23 | education_contents | slug, title, summary, body, categorySlug, tags[] | Serbest metin | seed | education uçları |
| 24 | settings | _id (anahtar: `risk.mediumThreshold` 40, `risk.highThreshold` 70), value, updatedAt | Anahtar-değer | admin settings ucu | gateway (risk eşikleri, 60 sn önbellek) |

## 2. İç içe (gömülü) yapılar — NoSQL 3

1. `users.preferences` — `{notifications{email, inApp}, shareMessageText}`
2. `messages.analysis` — `{label, riskScore, riskLevel, modelVersion}` · `messages.links[]` — `{url, verdict, source}` (source null olabilir)
3. `family_groups.members[]` — `{userId, role, joinedAt}` · `invites[]` — `{email, token, role, expiresAt, acceptedAt}` (davetli `guardian` olur)
4. `complaints.statusHistory[]` — `{status, at, note}` · `rawSoapEnvelope` — `{request, response}`
5. `analysis_results.triggers[]` — `{term, category, weight}` · `steps[]` — `{name, durationMs}` · `daily_stats.totals` / `hourly`

## 3. Yarı yapısal ve yapısal olmayan veri — NoSQL 1

- **Yarı yapısal:** kanala göre değişen `messages`; `link_checks.rawResponse`; `audit_logs.details`; `notifications.payload`; `model_versions.hyperparams`; `settings.value`.
- **Yapısal olmayan:** `messages.text`, `user_feedback.messageText`, `training_samples.text`, `education_contents.body`, ham SOAP zarfı (`complaints.rawSoapEnvelope`, XML); opsiyonel GridFS dosyaları.

## 4. 5 farklı veri modeli = belge modelleme biçimleri — NoSQL 4

Ekip yorumu (§13.2); raporda bu başlıkla, her satırı bir mongosh sorgusuyla kanıtlanan tablo olarak yer alır. İster en az 5, bizde 9:

| # | Modelleme biçimi | Bizdeki örnek |
|---|---|---|
| 1 | Bire bir gömülü | users.preferences |
| 2 | Bire çok gömülü | messages.links[], family_groups.members[] |
| 3 | Bire çok referanslı | messages → users |
| 4 | Çoka çok | analysis_results.matchedPatternIds ↔ scam_patterns |
| 5 | Ağaç | scam_categories |
| 6 | Bucket | daily_stats |
| 7 | Polimorfik | messages (kanala göre) |
| 8 | Zaman serisi | risk_events |
| 9 | Anahtar-değer | settings |

## 5. Ortak enum'lar (şema doğrulayıcılarında; tek kaynak `packages/db-models/enums.js`)

- channel: `sms | whatsapp | email` · label: `normal | advertisement | fraud` · riskLevel: `low` 0-39, `medium` 40-69, `high` 70-100 (yalnız gateway hesaplar; link `malicious` ise riskScore en az `risk.highThreshold`)
- `complaints.status`: `pending | received | in_review | resolved | rejected | failed` · `institution_complaints.status`: `RECEIVED | IN_REVIEW | RESOLVED | REJECTED`
- `notifications.status`: `queued | sent | failed` (+ readAt) · bildirim kanalı: `email | in_app` · eventType: `HIGH_RISK_DETECTED | FAMILY_INVITE | COMPLAINT_STATUS_CHANGED`
- verdict: `clean | malicious | unknown` · source: `blacklist | cache | safe_browsing` · `steps[].name`: `classify | link_check | reported_number | persist | notify`
- uygulama rolü: `user | admin` · üyelik rolü: `protected | guardian` · `user_feedback.status`: `pending | approved | rejected` · `scam_patterns.type`: `keyword | regex`

## 6. İndeksler — NoSQL 8

| Koleksiyon | İndeks | Tür / amaç |
|---|---|---|
| users · devices | `{email: 1}` unique · `{userId: 1, deviceKey: 1}` unique | Benzersiz; girişte upsert |
| sessions · link_checks | `{expiresAt: 1}` expireAfterSeconds 0 · `{urlHash: 1}` unique | TTL; önbellek |
| messages | `{userId: 1, 'analysis.label': 1, createdAt: -1, 'analysis.riskScore': 1}` · `{userId: 1, createdAt: -1, _id: -1}` · `{'links.verdict': 1, createdAt: -1}` · `{text: 'text'}` (turkish) | Bileşik (ESR kuralı); mesaj geçmişi; multikey; metin |
| scam_categories · scam_patterns | `{slug: 1}` unique, `{parentId: 1}` · `{code: 1}` unique, `{categorySlug: 1, isActive: 1}` | Ağaç; kalıp eşleme |
| reported_numbers · blacklisted_domains | `{number: 1}` unique, `{reportCount: -1}` · `{domain: 1, source: 1}` unique, `{domain: 1, isActive: 1}`, `{expiresAt: 1}` TTL | Upsert, sıralama; covered query; Safe Browsing kaydının süresi (#105) |
| complaints · institution_complaints | `{userId: 1, messageId: 1}` unique, `{createdAt: 1, reportedNumber: 1}` · `{complaintNo: 1}` unique, `{clientReferenceNo: 1}` unique, `{status: 1, updatedAt: 1}` | Tekrarda 409, haftalık rapor; SOAP sorgusu, tekrar engeli, durum ilerletme turu |
| notifications · notification_templates | `{dedupeKey: 1}` unique · `{userId: 1, createdAt: -1}` · `{nextAttemptAt: 1}` partial: status = queued · `{eventType: 1, channel: 1}` unique | Tekrar engeli; bildirim merkezi; yeniden deneme; şablon upsert'ü |
| user_feedback · model_versions | `{userId: 1, messageId: 1}` unique, `{status: 1, createdAt: 1}` · `{version: 1}` unique, `{isActive: 1}` unique + partial | Mesaj başına tek geri bildirim (#137), onay listesi; tek etkin model |
| training_samples | `{textHash: 1}` unique, `{label: 1, split: 1}` | Kişi 1'in yinelenebilir aktarımı; sınıf × bölme sayımı |
| family_groups · analysis_results | `{'members.userId': 1}`, `{'invites.token': 1}`, `{ownerId: 1}` unique · `{messageId: 1}`, `{createdAt: -1}` | Multikey, kişi başına tek kurduğu grup (#118); detay ve sağlama pipeline'ı |
| audit_logs · risk_events | `{actorId: 1, at: -1}` · `{'meta.category': 1, ts: -1}` | Zaman sıralı okuma |

Diğer stratejiler: `explain('executionStats')` ile önce/sonra, `hideIndex`, projeksiyon ve `.lean()`, `$match`'i öne alma, daily_stats ile ön hesaplama, `$indexStats`.

Kurulan indeksler ve ölçümleri (K4-10): [`nosql/performance.md`](nosql/performance.md). Bu tablo tasarım listesidir; bugün onu kullanan sorgu olmayanlar (`audit_logs {actorId, at}`, `reported_numbers {reportCount}`, `risk_events {'meta.category', ts}`, `scam_*` ikincil indeksleri, `analysis_results {createdAt}`) kurulmadı. `notifications` için `{userId, createdAt}` yerine `{userId, channel, createdAt}` kuruldu (#154).

## 7. Veritabanı kullanıcıları — NoSQL 9 (7 kullanıcı; altısı aynı adlı özel rolle)

| Kullanıcı | Servis | Yetkiler |
|---|---|---|
| gateway_rw | gateway | Kendi yazdığı koleksiyonlarda okuma-yazma (settings dahil); audit_logs yalnız insert; roles, scam_*, education_contents, model_versions, blacklisted_domains ve **notifications yalnız find**; institution_complaints, training_samples, link_checks yok |
| link_check_rw | link-check | link_checks okuma-yazma; blacklisted_domains find, insert, update |
| notification_rw | notification | notifications okuma-yazma (readAt dahil tek yazan); notification_templates, family_groups, users find |
| complaint_soap_rw | complaint-soap | Yalnız institution_complaints |
| ml_service | ml-service | training_samples, model_versions yazma; user_feedback find + update (usedInModelVersion); scam_patterns find |
| analyst_ro | analist (mongosh/Compass) | Stats koleksiyonlarında find; users yerine maskeli `v_users_masked` görünümü |
| admin | yönetim, seed, init | Şema, indeks, rol yönetimi (kök kullanıcı); audit_logs'u okuyan kullanıcı |

Okundu işareti: gateway `PATCH /internal/notifications/:id/read` ve `POST /internal/notifications/read-all` uçlarına iletir, readAt'i notification servisi yazar. Uygulama rolleri ayrıdır: `roles` koleksiyonu + JWT `role` (`user | admin`); guardian uygulama rolü değil, aile grubu üyelik rolüdür. Son kullanıcılar MongoDB kullanıcısı değildir.

## 8. Kümeleme (= aggregation pipeline) ve kullanıcı tanımlı fonksiyonlar — NoSQL 6 ve 7

Hocanın cevabı: "veri kümeleme" = aggregation pipeline; cluster kurulmaz. Dört stats ucu = dört pipeline = ön yüzde dört grafik/kutucuk. Ortak parametreler: `weeks` (varsayılan 8; 1-26), `limit` (varsayılan 10; 1-50). Zaman birimi hafta (`$dateTrunc`, pazartesi, `Europe/Istanbul`). Üreticiler `packages/db-models/pipelines/` altında; mongosh betikleri ve gateway stats modülü aynı tanımı kullanır.

| Uç (GET /api/v1/stats/…) | Kaynak → aşamalar | Ön yüz |
|---|---|---|
| summary | daily_stats → `$match` → `$group` → `$project` (+ model_versions'tan activeModelVersion); yanıt `{weeks, total, byLabel, byRiskLevel, fraudRate, activeModelVersion}` | Özet kutucukları |
| weekly-by-category | risk_events → `$match` → `$group` (hafta, kategori) → `$lookup` scam_categories → `$sort` | Yığılmış sütun |
| top-reported-numbers | complaints → `$match` → `$group` (numara, hafta) → `$group` → `$sort` → `$limit` → `$lookup` reported_numbers | Yatay çubuk |
| malicious-domains | messages → `$match` → `$unwind` links → `$match` → `$group` → `$sort` → `$limit` → `$lookup` blacklisted_domains | Yatay çubuk |

- Ek kanıt pipeline'ları (yalnız mongosh): sağlama (`$facet` + `$bucket`, sınırlar settings'teki iki eşikten) · kategori ağacı (`$graphLookup`) · 7 günlük hareketli ortalama (`$setWindowFields`) · daily_stats'i yeniden hesaplama (`$merge`).
- UDF (yalnız mongosh kanıt betikleri; REST pipeline'ları yerleşik operatör kullanır): `$function` ile `riskLevel()` (3 bant) ve `maskPhone()`; `$accumulator` ile kategori başına en sık tetikleyici terimler; `load()` ile yüklenen kabuk yardımcıları.

## 9. Açık kalanlar

- Hocaya sorulan ve cevabı beklenen (ORT-03): "iç içe koleksiyon" = gömülü belge/dizi mi; kullanıcı tanımlı fonksiyon için `$function` yeterli mi. Cevap gelene kadar §2 gömülü yapılarla, §8 `$function` + `$accumulator` + kabuk yardımcılarıyla ilerler.
- MongoDB sürüm davranışı (betikte doğrulanacak): 8.x'te `$function` / `$accumulator` kullanımdan kaldırma uyarısı; time-series koleksiyonunda `$jsonSchema` desteği; 7.0'da `getCollectionInfos` çıktısındaki `system.buckets.*` satırı; init betiklerinde `process.env` okuma; text indekste `turkish` dil desteği; sunucu JS motorunda `toLocaleLowerCase('tr')`.
