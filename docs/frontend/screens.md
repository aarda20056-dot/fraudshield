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

Tasarım sistemi **Trust & Authority / Minimalism & Swiss Style** yaklaşımıyla yaşlı kullanıcıların rahat okuması ve hatasız işlem yapması için kurulmuştur:

- **Taban punto:** `18 px` (`html { font-size: 18px; }`). Ayarlardaki **"Daha büyük yazı"** anahtarı açıldığında `21 px` (`html.large-text`) olur.
- **En küçük metin:** `16 px` (`0.89rem` — yalnızca `TechnicalDetailPanel` içindeki `requestId` ve meta etiketleri gibi yardımcı satırlar; gövde metni daima ≥ `18 px`).
- **Satır yüksekliği:** `1.55`–`1.6`.
- **Dokunma hedefleri:** Düğmeler, seçiciler ve gezinme öğeleri **en az `48 × 48 px`** yüksekliğinde/genişliğinde; yan yana dokunma hedefleri arasında en az **`8 px`** boşluk.
- **Her ekranda tek ana eylem:** Örneğin `/analyze` ekranında yalnızca bir dolu birincil düğme (**"Kontrol Et"**) bulunur; ikincil işlemler (`Panodan yapıştır`, `Yeni mesaj kontrol et`) çerçeveli (`outlined`) veya metin düğmesidir.
- **Formlar:** Her girdi kutusunun üstünde kalıcı görünür `<label>` ve hata mesajı bulunur (yalnız placeholder ile etiket yapılmaz). Şifre alanlarında **"Şifreyi göster"** düğmesi vardır.
- **Risk gösterimi:** `riskLevel` (`low`, `medium`, `high`) **asla ön yüzde hesaplanmaz**; her zaman gateway yanıtından okunur. Renk tek başına bilgi taşımaz; her seviyede **renk + ikon + sade Türkçe cümle** birlikte yer alır.
- **Güvenlik (XSS & Oltalama):** Yapıştırılan mesaj metni asla `v-html` ile basılmaz; tespit edilen şüpheli bağlantılar asla tıklanabilir `<a>` yapılmaz (düz metin gösterilir).
- **Klavye & Hareket:** Tüm etkileşimli öğelerde net odak halkası (`3 px solid #1E3A5F`, `outline-offset: 2 px`); `prefers-reduced-motion: reduce` desteklenir.

> **Tanıtım sayfası istisnası (`[K3-13]`):** `/` rotasındaki tanıtım sayfası panelin tasarım dilini kullanmaz; kendi görsel dili vardır (koyu zemin, isteğe bağlı açık tema, `Geist` + `Geist Mono`, `16 px` taban, kaydırmaya bağlı hareketler). Bütün stilleri `.lp` köküne kapsamlıdır (`frontend/src/assets/landing/`) ve sayfadan çıkınca kök sınıflar (`html.fs-landing`) kaldırılır; panel ekranlarının puntosu, renkleri ve bu bölümdeki kurallar değişmez. Sayfa `prefers-reduced-motion: reduce` tercihine uyar ve Vuetify bileşeni kullanmaz.

### Tipografi Ölçeği (`Lexend` + `Source Sans 3`)

| Rol | Yazı Tipi | Boyut (`18 px` taban) | Ağırlık | Satır Yüksekliği |
|---|---|---|---|---|
| Sayfa Başlığı (`h1`) | `Lexend` | `28 px` (`1.56rem`) | `700` | `1.25` |
| Bölüm Başlığı (`h2`) | `Lexend` | `22 px` (`1.22rem`) | `600` | `1.35` |
| Kart Başlığı (`h3`) | `Lexend` | `20 px` (`1.11rem`) | `600` | `1.4` |
| Gövde Metni (`body`) | `Source Sans 3` | `18 px` (`1rem`) | `400` | `1.6` |
| Düğme Metni | `Source Sans 3` | `18 px` (`1rem`) | `600` | `1.2` |
| Yardımcı / Meta (`min`) | `Source Sans 3` | `16 px` (`0.89rem`) | `400` | `1.45` |

### Renk Paleti, Vuetify Teması ve WCAG 2.1 Kontrast Tablosu

Aşağıdaki tüm ön plan / arka plan çiftleri WCAG 2.1 formülüyle doğrulanmıştır (**hedef ≥ 4,5:1**):

