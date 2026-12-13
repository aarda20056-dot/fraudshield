# Toplantı Notu — `[ORT-02]` Sözleşme Kontrolü ve Dondurma Tutanağı (`contracts-v1`)

- **Tarih:** 2026-12-11 (inceleme düzeltmeleri: 2026-12-12)
- **Yöneten:** Kişi 5 (`@Mucahit7288`)
- **Katılımcılar:** Kişi 1, Kişi 2, Kişi 3, Kişi 4, Kişi 5
- **Amaç:** Dört sözleşme dosyasının (`classifier.proto`, `gateway.yaml`, `complaint.wsdl`, MongoDB şemaları), 6 katman tablosunun, `K5-02` ekran envanteri/tel kafes sunumunun ve `docs/enums.md` dosyasının `docs/decisions.md` ile satır satır doğrulanıp ekip onayı sonrası `contracts-v1` etiketiyle dondurulması.

---

## 1. Sözleşme Kontrol Listesi

| Alan | Dosya(lar) | Durum | Notlar |
|---|---|---|---|
| **Ortak Sözlük & Kural** | `docs/decisions.md` | ✅ Tamam | Değişiklik kuralı dosya başında; §13.7 (SOAP/bildirim ekleri) işlenmiş ve tutarlı. |
| **gRPC Sözleşmesi** | `contracts/proto/classifier.proto`, `docs/grpc-contract.md` | ✅ Tamam | `package fraudshield.v1`, `ClassifierService.ClassifyMessage` + `grpc.health.v1`; `ClassifyRequest {message_id, text, sender, channel}`, `ClassifyResponse {label, risk_score, probabilities, triggers[] {term, category, weight, pattern_code}, model_version}`; `Label` enum sırası 0..3; alanlar `snake_case`. |
| **OpenAPI Sözleşmesi** | `contracts/openapi/gateway.yaml`, `docs/api-conventions.md` | ✅ Tamam | OpenAPI 3.0.3, `/api/v1` altında 8 grup / 35 operasyon tam şema ve örneklerle; `{items, page, limit, total}` sayfalama zarfı; hata gövdesi `{code, message, details, requestId}` (27 kod); `{refreshToken}` gövde + 7 gün ömür; kökte `GET /health` ve `/api/v1/docs`. `npm run check:contracts` hatasız geçti. |
| **Dahili Uçlar & Kipler** | `docs/notification-contract.md`, `.env.example`, `docker-compose.yml` | ✅ Tamam | `POST /internal/notifications` → `{notificationIds[], recipientCount}`, `familyNotified = recipientCount > 0`; okundu uçları `notification` servisine iletilir; `POST /internal/link-check {urls[]}`; kipler `MODEL_BACKEND=real\|stub`, `SAFE_BROWSING_MODE=live\|mock`, `VITE_USE_MOCKS=true\|false`. |
| **WSDL & SOAP** | `contracts/wsdl/complaint.wsdl`, `docs/soap-examples.md` | ✅ Tamam | Ad alanı `urn:fraudshield:complaint:v1`; `CreateComplaint` / `GetComplaintStatus` + `ComplaintFault {code, message}` (`INVALID_REQUEST`, `COMPLAINT_NOT_FOUND`, `INTERNAL_ERROR`); `CMP-[0-9]{4}-[A-Z0-9]{8}`; `clientReferenceNo` (`[a-f0-9]{24}`) tekrar koruması; `rawSoapEnvelope {request, response}`. |
| **MongoDB 24 Koleksiyon** | `docs/nosql/data-model.md`, `db/init/01-collections.js` | ✅ Tamam | Veritabanı `fraudshield`; 23 koleksiyon + 1 time-series (`risk_events`) = 24; gömülü yapılar (`users.preferences`, `family_groups.members[]/invites[]`, `messages.analysis/links[]`, `complaints.statusHistory[]`); camelCase alanlar; `roles` izin biçimi `<module>:<action>`. |
| **6 Katmanlı SOA Tablosu** | `docs/soa-layers.md` | 🟡 Takip (K2-11) | Hocanın kesin katman adları (1. İşletme alanı … 6. Operasyonel bileşenler) birebir kullanılmış, eski adlar temizlenmiştir. Slayttaki tanım sütununun ders slaytıyla son teyidi K2-11 (`PR #108`) ile kapanır. |
| **Rol × Ekran × Uç Matrisi & Enumlar** | `docs/role-screen-endpoint-matrix.md`, `docs/enums.md` | 🟡 Düzeltme PR'ı | 35/35 uç ekranlara/altyapıya bağlı; `safeBrowsingMode: null`, `LABEL_UNSPECIFIED` notu, `packages/db-models/enums.js` durumu ve `/403` satırı düzeltildi — Kişi 1–4 onayı bekleniyor. |

