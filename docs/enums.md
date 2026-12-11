# Enum tablosu (ORT-02)

Bütün sabit değerlerin tek tablosu. Kaynak [`decisions.md`](decisions.md) §2-§7 ve §13; çelişkide decisions.md geçerlidir. Değer eklemek ya da değiştirmek decisions.md'deki değişiklik kuralına tabidir (PR + etkilenen kişilerin onayı + kanalda duyuru).

Kodda tek kaynak: Node tarafında `packages/db-models/enums.js` (Kişi 4), Python tarafında `classifier.proto` (Kişi 1). Bu tablo ile o dosyalar aynı değerleri taşır.

> **Durum: taslak.** Sözleşme toplantısında dört sözleşme dosyasıyla (proto, OpenAPI, WSDL, Mongo şeması) satır satır karşılaştırılır; sonra `contracts-v1` etiketiyle dondurulur.

## Mesaj ve analiz

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `label` (REST, Mongo, etiketleme) | `normal` · `advertisement` · `fraud` | AnalysisResult, messages.analysis, analysis_results, training_samples, user_feedback.suggestedLabel | Kişi 1 / Kişi 2 |
| `Label` (proto) | `LABEL_UNSPECIFIED = 0` · `LABEL_NORMAL = 1` · `LABEL_ADVERTISEMENT = 2` · `LABEL_FRAUD = 3` | ClassifyResponse.label | Kişi 1 |
| `riskLevel` | `low` (0-39) · `medium` (40-69) · `high` (70-100) | AnalysisResult, messages.analysis, risk_events.meta | Kişi 2 (yalnız gateway hesaplar) |
| `channel` | `sms` · `whatsapp` · `email` | ClassifyRequest.channel, POST /messages/analyze, messages, risk_events.meta | Kişi 2 |
| `steps[].name` | `classify` · `link_check` · `reported_number` · `persist` · `notify` | AnalysisResult.steps, analysis_results.steps | Kişi 2 |
| `scam_categories.slug` (= `categorySlug`) | `urgency` · `credential-request` · `prize-reward` · `institution-impersonation` · `suspicious-link` · `money-transfer` · `other` | triggers[].category, scam_patterns, education_contents, complaints.category, risk_events.meta.category | Kişi 1 (liste), Kişi 4 (seed) |
| `scam_patterns.type` | `keyword` · `regex` | scam_patterns | Kişi 1 |

**Eşleme kuralları**

- Proto → REST: `LABEL_NORMAL → normal`, `LABEL_ADVERTISEMENT → advertisement`, `LABEL_FRAUD → fraud`. Dönüşüm yalnız gateway'de yapılır; `LABEL_UNSPECIFIED` gelirse gateway hata loglar ve 502 döner. *(Toplantıda onaylanacak: decisions.md bu durumu tanımlamıyor.)*
- `riskLevel` bant sınırları sabit değildir: `settings` koleksiyonundaki `risk.mediumThreshold` (varsayılan 40) ve `risk.highThreshold` (varsayılan 70) değerlerinden okunur.
- `category` = en yüksek ağırlıklı tetikleyicinin `categorySlug` değeri; tetikleyici yoksa `other`.

## Link kontrolü

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `verdict` | `clean` · `malicious` · `unknown` | AnalysisResult.links[], messages.links[], link_checks | Kişi 2 |
| `source` | `blacklist` · `cache` · `safe_browsing` · `null` | AnalysisResult.links[], messages.links[] | Kişi 2 |

`null` yalnızca link-check'e ulaşılamadığında görülür; o durumda `verdict` her zaman `unknown`'dır.

## İhbar

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `complaints.status` (gateway) | `pending` · `received` · `in_review` · `resolved` · `rejected` · `failed` | complaints, complaints.statusHistory[], GET /complaints | Kişi 2 |
| Kurum durumu (SOAP) | `RECEIVED` · `IN_REVIEW` · `RESOLVED` · `REJECTED` | complaint.wsdl, institution_complaints | Kişi 3 |
| `ComplaintFault.code` | `INVALID_REQUEST` · `COMPLAINT_NOT_FOUND` (ikisi `soap:Client`) · `INTERNAL_ERROR` (`soap:Server`) | complaint.wsdl (`tns:FaultCode`) | Kişi 3 |

**Gateway ↔ kurum eşlemesi**

| complaints.status | Kurum durumu | Ne zaman |
|---|---|---|
| `pending` | – | Kayıt açıldı, SOAP çağrısı henüz dönmedi |
| `received` | `RECEIVED` | CreateComplaint başarılı |
| `in_review` | `IN_REVIEW` | Durum eşitleme işi değişikliği gördü |
| `resolved` | `RESOLVED` | 〃 |
| `rejected` | `REJECTED` | 〃 |
| `failed` | – | ComplaintFault, zaman aşımı ya da servis kapalı; aynı `clientReferenceNo` ile yeniden denenebilir |