| Kullanım | Ön Plan (Metin) | Arka Plan | Kontrast Oranı | Durum |
|---|---|---|---|---|
| Ana Gövde Metni / Sayfa Zemini | `#0F172A` | `#F8FAFC` | **17,06 : 1** | Geçti (AAA) |
| Ana Gövde Metni / Kart Zemini | `#0F172A` | `#FFFFFF` | **17,85 : 1** | Geçti (AAA) |
| İkincil Metin / Kart Zemini | `#334155` | `#FFFFFF` | **10,35 : 1** | Geçti (AAA) |
| İkincil Metin / Sayfa Zemini | `#334155` | `#F8FAFC` | **9,90 : 1** | Geçti (AAA) |
| Birincil Düğme (`primary`) | `#FFFFFF` | `#1E3A5F` | **11,50 : 1** | Geçti (AAA) |
| Birincil Düğme Hover | `#FFFFFF` | `#152943` | **14,68 : 1** | Geçti (AAA) |
| İkincil Düğme (`secondary`) | `#FFFFFF` | `#334155` | **10,35 : 1** | Geçti (AAA) |
| **Düşük Risk (`low`)** — Rozet / İkon | `#FFFFFF` | `#15803D` | **5,02 : 1** | Geçti (AA) |
| **Düşük Risk (`low`)** — Yumuşak Kutu | `#14532D` | `#DCFCE7` | **8,30 : 1** | Geçti (AAA) |
| **Orta Risk (`medium`)** — Rozet (koyu yazı) | `#1E293B` | `#FACC15` | **9,55 : 1** | Geçti (AAA) |
| **Orta Risk (`medium`)** — Yumuşak Kutu | `#713F12` | `#FEF9C3` | **8,07 : 1** | Geçti (AAA) |
| **Yüksek Risk (`high`)** — Rozet / İkon | `#FFFFFF` | `#B91C1C` | **6,47 : 1** | Geçti (AA+) |
| **Yüksek Risk (`high`)** — Yumuşak Kutu | `#7F1D1D` | `#FEE2E2` | **8,20 : 1** | Geçti (AAA) |
| Bilgi / Bağlantı Vurgusu | `#FFFFFF` | `#1D4ED8` | **6,70 : 1** | Geçti (AA+) |
| Bilgi Yumuşak Kutu | `#1E3A8A` | `#DBEAFE` | **8,49 : 1** | Geçti (AAA) |

---

## 5. Ortak Bileşen Listesi (`frontend/src/components/`)

| # | Bileşen Adı (İngilizce) | Görev ve Erişilebilirlik Kuralları | Kullanıldığı Ekranlar |
|---|---|---|---|
| 1 | `RiskIndicator` | `riskLevel` (`low`/`medium`/`high`) değerini gateway'den okuyup renk + MDI ikonu + düz Türkçe cümle + `riskScore` çubuğu basar; eşik hesaplamaz; `role="status"` ile duyurur. | `/analyze`, `/history`, `/history/:id`, `/family` |
| 2 | `ResultCard` | `AnalysisResult` özetini gösterir: Türkçe `label`, `RiskIndicator`, `HighlightedText`, `LinkResultList`, `recommendations[]` ("Ne yapmalıyım?"), `familyNotified` bandı, "Bu tür dolandırıcılığı öğren" bağlantısı, geri bildirim ve "İhbar et" düğmeleri. | `/analyze`, `/history/:id` |
| 3 | `HighlightedText` | `triggers[].term` ifadelerini metinde `toLocaleLowerCase('tr-TR')` ile bulur, çakışmaları birleştirir, `<mark>` ile vurgular ve yanında `category` Türkçe adını gösterir. **`v-html` kullanmaz.** | `/analyze`, `/history/:id` |
| 4 | `LinkResultList` | `links[]` içindeki URL'leri **tıklanamaz düz metin** olarak basar; yanında `verdict` (`clean`/`malicious`/`unknown`) rozeti gösterir. Link yoksa gizlenir. | `/analyze`, `/history/:id` |
| 5 | `TechnicalDetailPanel` | Varsayılan kapalı `v-expansion-panel`: analizde `steps[]` (`classify`, `link_check`, `reported_number`, `persist`, `notify`), `modelVersion`, `links[].source`; ihbarda `complaintNo` ve `rawSoapEnvelope.{request, response}` düz `<pre>` + "Kopyala" düğmesi gösterir. | `/analyze`, `/history/:id`, `/complaints/:id` |
| 6 | `EmptyState` | Veri yokken ikon, sade başlık, kısa açıklama ve tek eylem düğmesi sunar. | `/history`, `/complaints`, `/family`, `/notifications`, `/settings`, `/admin/feedback` |
| 7 | `ErrorBox` | `errorMessages.js` eşlemesinden gelen Türkçe kullanıcı hatasını, küçük puntoyla `requestId` bilgisini ve **"Tekrar dene"** düğmesini gösterir. | Tüm API çağıran görünümler |
| 8 | `ConfirmDialog` | İhbar onayı, üye çıkarma, geri bildirim kararı ve `shareMessageText` açılışı için erişilebilir onay penceresi (`Esc` ile kapanır, odak içeride kalır). | `/analyze`, `/history/:id`, `/family`, `/settings`, `/admin/feedback` |
| 9 | `NotificationBell` | Üst çubukta `readAt === null` kayıtlarından sayılan okunmamış rozeti gösterir (`aria-label` ile sayıyı okur); 30 sn polling `notifications` store'undan beslenir. | `AppLayout` (tüm girişli ekranlar) |
| 10 | `ModeIndicator` | Üst çubukta kökteki `GET /health` yanıtından `modes.modelBackend`, `modes.safeBrowsingMode` ve `import.meta.env.VITE_USE_MOCKS` bilgisini gösterir; sahte kipte sarı uyarı bandı verir. | `AppLayout` (tüm ekranlar) |
| 11 | `PageHeader` | Büyük `Lexend` sayfa başlığı, tek satırlık sade açıklama, isteğe bağlı geri dönüş düğmesi (≥ `48 px`) ve sağ eylem yuvası sunar. | Tüm sayfalar |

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
