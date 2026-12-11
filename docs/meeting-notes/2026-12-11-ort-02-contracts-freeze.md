# Toplantı Notu — `[ORT-02]` Sözleşme Kontrolü ve Dondurma Tutanağı (`contracts-v1`)

- **Tarih:** 2026-12-11
- **Yöneten:** Kişi 5 (`@Mucahit7288`)
- **Katılımcılar:** Kişi 1, Kişi 2, Kişi 3, Kişi 4, Kişi 5
- **Amaç:** Dört sözleşme dosyasının (`classifier.proto`, `gateway.yaml`, `complaint.wsdl`, MongoDB şemaları), 6 katman tablosunun ve `docs/enums.md` dosyasının `docs/decisions.md` ile satır satır doğrulanıp `contracts-v1` etiketiyle dondurulması.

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
| **6 Katmanlı SOA Tablosu** | `docs/soa-layers.md` | ✅ Tamam | Hocanın kesin katman adları (1. İşletme alanı … 6. Operasyonel bileşenler) birebir kullanılmış, eski adlar temizlenmiştir. Slayttaki tanım sütununun ders slaytıyla son teyidi K2-11'de kapanır. |
| **Rol × Ekran × Uç Matrisi & Enumlar** | `docs/role-screen-endpoint-matrix.md`, `docs/enums.md` | ✅ Tamam | 35/35 uç ekranlara/altyapıya bağlı; `enums.md` içindeki 4 açık madde kapatıldı ve `durum: donduruldu (contracts-v1)` olarak güncellendi. |

---

## 2. Uçtan Uca Analiz Yanıtı Alan İzleme (`ClassifyResponse` → Ön Yüz)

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

## 3. Otomatik Sözleşme Doğrulaması

```text
npm run check:contracts  # redocly lint contracts/openapi/gateway.yaml + node --test "tests/contracts/*.test.mjs"
```

Sonuç: Tüm OpenAPI şema/örnek kontrolleri ve sözleşme uyum testleri yeşil; `contracts-v1` etiketi atılmaya hazır.
