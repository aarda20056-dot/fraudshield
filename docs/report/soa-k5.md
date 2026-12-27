# SOA ve NoSQL Raporları İçin Ön Yüz Girdisi (Kişi 5 — K5-12)

Kart: K5-12 (#60). Yazan: Kişi 5. Bu belge, SOA raporunun ([`docs/soa-report.md`](../soa-report.md), §5.4 ve §11) **"1. İşletme alanı / Ön yüz"** girdisini ve NoSQL raporunun yönetim panosu bileşen-uç-pipeline özetini sağlar.

Katman adları [`decisions.md`](../decisions.md) §13.1 ve [`soa-layers.md`](../soa-layers.md) §1 ile uyumludur. Aşağıdaki tüm ifadeler `main` dalındaki kaynak dosyalar üzerinden doğrulanmıştır; henüz açık PR'larda duran ya da kod dondurması (`ORT-05`) sonrası canlı ortamla tamamlanacak maddeler §5'te açıkça işaretlenmiştir.

---

## 1. 1. İşletme Alanı Katmanı ve Mimari Konum (SOA Raporu §5.4)

| Konu | Uygulama ve Sınır | Kaynak |
|---|---|---|
| Katman | **1. İşletme alanı** (kullanıcıya dönük sunum katmanı) | [`soa-layers.md`](../soa-layers.md) §1 |
| Aktörler | Korunan Kullanıcı (`user`), Koruyucu Üye (`user` + aile rolü `guardian`), Yönetici (`admin`), Kurum (kurum yanıtları gateway ve `complaint-soap` üzerinden izlenir) | [`role-screen-endpoint-matrix.md`](../role-screen-endpoint-matrix.md) |
| Teknoloji yığını | Vue 3 (Composition API, `^3.5.47`), Vuetify 4 (`^4.3.6`), Pinia (`^4.1.0`), Vue Router 5 (`^5.6.1`), Axios (`^1.22.0`) | [`frontend/package.json`](../../frontend/package.json), [`frontend/src/main.js`](../../frontend/src/main.js), [`frontend/src/plugins/vuetify.js`](../../frontend/src/plugins/vuetify.js) |
| Tek giriş noktası | Tüm HTTP çağrıları yalnızca REST API geçidine (`gateway`, `:8080/api/v1` ve `/health`) gider; ön yüz hiçbir mikroservisi (`ml-service`, `link-check`, `notification`, `complaint-soap`, MongoDB) doğrudan çağırmaz | [`frontend/src/services/api.js`](../../frontend/src/services/api.js) |
| Görünüm sayısı | 18 panel görünümü (`Login`, `Register`, `Analyze`, `History`, `HistoryDetail`, `Family`, `FamilyInvite`, `Complaints`, `ComplaintDetail`, `Notifications`, `EducationList`, `EducationDetail`, `Settings`, `AdminStats`, `AdminFeedback`, `AdminSettings`, `Forbidden` `/403`, `NotFound`) + 1 misafir tanıtım görünümü (`LandingView`, `/`, `#196`) | [`frontend/src/router/index.js`](../../frontend/src/router/index.js), [`docs/frontend/screens.md`](../frontend/screens.md) |

### 1.1 Servis Katmanı Ayrımı

İş ve veri kuralları ön yüzde yeniden yazılmaz; ön yüz yalnızca [`frontend/src/services/`](../../frontend/src/services/) modülleri üzerinden gateway sözleşmesini tüketir:

| Modül | Sorumlu Uçlar | Kaynak |
|---|---|---|
| Kimlik ve oturum | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET`/`PATCH /users/me`, `GET /users/me/devices` | [`authService.js`](../../frontend/src/services/authService.js) |
| Mesaj analizi ve geçmiş | `POST /messages/analyze`, `GET /messages`, `GET /messages/:id`, `POST /messages/:id/feedback` | [`messageService.js`](../../frontend/src/services/messageService.js) |
| Kurum ihbarları | `POST /complaints` (`failed` ihbarı aynı `messageId` ile yeniden gönderme dahil), `GET /complaints`, `GET /complaints/:id` | [`complaintService.js`](../../frontend/src/services/complaintService.js) |
| Aile grupları ve uyarılar | `POST /family-groups`, `GET /family-groups/mine`, `POST /family-groups/:groupId/invites`, `POST /family-invites/:token/accept`, `DELETE /family-groups/:groupId/members/:userId`, `GET /family-alerts` | [`familyService.js`](../../frontend/src/services/familyService.js) |
| Bildirim merkezi | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET`/`PUT /users/me/notification-preferences` | [`notificationService.js`](../../frontend/src/services/notificationService.js) |
| Eğitim ve yönetim | `GET /education-contents`, `GET /education-contents/:slug`, `GET /stats/*`, `GET /admin/feedback`, `PATCH /admin/feedback/:id`, `GET`/`PUT /admin/settings` | [`educationService.js`](../../frontend/src/services/educationService.js), [`statsService.js`](../../frontend/src/services/statsService.js), [`adminService.js`](../../frontend/src/services/adminService.js) |

---

## 2. Güvenlik, Oturum Yönetimi ve Yarış Durumu Koruması

1. **Belirteç ve yenileme akışı:** Erişim ve yenileme belirteçleri `localStorage` üzerinde tutulur; `withCredentials: false` ile çerez kullanılmaz ve yenileme gövdede `{ refreshToken }` alanıyla gönderilir ([`api.js`](../../frontend/src/services/api.js), [`auth-checklist.md`](../frontend/auth-checklist.md)). Eşzamanlı `401` yanıtları tek yenileme vaadini (promise) paylaşır; yenileme başarısız olursa oturum temizlenip `/login?redirect=...` rotasına yönlenir.
2. **Çıkış ve geç yanıt yarış koruması (`[K5-05]`):** [`requestGuard.js`](../../frontend/src/stores/requestGuard.js) içindeki `createRequestGuard()` monotonik kuşak sayacı (`generation`), tüm kullanıcı kapsamlı Pinia depolarına (`auth`, `analysis`, `history`, `complaints`, `family`, `notifications`, `settings`, `admin`, `stats`) entegre edilmiştir. Çıkış veya yeni kullanıcı girişi sonrası geç dönen eski istek yanıtları ve hataları yeni oturumun state'ini ezmeden elenir.
3. **Rol tabanlı rota koruması:** `router.beforeEach` koruması oturum dolmadan (`authStore.hydrate()`) yönlendirme yapmaz; `admin` gerektiren `/admin/*` rotalarına normal `user` erişmeye çalıştığında `/403` görünümüne düşer ([`ForbiddenView.vue`](../../frontend/src/views/ForbiddenView.vue)).
4. **XSS ve bağlantı güvenliği:** Kullanıcıdan veya modelden gelen hiçbir içerikte `v-html` kullanılmaz. [`HighlightedText.vue`](../../frontend/src/components/HighlightedText.vue) riskli ifadeleri düz metin düğümleri ve `<mark>` ile vurgular; [`LinkResultList.vue`](../../frontend/src/components/LinkResultList.vue) tehlikeli ve bilinmeyen (`unknown`) bağlantıları tıklanamaz düz metin olarak gösterir ve `unknown` bağlantılara "Güvenli" etiketi basmaz.
5. **Bilgilendirme ve erişilebilirlik:** Sonuç kartında (`ResultCard.vue`) risk düzeyi renge ek olarak ikon ve metinle (`RiskIndicator.vue`) verilir; [`TechnicalDetailPanel.vue`](../../frontend/src/components/TechnicalDetailPanel.vue) `steps[]`, `modelVersion` ve kurum ihbarlarında `complaintNo` ile `rawSoapEnvelope` içeriğini açılır panelde gösterir. [`AppLayout.vue`](../../frontend/src/components/AppLayout.vue) ve `SettingsView.vue` üzerinden kalıcı büyük yazı tipi ve mobil alt gezinme/tablo-kart dönüşümü sağlanır.

---

## 3. Sistem Kip Göstergesi ve Türkçe Hata Eşlemesi

- **Kip şeffaflığı ([`ModeIndicator.vue`](../../frontend/src/components/ModeIndicator.vue) / [`stores/health.js`](../../frontend/src/stores/health.js)):** Üst çubuktaki kip göstergesi `VITE_USE_MOCKS=true` iken ya da `GET /health` yanıtında `modes.modelBackend=stub` / `modes.safeBrowsingMode=mock` gördüğünde **"Sahte kip etkin"** uyarısını gösterir; gerçek kiplerde ve bütün servisler ayaktayken **"Canlı kip"** yazar.
- **Standart Türkçe hata dili ([`errorMessages.js`](../../frontend/src/services/errorMessages.js)):** Gateway'den dönen `{ code, message, details, requestId }` zarfı makine koduna göre Türkçeleştirilir (`503 ML_UNAVAILABLE`, `504 ML_TIMEOUT`, `502 COMPLAINT_SERVICE_UNAVAILABLE`, `409 COMPLAINT_ALREADY_EXISTS`, `409 FAMILY_INVITE_ALREADY_ACCEPTED`, `403 FAMILY_INVITE_EMAIL_MISMATCH` vb.) ve [`ErrorBox.vue`](../../frontend/src/components/ErrorBox.vue) bileşeninde destek başvurusu için `requestId` ile birlikte gösterilir.

---

## 4. NoSQL Raporu İçin Yönetim Panosu Eşlemesi (`[K5-10]`)

`/admin/stats` ([`AdminStatsView.vue`](../../frontend/src/views/AdminStatsView.vue)) ekranı yalnızca `admin` rolüne açıktır (`user` rolünde `/403`, gateway uçlarında `403 FORBIDDEN`). Ön yüz veriyi yeniden hesaplamaz; gateway'in döndürdüğü aggregation çıktısını Chart.js (`vue-chartjs`) grafikleri ve ekran okuyucu uyumlu veri tablolarıyla ("Tablo olarak göster") doğrudan çizer:

| Ön Yüz Bileşeni | Çağrılan Uç | Kaynak Pipeline & Koleksiyon (`stats-mapping.md`) |
|---|---|---|
| [`SummaryTiles.vue`](../../frontend/src/components/charts/SummaryTiles.vue) | `GET /api/v1/stats/summary` | `summaryPipeline` (`daily_stats`) + aktif model bilgisi |
| [`WeeklyByCategoryChart.vue`](../../frontend/src/components/charts/WeeklyByCategoryChart.vue) | `GET /api/v1/stats/weekly-by-category` | `weeklyByCategoryPipeline` (`risk_events`) |
| [`TopReportedNumbersChart.vue`](../../frontend/src/components/charts/TopReportedNumbersChart.vue) | `GET /api/v1/stats/top-reported-numbers` | `topReportedNumbersPipeline` (`complaints`, `reported_numbers`) |
| [`MaliciousDomainsChart.vue`](../../frontend/src/components/charts/MaliciousDomainsChart.vue) | `GET /api/v1/stats/malicious-domains` | `maliciousDomainsPipeline` (`messages.links[]`) |

Her görsel bileşenin altında **"Kaynak: <koleksiyon> → <pipeline> → <uç>"** notu yer alır. Gerçek veritabanı ile tam seed üzerinde grafiklerin `mongosh` ve API yanıtlarıyla `4/4` eşleştiği PR `#167` altındaki eşleşme kanıtlarında (`docs/evidence/mongo/10-stats-mapping/README.md`) belgelenmiştir.

---

## 5. Bilinen Kısıtlar ve Kod Dondurması Sonrası Tamamlanacaklar

1. **Belirteç saklama yöntemi (`localStorage`):** Yenilemeye dayanıklı SPA oturumu için `fs_access_token` ve `fs_refresh_token` değerleri `localStorage`'da tutulmaktadır ([`stores/auth.js`](../../frontend/src/stores/auth.js)); `HttpOnly` çerez alternatifine kıyasla istemci tarafı script riskini azaltmak amacıyla uygulamada `v-html` yasaklanmış, harici bağlantılar tıklanamaz düz metin olarak sınırlandırılmış ve çıkışta tüm kullanıcı depoları sıfırlanmıştır.
2. **Test kapsamı (`main`):** Vitest + `@vue/test-utils` ile `RiskIndicator`, `HighlightedText`, `LinkResultList`, `authInterceptor`, `authAndRouter`, `resilienceScenarios`, `errorMessages`, `ResultCardAndLogout`, `ModeIndicatorAndSettings`, `familyAndNotifications`, `landing`, `designTokensAndTheme` ve `shellAndComponents` test dosyaları CI üzerinde otomatik koşmaktadır.
3. **Canlı ortam ekran görüntüleri ve ağ izi:**
   - `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false` ile `#217` üzerinden `main`'e alınan canlı kip kanıtları mevcuttur: [`S4-canli-kip.png`](../evidence/frontend/real-gateway/S4-canli-kip.png), [`S4-Gercek-Gateway-Ag-Kaydi.md`](../evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md) ve [`S6-analiz-teknik-ayrinti.png`](../evidence/frontend/real-gateway/S6-analiz-teknik-ayrinti.png). Bu kanıtlar `ORT-05` sürüm adayı etiketinde (`v1.0-rc1`) son kez doğrulanacaktır.
