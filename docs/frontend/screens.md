# Dolandırıcılık Kalkanı — Ön Yüz Ekran Envanteri, Uç Eşlemesi ve Tasarım Dili (`[K5-02]`)

Bu belge [`docs/decisions.md`](../decisions.md) §3, §4, §11 ve §13.1–13.6 kararlarını esas alır. Tüm rota, dosya, bileşen ve enum adları **İngilizce**, kullanıcı arayüzü metinleri **Türkçe** (`frontend/src/locales/tr.js`) olarak tanımlanmıştır.

---

## 1. Ekran Envanteri (Rotalar ve Çağrılan Uçlar)

Taban REST yolu `/api/v1` (ör. `http://localhost:8080/api/v1`) olup kökteki `GET /health` bu tabanın dışındadır. Aşağıdaki uç adları `docs/decisions.md` §3 ile birebir aynıdır.

| # | Ekran | Rota | Görünüm Dosyası (`frontend/src/views/`) | Erişim (JWT `role`) | Çağrılan Uçlar (`/api/v1` altında, belirtilenler hariç) |
|---|---|---|---|---|---|
| 1 | Giriş | `/login` | `LoginView.vue` | Anonim (giriş yapmışsa `/analyze`) | `POST /auth/login` |
| 2 | Kayıt | `/register` | `RegisterView.vue` | Anonim (giriş yapmışsa `/analyze`) | `POST /auth/register` |
| 3 | Mesaj Kontrol (Ana Ekran) | `/analyze` | `AnalyzeView.vue` | `user`, `admin` | `POST /messages/analyze`, `POST /messages/:id/feedback`, `POST /complaints`, `GET /education-contents` |
| 4 | Mesaj Geçmişi | `/history` | `HistoryView.vue` | `user`, `admin` | `GET /messages` |
| 5 | Analiz Detayı | `/history/:id` | `HistoryDetailView.vue` | `user`, `admin` | `GET /messages/:id`, `POST /messages/:id/feedback`, `POST /complaints`, `GET /education-contents` |
| 6 | Aile Grubu & Uyarılar | `/family` | `FamilyView.vue` | `user`, `admin` | `GET /family-groups/mine`, `POST /family-groups`, `POST /family-groups/:id/invites`, `DELETE /family-groups/:id/members/:userId`, `GET /family-alerts` |
| 7 | Aile Daveti Kabul | `/family/invites/:token` | `FamilyInviteView.vue` | `user`, `admin` (yoksa `/login?redirect=...`) | `POST /family-invites/:token/accept` |
| 8 | İhbarlarım | `/complaints` | `ComplaintsView.vue` | `user`, `admin` | `GET /complaints`, `POST /complaints` (yalnız `failed` yeniden denemesi) |
| 9 | İhbar Detayı | `/complaints/:id` | `ComplaintDetailView.vue` | `user`, `admin` | `GET /complaints/:id`, `POST /complaints` (yalnız `failed` yeniden denemesi) |
| 10 | Bildirim Merkezi | `/notifications` | `NotificationsView.vue` | `user`, `admin` | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` |
| 11 | Dolandırıcılık Rehberi | `/education` | `EducationListView.vue` | `user`, `admin` | `GET /education-contents` |
| 12 | Eğitim İçeriği Detayı | `/education/:slug` | `EducationDetailView.vue` | `user`, `admin` | `GET /education-contents/:slug` |
| 13 | Ayarlar | `/settings` | `SettingsView.vue` | `user`, `admin` | `GET /users/me`, `PATCH /users/me`, `GET /users/me/devices`, `GET /users/me/notification-preferences`, `PUT /users/me/notification-preferences` |
| 14 | Admin İstatistik Panosu | `/admin/stats` | `AdminStatsView.vue` | `admin` | `GET /stats/summary`, `GET /stats/weekly-by-category`, `GET /stats/top-reported-numbers`, `GET /stats/malicious-domains` |
| 15 | Admin Geri Bildirim Onayı | `/admin/feedback` | `AdminFeedbackView.vue` | `admin` | `GET /admin/feedback`, `PATCH /admin/feedback/:id` |
| 16 | Admin Sistem Ayarları | `/admin/settings` | `AdminSettingsView.vue` | `admin` | `GET /admin/settings`, `PUT /admin/settings` |
| 17 | Yetkisiz Erişim (403) | `/403` | `ForbiddenView.vue` | `user`, `admin` | — |
| 18 | Sayfa Bulunamadı (404) | `/:pathMatch(.*)*` | `NotFoundView.vue` | Herkes | — |
| 19 | Tanıtım Sayfası (`[K3-13]`) | `/` | `LandingView.vue` | Anonim (giriş yapmışsa `/analyze`) | — (uç çağırmaz; "Deneyin" modülü `components/landing/landingSamples.js` içindeki örnek veriyi gösterir) |

### Kökteki / Altyapı Uçları (35 REST ucu dışında)

| Bileşen / Bağlam | Rota / Uç | Açıklama |
|---|---|---|
| `ModeIndicator` (üst çubuk) | `GET /health` *(kökte, `/api/v1` dışında)* | `modes.modelBackend`, `modes.safeBrowsingMode`, `modelVersion` ve `services{}` sağlık durumunu açılışta ve 60 sn'de bir okur. |
| `NotificationBell` (üst çubuk) | `GET /notifications` | Giriş yapmış kullanıcıda 30 sn'de bir yoklanır; `readAt` boş olanlardan okunmamış sayısı sayılır. |
| Oturum / Axios Interceptor | `POST /auth/refresh`, `POST /auth/logout`, `GET /users/me` | 401'de `{ refreshToken }` ile tek seferlik yenileme, çıkış ve sayfa yenilemede oturum doğrulama. |
| Geliştirici Belgeleri (Harici) | `GET /api/v1/docs` | Swagger UI (ön yüzde çağrılmaz, 35 uca dahil değildir). |

---

## 2. Ters Eşleme: `decisions.md` §3'teki 35 Uç

Tablodaki 35 ucun tamamının ön yüz karşılığı aşağıdadır; açıkta kalan uç yoktur ve §3 dışından hiçbir yol eklenmemiştir.

| # | Modül | Uç | Kullanan Ekran / Ön Yüz Katmanı |
|---|---|---|---|
| 1 | `auth` | `POST /auth/register` | `/register` |
| 2 | `auth` | `POST /auth/login` | `/login` |
| 3 | `auth` | `POST /auth/refresh` | Axios 401 yanıt interceptor'ı (`src/services/api.js`) |
| 4 | `auth` | `POST /auth/logout` | `AppLayout` Çıkış düğmesi (`src/stores/auth.js`) |
| 5 | `auth` | `GET /users/me` | `AppLayout` açılış doğrulaması, `/settings` |
| 6 | `auth` | `PATCH /users/me` | `/settings` (Profil bölümü) |
| 7 | `auth` | `GET /users/me/devices` | `/settings` (Cihazlarım bölümü) |
| 8 | `messages` | `POST /messages/analyze` | `/analyze` |
| 9 | `messages` | `GET /messages` | `/history` |
| 10 | `messages` | `GET /messages/:id` | `/history/:id` |
| 11 | `messages` | `POST /messages/:id/feedback` | `/analyze` (ResultCard), `/history/:id` (ResultCard) |
| 12 | `complaints` | `POST /complaints` | `/analyze` (ResultCard), `/history/:id` (ResultCard), `/complaints` & `/complaints/:id` (`failed` tekrar gönder) |
| 13 | `complaints` | `GET /complaints` | `/complaints` |
| 14 | `complaints` | `GET /complaints/:id` | `/complaints/:id` |
| 15 | `family` | `POST /family-groups` | `/family` |
| 16 | `family` | `GET /family-groups/mine` | `/family` |
| 17 | `family` | `POST /family-groups/:id/invites` | `/family` |
| 18 | `family` | `POST /family-invites/:token/accept` | `/family/invites/:token` |
| 19 | `family` | `DELETE /family-groups/:id/members/:userId` | `/family` |
| 20 | `family` | `GET /family-alerts` | `/family` ("Yakınlarımın Uyarıları" bölümü) |
| 21 | `notifications` | `GET /notifications` | `NotificationBell` (üst çubuk), `/notifications` |
| 22 | `notifications` | `PATCH /notifications/:id/read` | `/notifications` |
| 23 | `notifications` | `POST /notifications/read-all` | `/notifications` |
| 24 | `notifications` | `GET /users/me/notification-preferences` | `/settings` (Bildirim Tercihleri & Paylaşım) |
| 25 | `notifications` | `PUT /users/me/notification-preferences` | `/settings` (Bildirim Tercihleri & Paylaşım) |
| 26 | `stats` | `GET /stats/summary` | `/admin/stats` (`SummaryTiles`) |
| 27 | `stats` | `GET /stats/weekly-by-category` | `/admin/stats` (`WeeklyByCategoryChart`) |
| 28 | `stats` | `GET /stats/top-reported-numbers` | `/admin/stats` (`TopReportedNumbersChart`) |
| 29 | `stats` | `GET /stats/malicious-domains` | `/admin/stats` (`MaliciousDomainsChart`) |
| 30 | `education` | `GET /education-contents` | `/education`, `/analyze` & `/history/:id` ("Bu tür dolandırıcılığı öğren" bağlantısı) |
| 31 | `education` | `GET /education-contents/:slug` | `/education/:slug` |
| 32 | `admin` | `GET /admin/feedback` | `/admin/feedback` (`?status=pending`) |
| 33 | `admin` | `PATCH /admin/feedback/:id` | `/admin/feedback` (`approved` / `rejected`) |
| 34 | `admin` | `GET /admin/settings` | `/admin/settings` |
| 35 | `admin` | `PUT /admin/settings` | `/admin/settings` |

---

## 3. Rol × Ekran × Menü Matrisi

Uygulama rolleri yalnızca JWT `role` alanındaki **`user`** ve **`admin`** değerleridir. Menüde öğe gizlemek yalnızca arayüz kolaylığıdır; gerçek erişim denetimi gateway'dedir.

| Ekran / Rota | Anonim | `user` | `admin` | Menü Öğesi (`AppLayout`) |
|---|---|---|---|---|
| `/` (tanıtım) | Görür | `/analyze`'a yönlenir | `/analyze`'a yönlenir | — (uygulama kabuğu olmadan, tam genişlikte çizilir) |
| `/login`, `/register` | Görür | `/analyze`'a yönlenir | `/analyze`'a yönlenir | Giriş yokken üst çubuk |
| `/analyze` | `/login` | Görür | Görür | **Mesaj Kontrol** (ana menü + mobil alt gezinme) |
| `/history`, `/history/:id` | `/login` | Görür | Görür | **Geçmiş** (ana menü + mobil alt gezinme) |
| `/family`, `/family/invites/:token` | `/login?redirect=...` | Görür | Görür | **Ailem** (ana menü + mobil alt gezinme) |
| `/complaints`, `/complaints/:id` | `/login` | Görür | Görür | **İhbarlarım** (ana menü) |
| `/notifications` | `/login` | Görür | Görür | **Bildirimler** (üst çubuk `NotificationBell` + menü) |
| `/education`, `/education/:slug` | `/login` | Görür | Görür | **Öğren** (ana menü) |
| `/settings` | `/login` | Görür | Görür | **Ayarlar** (ana menü + kullanıcı menüsü) |
| `/admin/stats` | `/login` | `/403` | Görür | **Admin: İstatistikler** (yalnız `admin` menü grubu) |
| `/admin/feedback` | `/login` | `/403` | Görür | **Admin: Geri Bildirimler** (yalnız `admin` menü grubu) |
| `/admin/settings` | `/login` | `/403` | Görür | **Admin: Sistem Ayarları** (yalnız `admin` menü grubu) |
| `/403` | `/login?redirect=/403` | Görür | Görür | — |
| `404` (`/:pathMatch(.*)*`) | Görür | Görür | Görür | — |

### Aile Üyeliği Rolü (`protected` / `guardian` — JWT Rolü Değildir!)

| Üyelik Kaynağı | Üyelik Değeri | `/family` Ekranında Açılan Bölüm |
|---|---|---|
| `GET /family-groups/mine` → `members[].role` | `protected` (grubu kuran) | **Ailem** (üye listesi, e-posta ile `guardian` davet formu, bekleyen davet durumları, üye çıkarma) |
| `GET /family-groups/mine` → `members[].role` | `guardian` (daveti kabul eden) | **Yakınlarımın Uyarıları** (`GET /family-alerts`; `shareMessageText` kapalıysa metinsiz risk özeti, açıksa metin gösterilir) |
| İkisi birden | Hem `protected` hem `guardian` | Her iki bölüm de `/family` altında aynı anda görünür (bir kullanıcı kendi grubunu kurup başka birinin grubunda `guardian` olabilir). |

---

## 4. Tasarım Dili, Yaşlı Dostu Kurallar, Renk Paleti ve Tipografi

Tanıtım sayfası (`K3-13`) ve Vuetify uygulama paneli **tek bir ortak tasarım sistemini** paylaşır (`K5-13`, `K5-14`, `K5-15`). Ayrıntılı belirteç listesi ve WCAG AA kontrast tablosu [`design-language.md`](design-language.md) belgesindedir.

- **Tek kaynak belirteçler:** `frontend/src/assets/tokens/` (`tokens.css`, `theme-light.css`, `index.css`, `palette.js`).
- **Temalar ve kalıcılık:** Varsayılan **koyu tema** (`fraudshieldDark`), isteğe bağlı **açık tema** (`fraudshieldLight`). Seçim tek `localStorage` anahtarıyla (`fs_theme`) tanıtım sayfası ve panel arasında paylaşılır.
- **Taban punto:** Panelde `18 px` (`html { font-size: 18px; }`), **"Daha büyük yazı"** anahtarı açıldığında `21 px` (`html.large-text`); tanıtım sayfasında `16 px` (`html.fs-landing`).
- **Tipografi:** `Source Sans 3` ve `Lexend` kaldırılmıştır. Gövde ve başlıklar **`Geist`**, kod/SOAP zarfları/sayılar/etiketler **`Geist Mono`**.
- **Köşeler ve kenarlıklar:** Gölgeli kart (`elevation`) yerine keskin köşe yarıçapları (`2–10 px`, `--r-xs`–`--r-2xl`) ve `--ring` iç kenarlıkları (`elevation: 0`).
- **Dokunma hedefleri:** Düğmeler, seçiciler ve gezinme öğeleri **en az `48 × 48 px`** (üst çubuk ikonları `44–48 px` `.tap-target`); yan yana dokunma hedefleri arasında en az `8 px` boşluk.
- **Formlar:** Her girdi kutusunun üstünde kalıcı görünür `<label>` ve hata mesajı bulunur. Şifre alanlarında **"Şifreyi göster"** düğmesi vardır.
- **Risk gösterimi:** `riskLevel` (`low`, `medium`, `high`) **asla ön yüzde hesaplanmaz**; her zaman gateway yanıtından okunur. Her seviyede **renk + ikon + sade Türkçe cümle** birlikte yer alır (`fs-risk--low|medium|high`).
- **Güvenlik (XSS & Oltalama):** Yapıştırılan mesaj metni asla `v-html` ile basılmaz; tespit edilen şüpheli bağlantılar asla tıklanabilir `<a>` yapılmaz (`Geist Mono` düz metin).
- **Klavye & Hareket:** Tüm etkileşimli öğelerde nane vurgulu odak halkası (`3 px solid var(--navy)`, `outline-offset: 2 px`); `prefers-reduced-motion: reduce` desteklenir.

### Özet WCAG 2.1 Kontrast Tablosu (tümü ≥ 4,5:1)

| Kullanım | Koyu tema (`fraudshieldDark`) | Koyu oran | Açık tema (`fraudshieldLight`) | Açık oran |
|---|---|---|---|---|
| Ana Metin / Zemin & Yüzey | `#f5f5f5` / `#090802` · `#15140f` | **18,39 / 16,91 : 1** | `#12110c` / `#f8f7f1` · `#ffffff` | **17,61 / 18,90 : 1** |
| Nane Vurgu (`primary` / `--navy`) | `#c2eae0` (üstü `#090802`) | **14,17 – 15,41 : 1** | `#0e6b5a` (üstü `#ffffff`) | **5,98 – 6,42 : 1** |
| **Düşük Risk (`low`)** | `#2ce890` (üstü `#090802`) | **11,46 – 12,46 : 1** | `#0c7a4b` (üstü `#ffffff`) | **5,02 – 5,38 : 1** |
| **Orta Risk (`medium`)** | `#e8cb2c` (üstü `#090802`) | **11,42 – 12,42 : 1** | `#8a5a00` (üstü `#ffffff`) | **5,52 – 5,93 : 1** |
| **Yüksek Risk (`high`)** | `#ff6a52` (üstü `#090802`) | **6,53 – 7,10 : 1** | `#b42318` (üstü `#ffffff`) | **6,13 – 6,57 : 1** |

