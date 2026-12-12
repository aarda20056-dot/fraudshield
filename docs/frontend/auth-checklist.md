# Ön Yüz Oturum ve Yetki Kontrol Listesi (`[K5-04]`)

MSW (`VITE_USE_MOCKS=true`) üzerinde doğrulanan kimlik doğrulama ve rota koruma senaryoları:

- [x] Giriş yapmadan `/analyze` açıldığında `/login?redirect=%2Fanalyze` adresine yönlenir.
- [x] `ayse.demo@example.com` (`role: user`) ile giriş sonrası yalnız kullanıcı menü öğeleri (Mesaj Kontrol, Geçmiş, Ailem, İhbarlarım, Bildirimler, Öğren, Ayarlar) görünür.
- [x] `user` hesabıyla `/admin/stats`, `/admin/feedback` veya `/admin/settings` açıldığında `/403` sayfasına yönlenir.
- [x] `admin.demo@example.com` (`role: admin`) ile giriş sonrası yan menüde Yönetici bölümü (İstatistikler, Geri Bildirimler, Sistem Ayarları) açılır ve `/admin/stats` erişilebilir.
- [x] Sayfa yenilendiğinde `localStorage` belirteçlerinden (`fs_access_token`, `fs_refresh_token`) oturum `fetchMe` ile korunur.
- [x] Çıkış yapıldığında `POST /auth/logout` çağrılır, her iki belirteç silinir ve `/login` ekranına dönülür.
- [ ] Süresi dolmuş belirteç (401) senaryosunda Axios yanıt interceptor'ı çerez (`withCredentials: false`) kullanmadan istek gövdesinde `{ refreshToken }` ile tek bir `POST /auth/refresh` çağrısı yapar, yeni belirteç çiftini saklar ve özgün isteği yineler; yenileme de 401 dönerse `/login?redirect=...` adresine düşer. *(→ takip: #51 içindeki `token_expired` senaryosu düzeltmesi birleştikten sonra MSW'de yeniden doğrulanıp işaretlenecektir)*
