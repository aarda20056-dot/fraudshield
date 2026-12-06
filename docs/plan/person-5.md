# Kişi 5 — Vue ön yüz

## [K5-01] Vue 3 + Vite projesini frontend/ altında kur (Pinia, Router, Vuetify)

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 5
- **İster:** Node.js/Vue.js ile yazılmış API; NoSQL 10: Ön yüz
- **Bağımlılık:** ORT-01 (depo iskeleti, dal kuralı, kök .env.example)

Depodaki frontend/ klasöründe Vite + Vue 3 projesini kur; Pinia, Vue Router 4, axios ve arayüz kütüphanesi olarak Vuetify 3 eklenir (hazır bileşenleri klavye ve ekran okuyucu desteğiyle gelir, büyük punto ve kontrast tek temadan yönetilir). Geliştirme sunucusu DECISIONS.md §1'deki 5173 portunda çalışır; gateway adresi koda gömülmez, VITE_API_BASE_URL=http://localhost:8080/api/v1 ve VITE_USE_MOCKS (true | false) ortam değişkenleri kullanılır. Klasör, dosya, rota ve bileşen adları İngilizce, ekrandaki metinler Türkçe olur; klasör yapısı şimdi sabitlenir ki sonraki kartlarda dosya taşınmasın. VITE_ ile başlayan değişkenler tarayıcıya açık gittiği için içlerine gizli anahtar (ör. Safe Browsing anahtarı) konmaz.

**Yapılacaklar**

- [ ] frontend/ altında Vite + Vue 3 projesini oluştur; vite.config.js içinde server.port=5173 ve strictPort=true ver; .nvmrc ve package.json 'engines' alanıyla Node LTS sürümünü sabitle (güncel LTS numarası doğrulanacak; ORT-01'deki kök README'de aynı sürüm yazsın)
- [ ] pinia, vue-router, axios, vuetify, vite-plugin-vuetify ve @mdi/font paketlerini kur; src/plugins/vuetify.js içinde boş bir tema tanımla ve main.js'e bağla (paket sürüm uyumu doğrulanacak)
- [ ] Klasör yapısını aç: src/views, src/components, src/stores, src/services, src/router, src/mocks, src/composables, src/locales, src/assets
- [ ] src/router/index.js içinde K5-02'deki rota listesini boş görünümlerle ve lazy-load (() => import(...)) olarak tanımla; 404 için '/:pathMatch(.*)*' ekle
- [ ] ESLint (eslint-plugin-vue) + Prettier kur; package.json'a `npm run lint` ve `npm run format` komutlarını ekle
- [ ] frontend/.env.example yaz: VITE_API_BASE_URL=http://localhost:8080/api/v1 ve VITE_USE_MOCKS=true (değerler true | false); aynı iki değişkeni ORT-01'deki kök .env.example'a PR ile ekle; .env dosyasının .gitignore'da olduğunu kontrol et
- [ ] frontend/Dockerfile yaz (çok aşamalı: node ile `npm run build`, nginx ile sunum; SPA için `try_files $uri /index.html`; kapsayıcı 5173 portunu dinler; VITE_API_BASE_URL ve VITE_USE_MOCKS derleme argümanı olarak alınır; nginx'te /api ters vekili yok, tarayıcı gateway'e doğrudan http://localhost:8080 üzerinden gider) ve compose'daki frontend servis tanımı için bilgiyi Kişi 2'ye ilet
- [ ] frontend/README.md yaz: kurulum, komutlar, klasörlerin görevi, VITE_USE_MOCKS ile sahte/gerçek gateway arasında geçiş; ilk PR'ı dal kuralına uygun `k5/K5-01-frontend-setup` dalından aç

**Teslim ölçütü:** Temiz bir klonda `npm ci && npm run dev` ile uygulama http://localhost:5173 adresinde açılıyor; Vuetify temalı boş ana sayfa ve en az 3 boş rota arasında gezilebiliyor; `npm run lint` ve `npm run build` hatasız bitiyor; frontend/.env.example içinde VITE_API_BASE_URL (8080/api/v1) ve VITE_USE_MOCKS satırları, depoda Dockerfile ve README var.

## [K5-02] Ekran envanteri, uç eşlemesi, tel kafes ve tasarım dilini çıkar

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; 6 katmanlı SOA tasarımı
- **Bağımlılık:** K5-01; Kişi 2 (contracts/openapi/gateway.yaml taslağı, 6 katman tablosu taslağı)

Kod yazmadan önce tüm ekranları, rotaları, hangi rolün (JWT role: user | admin) göreceğini ve DECISIONS.md §3'teki hangi ucu çağıracağını docs/frontend/screens.md içinde tek tabloda topla; ardından her ekranın düşük sadakatli tel kafesini çiz. Tasarım dili yaşlı kullanıcıya göre kurulur: taban punto 18 px, kontrast en az 4,5:1, dokunma hedefi en az 48 px, her ekranda tek ana eylem. Risk üç bantla gösterilir (riskLevel low/medium/high → yeşil/sarı/kırmızı) ve renk tek başına bilgi taşımaz; yanında ikon ve düz cümle bulunur. Eşikleri ön yüz hesaplamaz, riskLevel her zaman gateway yanıtından okunur. Ekranda görünen her metin src/locales/tr.js sözlüğünden Türkçe gelir; enum değerleri (label, riskLevel, verdict, status, channel, steps[].name) kodda İngilizce kalır. 6 katmanda Vue panelleri '1. İşletme alanı' katmanının kullanıcıya dönük yüzüdür; ekran envanteri bu satırın girdisidir.

**Yapılacaklar**

- [ ] docs/frontend/screens.md tablosunu yaz (ekran, rota, rol, çağrılan uçlar): /login, /register, /analyze, /history, /history/:id, /family, /family/invites/:token, /complaints, /complaints/:id, /notifications, /education, /education/:slug, /settings, /admin/stats, /admin/feedback, /admin/settings, /403 ve 404; uç adlarını §3'ten harfi harfine kopyala; üst çubuktaki ModeIndicator'ın okuduğu, kökteki (taban /api/v1 dışında) GET /health'i ayrı satırda göster
- [ ] Ters eşleme yap: §3'teki 35 ucun her biri için onu kullanan ekranı işaretle (kökteki /health ve Swagger UI /api/v1/docs bu 35'e dahil değildir); ekranın ihtiyaç duyup §3'te olmayan bir uç çıkarsa uydurma, Kişi 2'ye yaz; tabloya §3'te geçmeyen hiçbir yol girmez
- [ ] Rol-ekran matrisini çıkar: user ve admin hangi ekranı ve menü öğesini görür; aile grubundaki üyeliğin (rol değil, üyelik: grubu kuran protected, davetli guardian) /family ekranında hangi bölümü açtığını ayrı satırda yaz
- [ ] Her ekran için mobil (360 px) ve masaüstü (1280 px) tel kafes çiz; analiz ekranının boş, yükleniyor, sonuç ve hata hallerini ayrı göster; sonuç ve ihbar ekranlarında 'Teknik ayrıntı' panelinin, üst çubukta kip göstergesinin yerini belirle
- [ ] Renk paletini, Vuetify temasını ve tipografi ölçeğini tanımla: riskLevel low → yeşil, medium → sarı (üstünde koyu yazı), high → kırmızı; birincil renk, zemin, metin; en küçük metin 16 px; her metin/zemin çiftinin kontrast oranını ölçüp tabloya yaz
- [ ] Ortak bileşen listesini İngilizce adlarla çıkar: RiskIndicator, ResultCard, HighlightedText, LinkResultList, TechnicalDetailPanel, EmptyState, ErrorBox, ConfirmDialog, NotificationBell, ModeIndicator, PageHeader
- [ ] src/locales/tr.js sözlüğünü aç: label normal/advertisement/fraud → Normal/Reklam/Dolandırıcılık; üç riskLevel cümlesi; verdict clean/malicious/unknown → Güvenli/Tehlikeli/Bilinmiyor; channel sms/whatsapp/email → SMS/WhatsApp/E-posta; steps[].name classify/link_check/reported_number/persist/notify → Sınıflandırma/Link kontrolü/İhbarlı numara sorgusu/Kayıt/Bildirim; complaints.status pending/received/in_review/resolved/rejected/failed karşılıkları; eventType HIGH_RISK_DETECTED, FAMILY_INVITE, COMPLAINT_STATUS_CHANGED başlıkları; düğme ve hata metinleri
- [ ] Ekran tablosunu, rol × ekran × uç matrisini ve tel kafesleri ORT-02 sözleşme toplantısına getir ve 15 dakikada sun; 6 katman tablosu taslağında '1. İşletme alanı' satırının girdisini yazıp Kişi 2'ye ilet: aktörler (kullanıcı, guardian, admin, kurum) ve her birinin kullandığı Vue panelleri; paneller bu katmanın kullanıcıya dönük yüzüdür, yalnızca gateway REST'ini çağırır, servislerle doğrudan konuşmaz