## Aile ve kullanıcı

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| Uygulama rolü (JWT `role`) | `user` · `admin` | users.role, roles.name, JWT | Kişi 2 |
| Üyelik rolü | `protected` · `guardian` | family_groups.members[].role, invites[].role | Kişi 3 |
| İzin adı biçimi | `<module>:<action>` (ör. `messages:analyze`, `complaints:create`, `stats:read`) | roles.permissions[] | Kişi 2 (liste), Kişi 4 (seed) |

Üyelik rolü uygulama rolü değildir; ekranın aile bölümünde ne gösterileceği GET /family-groups/mine yanıtından çıkar, JWT'den değil.

## Bildirim

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `eventType` | `HIGH_RISK_DETECTED` · `FAMILY_INVITE` · `COMPLAINT_STATUS_CHANGED` | POST /internal/notifications, notifications, notification_templates | Kişi 3 |
| Bildirim kanalı | `email` · `in_app` | notifications.channel, notification_templates.channel | Kişi 3 |
| `notifications.status` | `queued` · `sent` · `failed` (okunma ayrı alan: `readAt`) | notifications | Kişi 3 |

`users.preferences.notifications.inApp` alanı `in_app` kanalının karşılığıdır. 3 olay × 2 kanal = 6 şablon.

## Geri bildirim

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `user_feedback.status` | `pending` · `approved` · `rejected` | user_feedback, GET /admin/feedback?status=, PATCH /admin/feedback/:id | Kişi 4 |

## Kipler ve ayarlar

| Ad | Değerler | Varsayılan (.env.example) | Demo ve kanıt |
|---|---|---|---|
| `MODEL_BACKEND` | `real` · `stub` | `stub` | `real` |
| `SAFE_BROWSING_MODE` | `live` · `mock` | `mock` | `live` |
| `VITE_USE_MOCKS` | `true` · `false` | `true` | `false` |

| `settings` anahtarı | Varsayılan |
|---|---|
| `risk.mediumThreshold` | 40 |
| `risk.highThreshold` | 70 |

## REST sabitleri

| Ad | Değerler |
|---|---|
| HTTP durum kodları | `400` · `401` · `403` · `404` · `409` · `429` · `502` · `503` · `504` |
| Uygulama hata kodları | 19 kod; tam liste ve HTTP karşılıkları [`api-conventions.md`](api-conventions.md) §5 (ör. `ML_UNAVAILABLE` 503, `COMPLAINT_SERVICE_UNAVAILABLE` 502) |
| `/health.status` | `ok` · `degraded` (bir servis `down` ise `degraded`); her servisin durumu `up` · `down` · `null` |
| `/health.services` anahtarları | `mongo` · `mlService` · `linkCheck` · `notification` · `complaintSoap` |
| Stats parametreleri | `weeks` 1-26 (varsayılan 8) · `limit` 1-50 (varsayılan 10) |

## Mongo'ya özgü değerler (K4-02)

Kart metinlerinde geçen ve yalnız veritabanında görülen değerler. Ayrıntı ve örnek belgeler: [`nosql/data-model.md`](nosql/data-model.md).

| Enum | Değerler | Nerede | Sahibi |
|---|---|---|---|
| `messages.senderKind` | `phone` · `alphanumeric` | messages (yalnız sms; `sender` değerinden türetilir) | Kişi 4 (model), Kişi 2 (yazar) |
| `blacklisted_domains.source` | `seed` · `safe_browsing` | blacklisted_domains | Kişi 2 / Kişi 4 |
| `training_samples.source` | `turkish_sms` · `collected` · `synthetic` · `feedback` | training_samples | Kişi 1 |
| `training_samples.split` | `train` · `val` · `test` | training_samples | Kişi 1 |
| `audit_logs.action` biçimi | `<module>.<işlem>` (ör. `auth.login.success`, `auth.login.failure`, `complaints.create`, `admin.feedback.review`, `admin.settings.update`) | audit_logs | Kişi 2 (yazar) · *(öneri; toplantıda onaylanacak)* |
| `daily_stats` sayaç anahtarları | `totals.label.{normal, advertisement, fraud}` · `totals.riskLevel.{low, medium, high}` · `totals.channel.{sms, whatsapp, email}` · `hourly.<"00"-"23">` | daily_stats (`recordAnalysisStats()`) | Kişi 4 |

## Toplantıda kapatılacak açık noktalar

1. `LABEL_UNSPECIFIED` gelirse gateway ne döner? (öneri: 502 `ML_BAD_RESPONSE`, loglanır; K2-01 sözleşmesinde bu biçimde yazıldı, ORT-02'de onaylanacak)
2. ~~`ComplaintFault.code` için `COMPLAINT_NOT_FOUND` dışındaki kodlar~~ → K3-01'de kapandı: `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND`, `INTERNAL_ERROR` (toplantıda onaylanacak)
3. REST hata gövdesindeki `code` değerlerinin tam listesi: **öneri hazır**, [`api-conventions.md`](api-conventions.md) §5 (K2-01; ORT-02'de onaylanacak)
4. `/health.status` değerleri ve her servisin durum değeri: **öneri hazır**, `ok` · `degraded` ve `up` · `down` · `null` ([`api-conventions.md`](api-conventions.md) §8; ORT-02'de onaylanacak)