---

## 2. `K5-02` Ekran Envanteri, Rol Matrisi ve Tel Kafes Sunumu (15 dk)

- **Sunan:** Kişi 5 (`@Mucahit7288`)
- **Sunulan Çıktılar:**
  1. `docs/frontend/screens.md` içindeki 18 rota tablosu (`AppLayout` alt/yan menü + `/403` + `404` + `/api/v1` dışındaki `GET /health`) ve `decisions.md` §3'teki `35 / 35` ucun ters eşlemesi.
  2. `docs/role-screen-endpoint-matrix.md` (`user`/`admin` JWT rolleri ve `/family` içindeki `protected`/`guardian` üyelik rolleri).
  3. `docs/frontend/wireframes/01..05.svg` tel kafesleri (Masaüstü `1280 px` + Mobil `360 px`), yaşlı dostu tipografi/kontrast (`18 px`, `48 px` dokunma hedefi, ≥ 4,5:1 kontrast) ve `frontend/src/locales/tr.js` Türkçe enum sözlüğü.
  4. `docs/soa-layers.md` **1. İşletme alanı** katman girdisi (ön yüzün yalnızca gateway REST ile konuştuğu teyidi).
- **Sunum Sonrası Düzeltmeler:** `02-analyze-states.svg` & `05-education-and-admin.svg` dosyalarındaki `360 px` mobil çerçeveler ve `/analyze` satırında `POST /complaints` eksikliği [PR #130](https://github.com/aarda20056-dot/fraudshield/pull/130) ile; `/403` anonim satırı da hem `#130` hem bu `ORT-02` düzeltme PR'ı ile giderildi.

---

## 3. Bulunan ve Kapatılan / Takibe Alınan Uyumsuzluklar

| Uyumsuzluk | Kaynak / Dosya | Karar / Çözüm | Durum |
|---|---|---|---|
| `LABEL_UNSPECIFIED` için çelişkili "toplantıda onaylanacak" notu | `docs/enums.md:23` | `502 ML_BAD_RESPONSE` kararıyla eşitlendi; çelişki kaldırıldı. | ✅ Kapatıldı |
| `ComplaintFault.code` ve 27 REST hata kodunun tekilleştirilmesi | `complaint.wsdl`, `api-conventions.md`, `gateway.yaml` | 3 SOAP fault ve 27 REST kodunun tamamı sözleşmede kilitlendi. | ✅ Kapatıldı |
| `safeBrowsingMode` için `null` değerinin eksik olması | `docs/enums.md:86` vs `gateway.yaml:2274` | `/health` yanıtı için `live · mock · null` değeri eklendi. | ✅ Kapatıldı |
| `packages/db-models/enums.js` tek kaynak durumu | `docs/enums.md:5` | `packages/db-models/enums.js` #138 PR'ında yazıldı; `db/init/01-collections.js` enum'ları bu dosyadan alıyor (#138 birleşince geçerli). | 🟡 Takip (`K4-04` / #138) |
| `audit_logs.action` biçiminin sahipsiz/tarihsiz açık bırakılması | `docs/enums.md:114` | Kişi 2 sahipliğinde, Kişi 4 onayıyla `2026-12-14` tarihli aksiyona bağlandı. | 🟡 Takip |
| `/403` anonim davranışının router ile çelişmesi (`Görür` / `404` vs `/login?redirect=/403`) | `role-screen-endpoint-matrix.md:27`, `screens.md:104`, `router/index.js:106-108` | Router korumasındaki gerçek davranışa (`/login?redirect=/403`) çekildi. | ✅ Kapatıldı |
| `/analyze` satırında `POST /complaints` eksikliği | `docs/frontend/screens.md:15` | `POST /complaints` eklendi (PR `#130`). | ✅ Kapatıldı |
| `docs/soa-layers.md` ders slaytı karşılaştırma sütununun tamamlanması | `docs/soa-layers.md` | `K2-11` (`PR #108`) inceleme/birleştirme adımına bağlandı. | 🟡 Takip (`K2-11`) |
| `contracts-v1` etiketinin onaysız birleşen `#106` commit'ine (`65ad73f`) atılmış olması | Git etiketi `contracts-v1` | Kişi 1–4 inceleme ve onayından sonra güncel `main` commit'ine yeniden atanacak. | 🟡 Takip |

---

## 4. Uçtan Uca Analiz Yanıtı Alan İzleme (`ClassifyResponse` → Ön Yüz)

1. **`ml-service` (`ClassifyResponse`, gRPC `snake_case`):**
   `label` (`LABEL_NORMAL` \| `LABEL_ADVERTISEMENT` \| `LABEL_FRAUD`), `risk_score` (0–100), `probabilities`, `triggers[] {term, category, weight, pattern_code}`, `model_version`. (`LABEL_UNSPECIFIED` gelirse gateway 502 `ML_BAD_RESPONSE` döner.)
2. **Gateway Dönüşümü (`camelCase` & Risk Birleştirme):**
   - `label` küçük harfe çevrilir: `normal | advertisement | fraud`.
   - `link-check` sonucu `verdict === 'malicious'` olan en az 1 bağlantı varsa `riskScore = Math.max(riskScore, settings['risk.highThreshold'])` (varsayılan 70; eşik değişirse taban da değişir). `link-check` ulaşılamazsa `verdict: 'unknown'`, `source: null`.
   - Gönderen `reported_numbers` içindeyse yalnızca `recommendations[]` içine uyarı eklenir.
   - `riskLevel` (`low | medium | high`) **yalnızca gateway'de** `settings` (`risk.mediumThreshold` = 40, `risk.highThreshold` = 70) eşiklerinden hesaplanır.
3. **Veritabanı Yazımı:**
   - `messages`: `analysis` özet nesnesi, `links[]` ve kanala göre polimorfik alanlar.
   - `analysis_results`: ayrıntılı `triggers`, `pattern_code` → `matchedPatternIds` eşlemesi, `steps[] {name, durationMs}`.
4. **Ön Yüz (`ResultCard` & `TechnicalDetailPanel`):**
   - `AnalysisResult` alanlarını doğrudan tüketir; `riskLevel` eşik hesabı yapmaz; `triggers[].term` ile `HighlightedText` (`<mark>`, `v-html` yok) basar; `links[]` düz metin gösterilir; `TechnicalDetailPanel` `steps[]`, `modelVersion` ve `links[].source` bilgisini gösterir.

---

## 5. Otomatik Sözleşme Doğrulaması

```text
npm run check:contracts  # redocly lint contracts/openapi/gateway.yaml + node --test "tests/contracts/*.test.mjs"
```

Sonuç: OpenAPI şema/örnek kontrolleri ve sözleşme uyum testleri yeşil; bu düzeltme PR'ı Kişi 1–4 tarafından onaylanıp `main`'e birleştiğinde `contracts-v1` etiketi güncel `main` commit'ine taşınacaktır.

---

## Kararlar

- Dört sözleşme dosyasındaki (`classifier.proto`, `gateway.yaml`, `complaint.wsdl`, `01-collections.js` / `data-model.md`) şemalar, 35 REST operasyonu ve 27 uygulama hata kodu sabitlenmiştir.
- `LABEL_UNSPECIFIED` için `502 ML_BAD_RESPONSE`, `/health.modes.safeBrowsingMode` için `live | mock | null` ve `/403` anonim davranışı için `/login?redirect=/403` esas alınmıştır.
- `contracts-v1` etiketi yalnızca Kişi 1–4 onayından ve düzeltme PR'ının `main`'e birleşmesinden sonra geçerli sayılacaktır.

## Aksiyonlar

| Ne | Kim | Ne zamana |
|---|---|---|
| `ORT-02` inceleme düzeltme PR'ının gözden geçirilip onaylanması | Kişi 1, Kişi 2, Kişi 3, Kişi 4 | 2026-12-13 |
| Birleşme sonrası `contracts-v1` etiketinin güncel `main` commit'ine yeniden atılması | Kişi 5 (`@Mucahit7288`) | 2026-12-13 (onay ve birleşme hemen sonrası) |
| `docs/soa-layers.md` ders slaytı karşılaştırması ve son halinin birleştirilmesi (`K2-11` / `PR #108`) | Kişi 2 | 2026-12-13 |
| `packages/db-models/enums.js` dosyasının `docs/enums.md` değerleriyle oluşturulması ve `db/init/01-collections.js` ile bağlanması (`K4-04` / #138) | Kişi 4 | 2026-12-14 |
| `audit_logs.action` kesin aksiyon adlarının sabitlenmesi ve `docs/enums.md`'ye işlenmesi | Kişi 2 (Kişi 4 onayıyla) | 2026-12-14 |