**Teslim ölçütü:** docs/frontend/screens.md içinde en az 17 satırlık ekran tablosu ve rol matrisi var; tablodaki her uç DECISIONS.md §3'te harfi harfine bulunuyor ve §3'teki 35 uçtan ekransız kalan yok; tüm ekranların tel kafesleri (PNG ya da bağlantı) depoda; kontrast tablosundaki tüm çiftler 4,5:1 ve üzeri; src/locales/tr.js içinde 3 label, 3 riskLevel, 3 verdict, 3 channel, 5 steps adı ve 6 ihbar durumu karşılığı tanımlı; '1. İşletme alanı' satırının girdisi Kişi 2'ye iletildi.

## [K5-03] MSW sahte API'sini gateway.yaml örneklerinden kur; servis modülü yaz

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 5
- **İster:** Node.js/Vue.js ile yazılmış API; Mimariye uygun API
- **Bağımlılık:** K5-01, K5-02; ORT-02 (dondurulmuş gateway.yaml ve enum tablosu); Kişi 2 (gateway.yaml içindeki örnek yanıtlar)

Gateway hazır olmadan geliştirebilmek için Mock Service Worker (msw v2) kur: istekleri ağ düzeyinde yakaladığı için bileşen ve servis kodu gerçek gateway'e geçerken değişmez. Sahte yanıtlar elle uydurulmaz; ORT-02'de dondurulan contracts/openapi/gateway.yaml içindeki örneklerden (examples) kopyalanır, örneği olmayan uç için Kişi 2'ye issue açılır. Handler dosyaları gateway modülleriyle aynı adları taşır ve DECISIONS.md §3'teki 35 ucun tamamını karşılar; bir betik bu kapsamı gateway.yaml'a karşı denetler. Aynı kartta axios örneği ve kaynak başına servis modülleri (src/services) yazılır; bileşenler axios'u doğrudan çağırmaz. Sahte kip VITE_USE_MOCKS=true | false ile açılıp kapanır; bu, ön yüzün kendi göstergesidir ve gateway /health çıktısında yer almaz.

**Yapılacaklar**