---

## 5. Ortak Bileşen Listesi (`frontend/src/components/`)

| # | Bileşen Adı (İngilizce) | Görev ve Erişilebilirlik Kuralları | Kullanıldığı Ekranlar |
|---|---|---|---|
| 1 | `BrandMark` | Tanıtım sayfasındaki kalkan logosu ve `"Dolandırıcılık Kalkanı"` kelime işareti (varsayılan `/analyze`). | `App.vue`, `AppLayout.vue` |
| 2 | `ThemeToggle` | Tanıtım sayfasıyla aynı güneş/ay ikonu ve `useAppTheme()` / `fs_theme` kalıcılığı. | `App.vue`, `AppLayout.vue` |
| 3 | `RiskIndicator` | `riskLevel` (`low`/`medium`/`high`) değerini gateway'den okuyup dairesel puan halkası, mono rozet, MDI ikonu, Türkçe cümle ve erişilebilir `VProgressLinear` çubuğu basar; token sınıfları (`fs-risk--*`) kullanır. | `/analyze`, `/history`, `/history/:id`, `/family` |
| 4 | `ResultCard` | `AnalysisResult` özetini gösterir: `#title` yuvası, `RiskIndicator`, `HighlightedText`, kategori etiketleri, `LinkResultList`, token tabanlı `NE YAPMALIYIM?` kutusu, `familyNotified` şeridi, tek özet `aria-live="polite"` bölgesi ve aksiyonlar. | `/analyze`, `/history/:id` |
| 5 | `HighlightedText` | `triggers[].term` ifadelerini metinde `toLocaleLowerCase('tr-TR')` ile bulur, `--mark` / `--mark-ink` (`fs-mark`) ile vurgular ve kategori adını gösterir. **`v-html` kullanmaz.** | `/analyze`, `/history/:id` |
| 6 | `LinkResultList` | `links[]` içindeki URL'leri **tıklanamaz `Geist Mono` düz metin** olarak basar; yanında `verdict` + `source` rozeti gösterir. | `/analyze`, `/history/:id` |
| 7 | `TechnicalDetailPanel` | Varsayılan kapalı `v-expansion-panel`: analizde `steps[]`, `modelVersion`, `links[].source`; ihbarda `complaintNo` ve `rawSoapEnvelope.{request, response}` `Geist Mono` `<pre>` + "Kopyala" düğmesi gösterir. | `/analyze`, `/history/:id`, `/complaints/:id` |
| 8 | `EmptyState` | Veri yokken `--surface`/`--ring` kart, ikon, başlık, kısa açıklama ve tek eylem düğmesi sunar. | `/history`, `/complaints`, `/family`, `/notifications`, `/settings`, `/admin/feedback` |
| 9 | `ErrorBox` | Token tabanlı (`--red-soft`/`--red-line`/`--red-700`) hata kutusu, `Geist Mono` `İstek Kimliği:` ve **"Tekrar dene"** düğmesi. | Tüm API çağıran görünümler |
| 10 | `ConfirmDialog` | İhbar onayı, üye çıkarma, geri bildirim kararı ve `shareMessageText` açılışı için `--r-2xl` onay penceresi (`Esc` ile kapanır). | `/analyze`, `/history/:id`, `/family`, `/settings`, `/admin/feedback` |
| 11 | `NotificationBell` | Üst çubukta `readAt === null` kayıtlarından sayılan okunmamış rozeti gösterir (`aria-label` ile sayıyı okur); 30 sn polling. | `AppLayout` (tüm girişli ekranlar) |
| 12 | `ModeIndicator` | Üst çubukta kökteki `GET /health` yanıtından kip ve servis sağlığını gösterir; sahte kipte iki temada da okunur sarı uyarı verir. | `AppLayout` (tüm ekranlar) |
| 13 | `PageHeader` | İnce alt çizgili `Geist` sayfa başlığı, alt açıklama, isteğe bağlı geri dönüş düğmesi ve sağ eylem yuvası. | Tüm sayfalar |