- [ ] `npm i -D msw` ve `npx msw init public/ --save` çalıştır (mockServiceWorker.js commit edilir); src/mocks/browser.js ve src/mocks/handlers/ altında auth.js, messages.js, complaints.js, family.js, notifications.js, stats.js, education.js, admin.js dosyalarını aç
- [ ] main.js içinde VITE_USE_MOCKS === 'true' ise src/mocks/browser.js'i dinamik import et, önce `await worker.start({ onUnhandledRequest: 'bypass' })`, sonra `app.mount('#app')` çalıştır; değer 'false' iken sahte kodun hiç yüklenmediğini doğrula
- [ ] src/mocks/fixtures/ altına gateway.yaml örneklerinden kopyalanan veriyi koy: user ve admin rollerinde hesaplar, bir grupta guardian üyeliği olan ikinci user, üç label'dan toplam 30+ mesaj, 1 aile grubu (members[] ve invites[] {email, token, role, expiresAt, acceptedAt}), 5 bildirim, 4 ihbar (biri failed; her birinde rawSoapEnvelope {request, response}), dört stats yanıtı, eğitim içerikleri, bekleyen geri bildirimler, notification-preferences {email, inApp, shareMessageText} ve settings (risk.mediumThreshold 40, risk.highThreshold 70)
- [ ] POST /messages/analyze {text, sender, channel: sms | whatsapp | email} için sahte mantık yaz: metindeki anahtar kelimelere göre AnalysisResult döner (id, label, riskScore, riskLevel, modelVersion, triggers[{term, category, weight}], links[{url, verdict, source}], recommendations[], familyNotified, steps[{name, durationMs}], createdAt); steps adları classify, link_check, reported_number, persist, notify; verdict malicious ise riskScore en az risk.highThreshold (fixture'da 70); 800 ms gecikme ekle
- [ ] Kalan uçların handler'larını yaz: /auth/register, /auth/login, /auth/refresh ve /auth/logout (yenileme belirteci istek gövdesinde: {refreshToken}), /users/me (GET, PATCH), /users/me/devices, /messages, /messages/:id, /messages/:id/feedback, /complaints (aynı messageId ikinci kez gelirse 409; kayıt failed ise yeniden denemeye izin ver), /complaints/:id (rawSoapEnvelope {request, response} ile), altı family ucu, beş notifications ucu (PUT /users/me/notification-preferences gövdesi {email, inApp, shareMessageText}), dört /stats ucu (weeks, limit), iki /education-contents ucu, dört /admin ucu
- [ ] GET /messages handler'ında page, limit, label, riskLevel, from, to, q parametrelerini gerçekten süz; tüm liste uçlarında sayfalama zarfını {items, page, limit, total} biçiminde döndür
- [ ] src/services/api.js yaz (baseURL=VITE_API_BASE_URL, 15 sn zaman aşımı, istek interceptor'ında 'Authorization: Bearer <token>') ve servis modüllerini aç: authService, messageService, complaintService, familyService, notificationService, statsService, educationService, adminService (her fonksiyon tek ucu çağırır)
- [ ] Hata senaryoları ekle: x-mock-scenario başlığıyla 429, 502 (code: COMPLAINT_SERVICE_UNAVAILABLE; ihbar kaydı failed olarak listeye düşer), 503 (code: ML_UNAVAILABLE), 504, boş liste ve 5 sn gecikme üretilebilsin; hata gövdesi her zaman {code, message, details, requestId} biçiminde olsun
- [ ] frontend/scripts/check-mocks.mjs yaz: gateway.yaml'daki yol + metot listesini handler'larla karşılaştırır, eksik ya da fazla uç varsa hata kodu ile çıkar; ModeIndicator için kökteki GET /health'e {status, modes{modelBackend, safeBrowsingMode}, modelVersion, services{mongo, mlService, linkCheck, notification, complaintSoap}} dönen ayrı health.js handler'ı yaz (35 uca dahil değil, /api/v1/docs ile birlikte karşılaştırma dışı); `npm run check:mocks` komutunu ve README'ye sahte kip bölümünü ekle; lint, build ve check:mocks komutlarını Kişi 2'nin CI'da açtığı ön yüz işine PR ile ekle

**Teslim ölçütü:** Gateway kapalıyken VITE_USE_MOCKS=true ile §3'teki 35 ucun tamamına tarayıcı Ağ sekmesinde sahte yanıt dönüyor; liste yanıtları {items, page, limit, total} zarfında; `npm run check:mocks` gateway.yaml ile handler'lar arasında eksik/fazla uç olmadığını raporluyor; VITE_USE_MOCKS=false yapınca istekler http://localhost:8080/api/v1 adresine gidiyor; 503 ML_UNAVAILABLE, 502 COMPLAINT_SERVICE_UNAVAILABLE, boş liste ve yavaş yanıt senaryoları başlıkla tetiklenebiliyor.

## [K5-04] Giriş/kayıt, 401'de oturum yenileme, rota koruması ve rol menüsü

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 5
- **İster:** Node.js/Vue.js ile yazılmış API; NoSQL 10: Ön yüz
- **Bağımlılık:** K5-03; Kişi 2 (gateway.yaml auth şemaları, JWT role alanı, yenileme belirtecinin gövde alanı refreshToken)

/login ve /register ekranlarını, src/stores/auth.js Pinia deposunu ve uygulama kabuğunu (AppLayout: üst çubuk, masaüstünde yan menü, mobilde alt gezinme) yaz. Uygulama rolleri yalnızca user ve admin'dir (JWT role); 'aile üyesi' ayrı bir rol ya da kayıt seçeneği değildir. Erişim belirteci 15 dakikalık, yenileme belirteci 7 günlüktür ve çerezle değil istek gövdesinde taşınır; axios yanıt interceptor'ı 401 aldığında bir kez POST /auth/refresh dener, başarılıysa özgün isteği yineler, başarısızsa oturumu kapatır. Rotalar meta.requiresAuth ve meta.roles ile korunur; menüde öğe gizlemek güvenlik değildir, asıl yetki denetimi gateway'dedir. Formlar yaşlı kullanıcıya göre tasarlanır: görünür etiketler, 'Şifreyi göster' düğmesi, sade hata cümleleri.

**Yapılacaklar**

- [ ] src/stores/auth.js yaz: login → POST /auth/login, register → POST /auth/register, fetchMe → GET /users/me, logout → POST /auth/logout (ardından iki belirteci de sil); isAuthenticated ve isAdmin getter'ları (JWT role: user | admin)
- [ ] Belirteç saklamayı kur: giriş yanıtındaki erişim ve yenileme belirtecini Pinia'da ve sayfa yenilemesine dayanması için localStorage'da tut; yenileme belirteci (ömrü 7 gün) çerezle değil istek gövdesinde gönderildiği için axios'ta withCredentials kullanma; alan adlarını gateway.yaml'daki auth şemasından al; açılışta fetchMe ile oturumu doğrula
- [ ] axios yanıt interceptor'ını yaz: 401'de bir kez POST /auth/refresh (gövde {refreshToken}: saklanan yenileme belirteci), başarılıysa dönen yeni belirteç çiftini sakla ve özgün isteği yinele; eşzamanlı 401'ler tek bir yenileme sözünü (promise) paylaşsın; /auth/login ve /auth/refresh isteklerinde yeniden deneme yapma; yenileme başarısızsa çıkış yapıp /login?redirect=... adresine yönlendir
- [ ] /login ekranı: e-posta + şifre, 'Şifreyi göster', yanlış bilgi için 'E-posta ya da şifre hatalı' mesajı, gönderim sırasında kilitlenen düğme
- [ ] /register ekranı: gateway.yaml'daki kayıt şemasının alanları, şifre tekrarı ve alan doğrulamaları; hesap türü seçimi yok; 409 yanıtında 'Bu e-posta zaten kayıtlı' mesajı
- [ ] router.beforeEach korumasını yaz: requiresAuth ve roles denetimi, giriş sonrası redirect parametresine dönüş, /403 ve 404 görünümleri; koruma, depo localStorage'dan dolmadan çalışmasın
- [ ] AppLayout bileşeni: role göre menü (user: Mesaj Kontrol, Geçmiş, Ailem, İhbarlarım, Bildirimler, Öğren, Ayarlar; admin: + İstatistik, Geri Bildirimler, Sistem Ayarları), kullanıcı adı ve 'Çıkış' düğmesi
- [ ] MSW ile user ve admin hesaplarında elle test et: her rol yalnız kendi ekranlarını görüyor; süresi dolmuş belirteç senaryosunda (ilk istek 401, yenileme sonrası 200) Ağ sekmesinde tek /auth/refresh çağrısı var; sonucu docs/frontend/auth-checklist.md'ye yaz

**Teslim ölçütü:** MSW üzerinde user ve admin demo hesaplarıyla giriş ve çıkış çalışıyor; sayfa yenilenince oturum korunuyor; giriş yapmadan /analyze açılınca /login'e, user hesabıyla /admin/stats açılınca /403'e yönleniyor; 401 senaryosunda Ağ sekmesinde tam bir /auth/refresh çağrısı (yenileme belirteci istek gövdesinde, çerez yok) ve ardından yinelenen özgün istek görülüyor, yenileme de 401 dönerse kullanıcı /login'e düşüyor.

## [K5-05] Analiz ekranı, sonuç kartı, geri bildirim ve Teknik ayrıntı paneli

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; Node.js/Vue.js ile yazılmış API
- **Bağımlılık:** K5-03, K5-04; Kişi 2 (gateway.yaml'daki AnalysisResult ve feedback şemaları)

Uygulamanın ana ekranı /analyze: büyük bir metin kutusu, gönderen alanı, kanal seçimi (channel: sms | whatsapp | email) ve tek ana eylem olarak 'Kontrol Et' düğmesi; gönderim POST /messages/analyze {text, sender, channel} ile yapılır. Yanıt (AnalysisResult) ResultCard içinde gösterilir: riskLevel'e göre üç renkli RiskIndicator, Türkçe mesaj türü, triggers[].term değerleri metinde aranarak yapılan vurgulama, link sonuçları ve recommendations[] kutusu. Kartın altındaki 'Teknik ayrıntı' paneli steps sürelerini (classify, link_check, reported_number, persist, notify), modelVersion'ı ve her linkin source değerini gösterir; demo sırasında gerçek servis çağrılarının kanıtıdır (DECISIONS.md §11). Geri bildirim POST /messages/:id/feedback {isCorrect, suggestedLabel, note} ile gönderilir. Yapıştırılan içerik saldırgan kaynaklı olduğundan metin asla v-html ile basılmaz ve linkler tıklanabilir yapılmaz; bu kart MSW ile teslim edilir.

**Yapılacaklar**

- [ ] src/views/AnalyzeView.vue: metin kutusu (en az 6 satır, karakter sayacı), 'Panodan yapıştır' (navigator.clipboard.readText; izin yoksa 'Mesajı kutuya elle yapıştırın' uyarısı), 'Gönderen' alanı (sender), 'Mesaj nereden geldi?' seçimi (channel: sms | whatsapp | email → SMS / WhatsApp / E-posta; varsayılan sms), 'Kontrol Et' düğmesi
- [ ] src/stores/analysis.js (analyze eylemi, son sonuç, yükleniyor, hata) ve doğrulama: boş ya da çok kısa metinde uyarı, üst sınır gateway.yaml'daki maxLength; istek sürerken düğmeyi kilitle ve 'Mesajınız inceleniyor…' göster
- [ ] RiskIndicator bileşeni: riskLevel low/medium/high → yeşil/sarı/kırmızı + ikon + düz cümle; riskScore'u sayı ve çubukla göster; eşik hesabı yapma, seviyeyi yalnızca yanıttaki riskLevel alanından al (malicious linkte riskScore'u en az risk.highThreshold değerine (varsayılan 70) çeken gateway'dir, ön yüz ayrıca yükseltmez); role='status' ile ekran okuyucuya duyur
- [ ] HighlightedText bileşeni: her triggers[].term değerini metinde ara (toLocaleLowerCase('tr-TR') ile büyük/küçük harf duyarsız, tüm geçişler), çakışan eşleşmeleri birleştir, metni parçalara bölüp <mark> ile bas; işaretin yanında category'nin Türkçe karşılığını göster
- [ ] LinkResultList bileşeni: links[].url düz metin (tıklanamaz), yanında verdict etiketi (clean → Güvenli, malicious → Tehlikeli, unknown → Bilinmiyor; unknown için 'Güvenli' deme); hiç link yoksa bölümü gizle
- [ ] ResultCard bileşeni: label'ın Türkçe karşılığı (Normal/Reklam/Dolandırıcılık), recommendations[] için 'Ne yapmalıyım?' kutusu (gönderen daha önce ihbar edilmişse uyarı da bu dizide gelir, ayrı alan arama), familyNotified true ise 'Ailenize haber verildi' bandı; altında 'İhbar et', 'Bu sonuç yanlış' ve 'Yeni mesaj kontrol et' düğmeleri
- [ ] TechnicalDetailPanel bileşeni (kapalı gelen açılır panel): steps[{name, durationMs}] tablosu (name: classify, link_check, reported_number, persist, notify; Türkçe karşılığı ve ham adıyla) ve toplam süre, modelVersion, her link için source (blacklist | cache | safe_browsing; link-check'e ulaşılamadıysa null → 'Kontrol edilemedi'), analiz id'si ve createdAt
- [ ] Geri bildirim: 'Sonuç doğru' → {isCorrect: true}; 'Bu sonuç yanlış' diyaloğunda 'Sizce bu mesaj ne?' (suggestedLabel: normal | advertisement | fraud, Türkçe gösterilir) + isteğe bağlı note; POST /messages/:id/feedback sonrası düğmeyi 'Geri bildiriminiz alındı' durumuna çevir
- [ ] MSW'de üç örnek mesajla (sahte kargo linkli, sahte savcı, normal) ve 503 ML_UNAVAILABLE senaryosuyla ('Şu an mesajınızı inceleyemiyoruz' + 'Tekrar dene') ekranı dene; tel kafesle karşılaştır

**Teslim ölçütü:** MSW ile üç örnek mesajda riskLevel low/medium/high için yeşil/sarı/kırmızı gösterge, Türkçe mesaj türü, en az bir <mark> vurgusu ve link sonucu görünüyor; istek gövdesinde channel sms | whatsapp | email değerlerinden biri gidiyor; Teknik ayrıntı panelinde classify, link_check, reported_number, persist, notify adlı steps satırları, modelVersion ve link source okunuyor; içinde <script> etiketi olan mesaj yapıştırıldığında kod çalışmıyor; geri bildirim Ağ sekmesinde POST /messages/:id/feedback ve {isCorrect, suggestedLabel, note} gövdesiyle görülüyor; 503 senaryosunda Türkçe hata mesajı çıkıyor.

## [K5-06] Geçmiş ekranı (filtre, sayfalama, detay) ve ihbar akışını geliştir

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; SOAP ile iletişim
- **Bağımlılık:** K5-05; Kişi 2 (gateway.yaml'daki messages ve complaints şemaları, rawSoapEnvelope {request, response}, 409/502 yanıtları); Kişi 3 (fixture için örnek SOAP istek/yanıt zarfı)

/history ekranı kullanıcının mesajlarını GET /messages (page, limit, label, riskLevel, from, to, q) ile listeler; filtreleme ve sayfalama sunucuda yapılır, yanıt {items, page, limit, total} zarfında gelir ve ön yüz filtreleri URL'ye yansıtır. /history/:id ekranı GET /messages/:id yanıtını K5-05'teki ResultCard ve TechnicalDetailPanel ile gösterir (bileşen kopyalanmaz). 'İhbar et' düğmesi onay diyaloğundan sonra POST /complaints {messageId} çağırır: başarıda complaintNo (CMP-<yıl>-<8 karakter>) gösterilir, aynı mesaj yeniden ihbar edilirse 409 döner, complaint-soap kapalıysa 502 COMPLAINT_SERVICE_UNAVAILABLE döner ve kayıt failed olur; yalnızca failed kayıt yeniden gönderilebilir. /complaints ve /complaints/:id ekranları ihbarları ve statusHistory[] çizelgesini gösterir; detaydaki 'Teknik ayrıntı' paneli complaintNo ile rawSoapEnvelope {request, response} içindeki ham SOAP zarfını basar. İhbar ekranlarında 'Bu bir ders projesidir, ihbar gerçek bir kuruma iletilmez' notu görünür; kart MSW ile teslim edilir.

**Yapılacaklar**

- [ ] src/views/HistoryView.vue ve src/stores/history.js: items, page, limit, total (yanıt zarfı {items, page, limit, total} ile birebir), filters, loading, error; GET /messages çağrısı; önceki isteği AbortController ile iptal et
- [ ] Filtre çubuğu: label (Tümü/Normal/Reklam/Dolandırıcılık), riskLevel (low/medium/high), tarih aralığı (from, to; Bugün / Son 7 gün / Son 30 gün / Özel), q ile metin arama; filtre ve sayfayı route.query ile iki yönlü eşle, filtre değişince page=1 yap
- [ ] Masaüstünde v-data-table-server, mobilde kart listesi (useDisplay); satırda tarih (Intl.DateTimeFormat('tr-TR')), mesajın ilk 80 karakteri, tür etiketi ve küçük RiskIndicator; v-pagination, limit=10
- [ ] /history/:id detay görünümü: GET /messages/:id; ResultCard + TechnicalDetailPanel yeniden kullanılır; 'İhbar et' ve 'Bu sonuç yanlış' düğmeleri; kayıt yoksa 404 mesajı
- [ ] ConfirmDialog bileşeni (genel amaçlı; Esc ile kapanır, odak içeride kalır) ve ihbar onayı: gönderen, mesaj özeti, simülasyon notu, onay kutusu → POST /complaints {messageId}; 409'da 'Bu mesaj zaten ihbar edildi' + İhbarlarım bağlantısı; 502 COMPLAINT_SERVICE_UNAVAILABLE'da 'Kuruma şu an ulaşılamadı; ihbarınız Gönderilemedi olarak kaydedildi, İhbarlarım'dan yeniden gönderebilirsiniz'; 504'te genel zaman aşımı mesajı
- [ ] src/stores/complaints.js ve /complaints listesi: GET /complaints ({items, page, limit, total}); complaintNo (failed kayıtta yoksa '—'), reportedNumber, tarih, status etiketi (pending, received, in_review, resolved, rejected, failed için Türkçe karşılık ve renk); yalnızca failed satırında 'Tekrar gönder' düğmesi → aynı messageId ile POST /complaints (gateway aynı clientReferenceNo ile yeniden dener); sayfalama
- [ ] /complaints/:id: GET /complaints/:id; statusHistory[] v-timeline ile, ilgili mesaja /history/:id bağlantısı; 'Durumu yenile' düğmesi aynı ucu yeniden çağırır ve 'Durum kurum tarafında adım adım ilerler, birkaç dakikada güncellenir' notu gösterir; başarı ekranında büyük puntoyla complaintNo; failed kayıtta kırmızı durum bandı ve 'Tekrar gönder'
- [ ] İhbar detayına TechnicalDetailPanel ekle: complaintNo, statusHistory zaman damgaları, rawSoapEnvelope.request ve rawSoapEnvelope.response iki ayrı <pre> içinde düz metin (v-html yok, 'Kopyala' düğmesi); failed kayıtta response boşsa 'Kurumdan yanıt alınamadı' yaz
- [ ] MSW'de 30+ kayıtla sayfalamayı ve yedi sorgu parametresini, ardından ihbar → complaintNo → ikinci denemede 409 → durum çizelgesi akışını; son olarak 502 senaryosuyla failed kayıt → 'Tekrar gönder' → received akışını baştan sona dene

**Teslim ölçütü:** MSW'de 30+ kayıtla en az 3 sayfa dolaşılıyor; page, limit, label, riskLevel, from, to, q parametreleri Ağ sekmesinde görünüyor ve liste buna göre değişiyor; filtreli URL yeni sekmede aynı sonucu veriyor; /history/:id sonuç kartını ve Teknik ayrıntı panelini gösteriyor; bir mesaj ihbar edilince complaintNo görülüyor, ikinci denemede 409 uyarısı çıkıyor; 502 COMPLAINT_SERVICE_UNAVAILABLE senaryosunda kayıt listede failed görünüyor ve 'Tekrar gönder' ile received oluyor; /complaints/:id statusHistory çizelgesini ve panelde rawSoapEnvelope.request ile rawSoapEnvelope.response zarflarını gösteriyor.

## [K5-07] Aile paneli (grup, davet, kabul, uyarılar) ve bildirim merkezi

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; Node.js/Vue.js ile yazılmış API
- **Bağımlılık:** K5-04, K5-06 (ConfirmDialog); Kişi 3 (gateway.yaml'daki family ve notifications şemaları, davet e-postasındaki bağlantı biçimi)

/family ekranı DECISIONS.md §4'teki tek akışı uygular: kullanıcı grup kurar (kendisi protected olur), e-postayla davet eder, davetli tek kullanımlık token ile mevcut hesabından (yoksa kayıt olup) kabul eder ve guardian olur. Ekranın hangi bölümü göstereceği JWT rolüne değil, GET /family-groups/mine yanıtındaki üyelik rolüne bağlıdır. Guardian, GET /family-alerts ile yalnızca risk özetini görür; mesaj metni yalnızca bu yanıtta ve ancak korunan kişinin shareMessageText tercihi açıksa gelir, bildirim kaydı ve e-posta metin taşımaz. Aynı kartta bildirim merkezi yapılır: üst çubukta okunmamış sayaçlı NotificationBell ve /notifications listesi; GET /notifications 30 saniyede bir yoklanır, WebSocket/SSE kullanılmaz. Kart MSW ile teslim edilir.

**Yapılacaklar**

- [ ] src/stores/family.js ve GET /family-groups/mine; grup yoksa EmptyState ('Henüz aile grubunuz yok' + 'Aile grubu kur') ve POST /family-groups formu (gövde gateway.yaml'daki şemadan); kuran kişi protected olarak listelenir
- [ ] Üye listesi: members[] {userId, role: protected | guardian, joinedAt} ve bekleyen invites[] {email, token, role, expiresAt, acceptedAt}; durum etiketi acceptedAt ve expiresAt'ten (Davet gönderildi / Katıldı / Süresi doldu), token ekranda gösterilmez; 'Çıkar' → DELETE /family-groups/:id/members/:userId (ConfirmDialog ile)
- [ ] Davet formu: POST /family-groups/:id/invites {email}; rol seçimi yok, davetli her zaman guardian olur ve form bunu düz cümleyle söyler; kendi e-postasını davet etmeyi ön yüzde engelle; 409'da 'Bu kişi zaten davetli', başarıda 'Davet e-postası gönderildi'
- [ ] /family/invites/:token görünümü: giriş yoksa /login?redirect=... (hesabı yoksa /register üzerinden) ve geri dönüş; 'Daveti kabul et' → POST /family-invites/:token/accept, başarıda kullanıcı gruba guardian olarak girer ve /family'ye yönlenir; geçersiz, süresi dolmuş ya da kullanılmış token için anlaşılır mesaj; reddetme ucu olmadığından 'Vazgeç' yalnızca ana sayfaya döner; rota biçimini davet e-postası şablonu için Kişi 3'e bildir
- [ ] 'Yakınlarımın Uyarıları' bölümü (guardian üyeliği olanlara): GET /family-alerts; tarih, korunan kişinin adı, RiskIndicator, mesaj türü; metin yanıtta yoksa 'Mesaj metni paylaşılmadı' yaz; sayfalama
- [ ] Bölüm görünürlüğünü /family-groups/mine yanıtındaki üyelik rolünden hesapla (protected → 'Ailem', guardian → 'Yakınlarımın Uyarıları', ikisi de olabilir); JWT role alanını bu karar için kullanma
- [ ] NotificationBell bileşeni ve src/stores/notifications.js: GET /notifications ({items, page, limit, total}) 30 sn'de bir; okunmamış sayısı readAt'i boş kayıtlardan sayılır (yanıtta ayrı sayaç alanı yoktur); sekme gizliyken (document.visibilityState) duraklat, çıkışta clearInterval
- [ ] /notifications ekranı: okunmuş/okunmamış ayrımı, PATCH /notifications/:id/read, 'Tümünü okundu say' → POST /notifications/read-all; kayıt mesaj metni taşımaz, yalnızca başlık ve özet basılır; eventType'a göre ikon ve hedef (HIGH_RISK_DETECTED → /family 'Yakınlarımın Uyarıları', COMPLAINT_STATUS_CHANGED → /complaints/:id, FAMILY_INVITE → /family; davetin kendisi e-postadaki /family/invites/:token bağlantısından kabul edilir)
- [ ] İki tarayıcı profiliyle (protected + guardian) MSW üzerinde grup kur → davet et → kabul et → guardian uyarıyı ve bildirimi görür akışını dene; MSW'de zamanla yeni bildirim üretip sayacın arttığını gözle

**Teslim ölçütü:** MSW üzerinde grup kurma, e-postayla davet, daveti ikinci hesapla token üzerinden kabul (davetli üye listesinde guardian görünüyor) ve guardian hesabında /family-alerts akışını görme adımları hatasız tamamlanıyor; metin paylaşımı kapalı fixture'da uyarıda mesaj metni görünmüyor, açık fixture'da görünüyor; yeni bildirim üretildiğinde zil sayacı en geç 30 sn içinde artıyor, okundu işaretlenince azalıyor; Ağ sekmesinde yalnızca §3'teki family ve notifications uçları çağrılıyor.

## [K5-08] Gerçek gateway'e geç: sözleşme farkları, kip göstergesi, hata dili

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 5
- **İster:** Mimariye uygun API; Node.js/Vue.js ile yazılmış API; NoSQL 10: Ön yüz
- **Bağımlılık:** K5-03, K5-04, K5-05, K5-06, K5-07; Kişi 2 (çalışan gateway, docker-compose, CORS, kökteki /health); Kişi 1 (ml-service); Kişi 3 (complaint-soap, notification, gateway family ve notifications modülleri, SOAP istemci modülü)

VITE_USE_MOCKS=false yapıp Aşama 1-2'de MSW ile teslim edilen tüm ekranları docker compose ile ayakta duran gerçek gateway'e (8080) karşı tek tek dolaş; sahte ile gerçek yanıt arasındaki farkları bir tabloya yaz ve modül sahibiyle kapat (kesin kaynak gateway.yaml'dır). Üst çubuğa ModeIndicator eklenir: gateway'in kökteki GET /health yanıtından modes.modelBackend (real | stub) ve modes.safeBrowsingMode (live | mock) kiplerini okur, yanında ön yüzün kendi VITE_USE_MOCKS göstergesini basar; böylece demo sırasında sahte kip gizli kalamaz (DECISIONS.md §11). Hata gövdesi {code, message, details, requestId} tek yerde Türkçe kullanıcı mesajına çevrilir; kullanıcıya 'Network Error' ya da yığın izi gösterilmez. Teknik ayrıntı panelleri gerçek steps süreleri, modelVersion, link source, complaintNo ve rawSoapEnvelope ile doğrulanır. Sahte dosyalar silinmez; bileşen testleri için kalır.

**Yapılacaklar**

- [ ] frontend/.env içinde VITE_USE_MOCKS=false ve VITE_API_BASE_URL=http://localhost:8080/api/v1 ver; tarayıcı gateway'e doğrudan http://localhost:8080 üzerinden gider (tarayıcıdan 'gateway:8080' servis adı çözülmez) ve gateway CORS'u yalnızca http://localhost:5173 kökenine izin verir; bunu ön uçuş (OPTIONS) isteğiyle doğrula, compose'daki frontend derleme argümanlarını güncelle
- [ ] Gerçek gateway ile register → login → analyze → history → complaints → family → notifications sırasıyla tüm ekranları dolaş; her alan adı/biçim farkını docs/frontend/integration-diff.md tablosuna yaz
- [ ] Farkları kapat: ön yüz yanlışsa servis modülünü ve fixture'ı düzelt, gateway yanlışsa modül sahibine (Kişi 2, Kişi 3 ya da Kişi 4) issue aç; her düzeltmeden sonra `npm run check:mocks` yeşil kalsın
- [ ] ModeIndicator bileşeni: kökteki GET /health'i (http://localhost:8080/health; adres VITE_API_BASE_URL'nin kökeninden türetilir, /api/v1 eklenmez) açılışta ve 60 sn'de bir oku; {status, modes{modelBackend, safeBrowsingMode}, modelVersion, services{}} yanıtından iki kipi, modelVersion'ı ve services durumlarını (mongo, mlService, linkCheck, notification, complaintSoap) rozet olarak göster; ön yüzün sahte/gerçek durumunu /health'ten değil import.meta.env.VITE_USE_MOCKS'tan al; modelBackend=stub, safeBrowsingMode=mock ya da VITE_USE_MOCKS=true ise sarı 'Sahte kip' uyarısı, /health'e ulaşılamazsa 'Gateway'e ulaşılamıyor' ver
- [ ] src/services/errorMessages.js yaz: gövdedeki code alanı (ML_UNAVAILABLE, COMPLAINT_SERVICE_UNAVAILABLE vb.) ile 400, 401, 403, 404, 409, 429, 502, 503, 504, ağ yok ve zaman aşımı durumlarını Türkçe mesaja eşle; interceptor'da kullan; ErrorBox altında requestId'yi küçük puntoyla göster
- [ ] Gerçek oturumu dene: 15 dakikalık erişim belirteci dolduğunda gövdesinde yenileme belirteci taşıyan tek /auth/refresh ile kullanıcı fark etmeden devam ediyor; yenileme belirteci (7 gün) de geçersizse 'Oturumunuz sona erdi' mesajıyla /login?redirect=... adresine düşüyor
- [ ] Dayanıklılık denemesi: `docker compose stop ml-service` ile analizde 503 ML_UNAVAILABLE mesajı çıkıyor ve geçmişe kayıt eklenmiyor; `docker compose stop complaint-soap` ile ihbarda 502 COMPLAINT_SERVICE_UNAVAILABLE mesajı çıkıyor, kayıt /complaints'te failed görünüyor, servis açılınca 'Tekrar gönder' complaintNo üretiyor ve sonraki deneme 409 veriyor; `docker compose stop link-check` ile analiz sürüyor, link verdict unknown ve source 'Kontrol edilemedi' görünüyor; konsolda yakalanmamış hata kalmıyor
- [ ] Teknik ayrıntı panellerini gerçek veriyle doğrula: analizde gerçek steps süreleri (classify, link_check, reported_number, persist, notify), modelVersion ve link source; ihbarda CMP-<yıl>-<8 karakter> biçimli gerçek complaintNo ile rawSoapEnvelope.request ve rawSoapEnvelope.response; ikisinin ekran görüntüsünü docs/frontend/ altına koy
- [ ] Davet e-postasını Mailpit (8025) arayüzünden açıp bağlantının /family/invites/:token rotasına düştüğünü ve kabul eden hesabın guardian olduğunu doğrula; Aşama 3 sonundaki entegrasyon gününde (ORT-04) akışı ön yüzden baştan sona çalıştır ve çıkan hataları issue olarak kaydet

**Teslim ölçütü:** VITE_USE_MOCKS=false ile kayıttan ihbar ve bildirime kadar akış gerçek gateway (8080) üzerinde çalışıyor ve Ağ sekmesinde service worker yanıtı yok; integration-diff.md tablosundaki tüm satırlar 'kapandı' durumunda; ModeIndicator kökteki /health'ten gelen modes.modelBackend ve modes.safeBrowsingMode değerlerini ve kendi VITE_USE_MOCKS göstergesini basıyor; ml-service durdurulunca 503 ML_UNAVAILABLE, complaint-soap durdurulunca 502 COMPLAINT_SERVICE_UNAVAILABLE için Türkçe mesaj çıkıyor ve failed kayıt yeniden gönderilebiliyor, konsolda yakalanmamış hata yok; gerçek steps, modelVersion, link source, complaintNo ve rawSoapEnvelope'u gösteren iki panel görüntüsü depoda.

## [K5-09] Ayarlar: profil, cihazlarım, bildirim tercihleri; durum ekranları

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; NoSQL 5: CRUD
- **Bağımlılık:** K5-07, K5-08; Kişi 2 (GET, PATCH /users/me ve GET /users/me/devices); Kişi 3 (notification-preferences uçları, bildirim servisinin tercihleri uygulaması, /family-alerts metin paylaşım kuralı)

/settings ekranını beş bölümle yaz: profil (GET, PATCH /users/me), bildirim tercihleri ve aileyle paylaşım (ikisi de GET, PUT /users/me/notification-preferences; gövde {email, inApp, shareMessageText}), cihazlarım (GET /users/me/devices) ve görünüm. Tercih anahtarları yalnızca email ve inApp'tir (bildirim kaydındaki channel değerleri email ve in_app); SMS seçeneği yoktur. Mesaj metni kişisel veri olduğu için shareMessageText varsayılan olarak kapalıdır ve açılırken açık onay istenir; kapalıyken guardian yalnızca risk özetini görür. Aynı kartta tüm liste ekranlarının yükleniyor, boş ve hata halleri EmptyState, ErrorBox ve v-skeleton-loader ile standartlaştırılır. Kart doğrudan gerçek gateway üzerinde geliştirilir ve doğrulanır.

**Yapılacaklar**

- [ ] src/views/SettingsView.vue ve src/stores/settings.js: Profil, Bildirim tercihleri, Paylaşım, Cihazlarım, Görünüm bölümleri; her bölüm kendi yükleniyor/hata durumunu taşır
- [ ] Profil bölümü: GET /users/me ile doldur, PATCH /users/me ile kaydet (değiştirilebilir alanlar gateway.yaml'daki şemadan); başarıda 'Kaydedildi' bildirimi, 400'de alan bazlı hata (details)
- [ ] Bildirim tercihleri bölümü: GET /users/me/notification-preferences ile oku; iki anahtar: 'E-posta ile haber ver' (email) ve 'Uygulama içinde göster' (inApp); başka kanal ya da alan ekleme
- [ ] Paylaşım bölümü: 'Mesaj metnini ailemle paylaş' anahtarı (shareMessageText, varsayılan kapalı); açarken ConfirmDialog ile açık onay al; iki bölüm de PUT /users/me/notification-preferences ile ve her seferinde üç alanlı tam gövdeyle {email, inApp, shareMessageText} kaydedilir (PATCH /users/me bu alanlar için kullanılmaz)
- [ ] Cihazlarım bölümü: GET /users/me/devices listesi (alanlar gateway.yaml'dan; salt okunur, silme ucu yok); cihaz yoksa EmptyState
- [ ] Görünüm bölümü: 'Daha büyük yazı' anahtarı html font-size'ı 18 px'ten yaklaşık 21 px'e çıkarır; tercih localStorage'da kalır ve açılışta uygulanır
- [ ] EmptyState, ErrorBox ve v-skeleton-loader standardını history, complaints, notifications, family-alerts ve devices listelerine uygula; her hata kutusunda 'Tekrar dene' düğmesi olsun
- [ ] Gerçek gateway'de doğrula: iki farklı tarayıcıdan girişte cihaz listesinde iki kayıt; guardian email kanalını kapatınca yüksek riskli analizde Mailpit'e e-posta düşmüyor ama in_app bildirimi geliyor; protected shareMessageText'i açınca guardian /family-alerts'te metni görüyor, kapatınca görmüyor

**Teslim ölçütü:** Gerçek gateway ile: profil değişikliği sayfa yenilenince korunuyor; iki tarayıcıdan girişten sonra /settings'te iki cihaz listeleniyor; tercihler PUT /users/me/notification-preferences {email, inApp, shareMessageText} ile kaydedilip GET ile aynı değerlerle geri geliyor ve email kanalı kapalı guardian'a e-posta gitmiyor; shareMessageText kapalıyken guardian /family-alerts'te mesaj metnini görmüyor, açıkken görüyor; beş liste ekranında yükleniyor, boş ve hata halleri görülebiliyor.

## [K5-10] Admin istatistik panosu: dört stats ucuna dört grafik/kutucuk

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 6: Kümeleme ve fonksiyonlar; NoSQL 10: Ön yüz
- **Bağımlılık:** K5-08, K5-09 (EmptyState, ErrorBox); Kişi 4 (gateway stats modülü, dört pipeline, uç ↔ pipeline ↔ grafik tablosu, seed verisi)

/admin/stats ekranı (yalnız admin) Kişi 4'ün Aşama 3'te hazır olan dört stats ucunu görselleştirir ve DECISIONS.md §8'deki 4 = 4 eşlemesini tamamlar: /stats/summary (daily_stats) → özet kutucukları, /stats/weekly-by-category (risk_events) → yığılmış sütun, /stats/top-reported-numbers (complaints + reported_numbers) → yatay çubuk, /stats/malicious-domains (messages.links[]) → yatay çubuk. Uçların ortak parametreleri weeks (varsayılan 8) ve limit'tir (varsayılan 10); ön yüzde hesap yapılmaz, gelen veri olduğu gibi çizilir. NoSQL sunumunda 'pipeline → REST ucu → grafik' zincirini gösterebilmek için her görselin altına kaynağı yazılır ve değerler mongosh pipeline çıktısıyla karşılaştırılır ('veri kümeleme' isteri aggregation pipeline demektir). Grafik kütüphanesi Chart.js + vue-chartjs'tir; canvas ekran okuyucuda okunmadığı için her grafiğin tablo görünümü de bulunur.

**Yapılacaklar**

- [ ] chart.js ve vue-chartjs kur (sürüm uyumu doğrulanacak), kullanılan Chart.js parçalarını register et; src/components/charts/ altında SummaryTiles, WeeklyByCategoryChart, TopReportedNumbersChart, MaliciousDomainsChart bileşenlerini aç
- [ ] src/stores/stats.js: dört ucu statsService üzerinden paralel çağır; sorgu parametreleri yalnızca weeks ve limit: 'Son 4 / 8 / 12 hafta' seçicisi (weeks, varsayılan 8) ve 'İlk 5 / 10 / 20' seçicisi (limit, varsayılan 10); her görsel kendi yükleniyor/boş/hata durumunu taşısın, biri hata verince diğerleri çizilmeye devam etsin; 'Yenile' düğmesi
- [ ] SummaryTiles ← GET /stats/summary?weeks= (kaynak daily_stats): kutucukları yanıttaki {weeks, total, byLabel, byRiskLevel, fraudRate, activeModelVersion} alanlarından doldur; oran ya da toplamı ön yüzde yeniden hesaplama
- [ ] WeeklyByCategoryChart ← GET /stats/weekly-by-category?weeks= (kaynak risk_events): x ekseni haftalar, seriler kategoriler (yığılmış sütun); hafta sınırlarını yanıttaki değerden al, ön yüzde hafta ya da saat dilimi hesabı yapma; yanıtta bulunmayan hafta/kategori hücresini 0 çiz; renkler etiketli ve renk körlüğüne dayanıklı
- [ ] TopReportedNumbersChart ← GET /stats/top-reported-numbers?weeks=&limit= (kaynak complaints + reported_numbers): yatay çubuk; numaralar uçtan maskeli gelir (maskeleme Kişi 4'ün pipeline'ındadır), ön yüz gelen değeri olduğu gibi basar; sayılar değiştirilmez
- [ ] MaliciousDomainsChart ← GET /stats/malicious-domains?weeks=&limit= (kaynak messages.links[]): yatay çubuk; alan adları düz metin ve tıklanamaz
- [ ] Her görsele başlık, eksen adı, 'Kaynak: <koleksiyon> → <pipeline adı> → <uç>' notu, aria-label ve 'Tablo olarak göster' anahtarı ekle; Kişi 4'ün docs/nosql/stats-mapping.md dosyasındaki uç ↔ pipeline ↔ grafik tablosuna (4 satır) bileşen adlarını ve ekran görüntüsü bağlantılarını yaz, ayrı bir eşleme dosyası açma
- [ ] Kişi 4 ile seed verisi üzerinde dört görseldeki değerleri mongosh'ta çalıştırılan pipeline çıktısıyla karşılaştır; yan yana ekran görüntülerini docs/frontend/stats-evidence/ altına koy; user hesabıyla /admin/stats'in /403'e, doğrudan API çağrısının 403'e düştüğünü doğrula

**Teslim ölçütü:** VITE_USE_MOCKS=false ve admin hesabıyla /admin/stats açıldığında Ağ sekmesinde dört /stats çağrısı ve ekranda bunlardan beslenen dört görsel (kutucuk grubu + üç grafik) var; weeks ve limit seçicileri değişince parametreler Ağ sekmesinde görülüyor ve görseller yenileniyor; dört görselin değerleri mongosh pipeline çıktısıyla birebir eşleşiyor (dört karşılaştırma görüntüsü depoda); docs/nosql/stats-mapping.md içindeki uç ↔ pipeline ↔ grafik tablosunun 4 satırında bileşen adı dolu; user hesabı panoyu göremiyor (/403).

## [K5-11] Admin geri bildirim onayı, risk eşiği ayarı ve eğitim sayfaları

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 5: CRUD; NoSQL 10: Ön yüz
- **Bağımlılık:** K5-08, K5-09; Kişi 4 (gateway admin ve education modülleri, education_contents seed'i, settings anahtarları risk.mediumThreshold ve risk.highThreshold, audit_logs)

Admin tarafına iki ekran eklenir: /admin/feedback, kullanıcıların 'bu sonuç yanlış' bildirimlerini GET /admin/feedback?status=pending ile listeler ve PATCH /admin/feedback/:id {status: approved|rejected} ile karara bağlar (onaylananlar ml-service yeniden eğitimine girer); /admin/settings, risk bantlarının eşiklerini (risk.mediumThreshold, varsayılan 40; risk.highThreshold, varsayılan 70) GET, PUT /admin/settings ile okur ve değiştirir. Gateway eşikleri settings koleksiyonundan 60 saniyelik önbellekle okuduğu için değişiklik yeni analizlere en geç 60 saniyede yansır; ön yüz yine eşik hesaplamaz. Aynı kartta /education ve /education/:slug sayfaları GET /education-contents uçlarından beslenir ve sonuç kartından ilgili içeriğe bağlantı verilir. Kart gerçek gateway üzerinde teslim edilir.

**Yapılacaklar**

- [ ] /admin/feedback ekranı: GET /admin/feedback?status=pending; tabloda mesaj özeti, modelin verdiği label, kullanıcının suggestedLabel'ı, note ve tarih; sayfalama; bekleyen kayıt yoksa EmptyState
- [ ] Onay ve ret: PATCH /admin/feedback/:id {status: approved} ya da {status: rejected}, ConfirmDialog ile; işlemden sonra satır listeden düşer; 404/409 için anlaşılır mesaj
- [ ] /admin/settings ekranı: GET /admin/settings ile mevcut değerleri oku; iki sayı alanı: risk.mediumThreshold (varsayılan 40) ve risk.highThreshold (varsayılan 70); bu iki anahtar dışında alan gösterme
- [ ] Doğrulama ve kayıt: tamsayı, 0 < risk.mediumThreshold < risk.highThreshold ≤ 100; üç bandı yeşil/sarı/kırmızı önizleme şeridinde göster; PUT /admin/settings bu iki anahtarla (gövde biçimi gateway.yaml'daki şemadan); 'Değişiklik en geç 60 sn içinde yeni analizlere yansır' notu ve 'Varsayılana dön' (40 / 70) düğmesi
- [ ] Eşik etkisini uçtan uca doğrula: malicious linki olmayan aynı mesajı (malicious linkte riskScore zaten en az risk.highThreshold değerine çekilir) değişiklikten önce ve 60 sn sonra analiz et; riskScore aynı kalırken riskLevel'in değiştiğini önce/sonra ekran görüntüsüyle belgeleyip eşikleri 40 / 70'e döndür
- [ ] /education liste sayfası (GET /education-contents; büyük kartlar) ve /education/:slug detay sayfası (GET /education-contents/:slug); içerik v-html kullanmadan basılır; bilinmeyen slug için 404 görünümü
- [ ] ResultCard'a 'Bu tür dolandırıcılığı öğren' bağlantısı ekle: triggers[].category değerini GET /education-contents yanıtındaki categorySlug alanıyla eşleştir (ikisi de scam_categories slug'ıdır); eşleşen içerik varsa /education/:slug'a, yoksa /education listesine götür
- [ ] Yetkiyi doğrula: /admin/feedback ve /admin/settings rotaları user hesabında /403'e, doğrudan API çağrıları 403'e düşüyor; admin onay ve ayar işlemlerinin audit_logs'a düştüğünü Kişi 4 ile admin DB kullanıcısıyla (mongosh/Compass) görüp ekran görüntüsü al

**Teslim ölçütü:** Gerçek gateway ile admin, bekleyen bir geri bildirimi onaylıyor ve bir diğerini reddediyor; ikisi de listeden düşüyor ve sayfa yenilenince geri gelmiyor; risk.mediumThreshold ve risk.highThreshold PUT edildikten en geç 60 sn sonra aynı mesajın riskLevel'i değişiyor (önce/sonra görüntüsü depoda) ve eşikler 40 / 70'e döndürülmüş; /education seed'deki tüm içerikleri listeliyor ve her biri slug ile açılıyor; user hesabı iki admin ekranına giremiyor.

## [K5-12] Ön yüz testleri, son denetim, ekran görüntüleri ve demo girdisi

- **Aşama:** Aşama 5 – Test, rapor, sunum
- **Sorumlu:** Kişi 5
- **İster:** NoSQL 10: Ön yüz; Node.js/Vue.js ile yazılmış API
- **Bağımlılık:** K5-08, K5-09, K5-10, K5-11; Kişi 4 (seed/demo verisi, NoSQL raporu); Kişi 2 (demo ortamı, SOA raporu); Kişi 3 (ihbar durumunu elle ilerletme betiği); girdi verdiği ortak kartlar: ORT-06, ORT-07, ORT-08

Son aşamada ön yüzün kritik parçalarını Vitest ile test et, mobil uyum ve klavye turuyla kalan eksikleri kapat ve teslim malzemesini üret. Demo ve tüm kanıt görüntüleri gerçek teknolojiyle alınır: VITE_USE_MOCKS=false ve ModeIndicator'da /health'ten gelen modes.modelBackend=real, modes.safeBrowsingMode=live görünürken (DECISIONS.md §11). Demo senaryosu ORT-07, kanıt tablosu ORT-08 kartındadır; bu kart onlara yalnızca ekran görüntüsü ve akış girdisi verir, ayrı bir senaryo dosyası yazmaz. NoSQL ve SOA raporlarının ön yüz bölümleri için metin girdisi rapor sahiplerine teslim edilir; SOA raporunda Vue panelleri '1. İşletme alanı' katmanının kullanıcıya dönük yüzü olarak anlatılır.

**Yapılacaklar**

- [ ] Vitest + @vue/test-utils kur, `npm run test` ekle (CI'daki ön yüz işine de); bileşen testleri yaz: RiskIndicator (üç riskLevel için renk/ikon/cümle ve riskScore'dan seviye türetmediği), HighlightedText (çakışan terimler, İ/ı büyük-küçük harf, <script> içeren metin), LinkResultList (unknown 'Güvenli' görünmüyor)
- [ ] Davranış testleri yaz: rota koruması (user ve admin yönlendirmeleri), 401'de gövdesinde yenileme belirteci taşıyan tek /auth/refresh çağrısı ve özgün isteğin yinelenmesi (MSW node sunucusuyla), errorMessages eşlemesi (503 ML_UNAVAILABLE, 409, 502 COMPLAINT_SERVICE_UNAVAILABLE), ModeIndicator (modelBackend=stub, safeBrowsingMode=mock ya da VITE_USE_MOCKS=true iken 'Sahte kip' uyarısı)
- [ ] Mobil uyum turu: 360, 768 ve 1280 px genişlikte tüm ekranları gez; tabloların karta dönüştüğünü, yatay kaydırma olmadığını ve 'Daha büyük yazı' açıkken düğme metinlerinin taşmadığını doğrula; bulunanları düzelt
- [ ] Klavye ve erişilebilirlik turu: Tab/Shift+Tab/Enter/Esc ile login → analyze → ihbar akışını tamamla; odak halkası, form etiketleri, sonuç için aria-live ve %200 yakınlaştırmayı denetle; bulunanları düzelt
- [ ] Demo kiplerini denetle: VITE_USE_MOCKS=false ile derlenmiş imajda Ağ sekmesinde service worker yanıtı olmadığını ve ModeIndicator'ın kökteki /health'ten modes.modelBackend=real, modes.safeBrowsingMode=live gösterdiğini doğrula; sonucu ORT-07'deki demo kontrol listesine işle
- [ ] Ekran görüntülerini gerçek servislerle al ve docs/screenshots/ altına sıralı adlarla koy (01-login.png, 02-analyze-empty.png, 03-analyze-result-high.png …; mobil ve masaüstü ayrı); Teknik ayrıntı panelleri açık görüntüler (steps, modelVersion, link source, complaintNo, rawSoapEnvelope içindeki ham SOAP zarfı) dahil; gerçek kişisel veri olmasın
- [ ] ORT-07 demo senaryosuna akış girdisi ver: ekran sırası, tıklama adımları, örnek mesajlar, iki tarayıcı profili (protected + guardian) ile admin hesabı ve ihbar durumunu demo sırasında ilerletmek için Kişi 3'ün elle ilerletme betiğinin çalıştırılacağı adım; seed'deki demo hesaplarıyla uyumu Kişi 4 ile kontrol et; provada ve yedek video kaydında ön yüzü sen kullan
- [ ] Rapor girdilerini yaz ve sahiplerine teslim et: NoSQL raporu (Kişi 4) için 'Ön yüz' bölümü ve dört grafik ↔ dört uç eşlemesinin görüntüleri; SOA raporu (Kişi 2) için '1. İşletme alanı' katmanı paragrafı (aktörler: kullanıcı, guardian, admin, kurum; Vue panelleri bu katmanın kullanıcıya dönük yüzü) ve bilinen kısıtlar (localStorage'da belirteç vb.); ORT-06 slaytları için ekran görüntüleri, ORT-08 kanıt tablosu için görüntü bağlantıları
- [ ] Opsiyonel: /login, /analyze (sonuç açıkken), /history, /family ve /admin/stats sayfalarında Lighthouse erişilebilirlik denetimi çalıştırıp raporu docs/frontend/ altına koy

**Teslim ölçütü:** `npm run test` en az 12 testle geçiyor; tüm ekranlar 360 px genişlikte yatay kaydırmasız kullanılabiliyor ve ana akış yalnızca klavyeyle tamamlanıyor; docs/screenshots/ altında en az 18 adlandırılmış görüntü var, en az ikisinde Teknik ayrıntı paneli açık ve hepsinde ModeIndicator canlı kipleri (real, live, VITE_USE_MOCKS=false) gösteriyor; demo akış girdisi ORT-07'ye, görüntü bağlantıları ORT-06 ve ORT-08'e, iki rapor girdisi rapor sahiplerine PR olarak teslim edildi.