---

## 6. Tel Kafesler (`docs/frontend/wireframes/`)

Her ekran için **Masaüstü (`1280 px`)** ve **Mobil (`360 px`)** düşük sadakatli tel kafesler hazırlanmıştır:

1. [01-auth-and-shell.svg](wireframes/01-auth-and-shell.svg) — `AppLayout` (üst çubukta `ModeIndicator` ve `NotificationBell`, masaüstü yan menü, mobil alt gezinme), `/login`, `/register`, `/403`, `404`
2. [02-analyze-states.svg](wireframes/02-analyze-states.svg) — `/analyze` dört ayrı durum: **(a)** Boş form, **(b)** Yükleniyor (`Mesajınız inceleniyor…`), **(c)** Sonuç (`RiskIndicator`, `HighlightedText`, `LinkResultList`, `ResultCard`, açılır `TechnicalDetailPanel`), **(d)** Hata (`503 ML_UNAVAILABLE`)
3. [03-history-and-complaints.svg](wireframes/03-history-and-complaints.svg) — `/history` (filtreler + sayfalama + mobilde kart listesi), `/history/:id`, `/complaints` (simülasyon notu + `failed` satırında "Tekrar gönder"), `/complaints/:id` (`statusHistory[]` zaman çizelgesi + `TechnicalDetailPanel` içinde `complaintNo` ve `rawSoapEnvelope`)
4. [04-family-notifications-settings.svg](wireframes/04-family-notifications-settings.svg) — `/family` (`protected` üye/davet yönetimi + `guardian` "Yakınlarımın Uyarıları"), `/family/invites/:token`, `/notifications`, `/settings` (5 bölüm + büyük yazı anahtarı)
5. [05-education-and-admin.svg](wireframes/05-education-and-admin.svg) — `/education`, `/education/:slug`, `/admin/stats` (4 kutucuk/grafik + "Tablo olarak göster"), `/admin/feedback`, `/admin/settings` (`risk.mediumThreshold` / `risk.highThreshold` + renk bandı önizlemesi)

---

## 7. 6 Katman Tablosu Girdisi (Kişi 2 için) ve `ORT-02` Sunum Planı

### 6 Katmanlı SOA Mimarisinde `1. İşletme alanı` Satırı

| Katman (Kesin Ad — `decisions.md` §13.1) | Bizdeki Karşılığı | Teknoloji | Protokol | Depo Klasörü | Sahibi |
|---|---|---|---|---|---|
| **1. İşletme alanı** | Aktörler ve ihtiyaç: kullanıcı (mesaj kontrolü, ihbar, bildirim tercihi), aile üyesi (`guardian` uyarı takibi), admin (istatistik, geri bildirim onayı, risk eşikleri), kurum (ihbar alıcısı); bu aktörlerin kullandığı **Vue panelleri**. Ön yüz yalnızca gateway REST API'sine bağlanır, arka uç servisleriyle (`ml-service`, `link-check`, `notification`, `complaint-soap`, MongoDB) doğrudan konuşmaz. | Vue 3, Vite, Vuetify 4, Pinia, Vue Router 5, Chart.js | HTTPS / REST JSON (`http://localhost:8080/api/v1` + kökte `GET /health`) | `frontend/` | Kişi 5 |

### `ORT-02` Sözleşme Toplantısı — 15 Dakikalık K5 Sunum Akışı

1. **0–3 dk:** 18 rota ve `AppLayout` yapısı (masaüstü yan menü + mobil alt gezinme + `ModeIndicator` + `NotificationBell`).
2. **3–7 dk:** 35 ucun ekranlara ters eşlemesi ve eksik/fazla uç olmadığının teyidi (`gateway.yaml` ile satır satır kontrol).
3. **7–11 dk:** `/analyze` 4 durum + `ResultCard` / `HighlightedText` / `LinkResultList` / `TechnicalDetailPanel` (analiz + SOAP zarfı) + `/family` üyelik rolü (`protected` vs `guardian`) ayrımı.
4. **11–15 dk:** Yaşlı dostu tema (18 px, 48 px dokunma hedefi, ≥ 4,5:1 kontrast), `src/locales/tr.js` Türkçe enum karşılıkları ve `1. İşletme alanı` katman satırının onayı.
