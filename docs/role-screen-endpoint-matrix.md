# Rol × Ekran × Uç Matrisi (`ORT-02`)

Kaynaklar: [`docs/decisions.md`](decisions.md) §3 & §13, [`contracts/openapi/gateway.yaml`](../contracts/openapi/gateway.yaml), [`docs/api-conventions.md`](api-conventions.md) §4 ve [`docs/frontend/screens.md`](frontend/screens.md).

## 1. Uygulama Rolleri ve Ön Yüz Ekran Matrisi

Uygulama rolleri yalnızca JWT içindeki `user` ve `admin` değerleridir. Aile içindeki `protected` / `guardian` ayrımı uygulama rolü değildir; `/family` ekranında bölüm görünürlüğü `GET /family-groups/mine` yanıtındaki `members[].role` alanına göre belirlenir.

| Ekran / Altyapı | Rota | Anonim | `user` | `admin` | Üyelik Rolü (`protected` / `guardian`) | Çağrılan Uçlar (`/api/v1` tabanı) | `x-permission` |
|---|---|---|---|---|---|---|---|
| Giriş | `/login` | Görür | `/analyze` | `/analyze` | — | `POST /auth/login` | *(public)* |
| Kayıt | `/register` | Görür | `/analyze` | `/analyze` | — | `POST /auth/register` | *(public)* |
| Mesaj Kontrol | `/analyze` | `/login` | Görür | Görür | — | `POST /messages/analyze`, `POST /messages/{id}/feedback`, `POST /complaints`, `GET /education-contents` | `messages:analyze`, `messages:feedback`, `complaints:create`, `education:read` |
| Mesaj Geçmişi | `/history` | `/login` | Görür | Görür | — | `GET /messages` | `messages:list` |
| Analiz Detayı | `/history/:id` | `/login` | Görür | Görür | — | `GET /messages/{id}`, `POST /messages/{id}/feedback`, `POST /complaints`, `GET /education-contents` | `messages:read`, `messages:feedback`, `complaints:create`, `education:read` |
| Aile Grubu & Uyarılar | `/family` | `/login` | Görür | Görür | `protected` → grup yönetimi & davet; `guardian` → `GET /family-alerts`; ikisi birden mümkün | `GET /family-groups/mine`, `POST /family-groups`, `POST /family-groups/{id}/invites`, `DELETE /family-groups/{id}/members/{userId}`, `GET /family-alerts` | `family:read-group`, `family:create-group`, `family:invite`, `family:remove-member`, `family:read-alerts` |
| Aile Daveti Kabul | `/family/invites/:token` | `/login?redirect=...` | Görür | Görür | Daveti kabul eden `guardian` olur | `POST /family-invites/{token}/accept` | `family:accept-invite` |
| İhbarlarım | `/complaints` | `/login` | Görür | Görür | — | `GET /complaints`, `POST /complaints` (`failed` tekrarı) | `complaints:list`, `complaints:create` |
| İhbar Detayı | `/complaints/:id` | `/login` | Görür | Görür | — | `GET /complaints/{id}`, `POST /complaints` (`failed` tekrarı) | `complaints:read`, `complaints:create` |
| Bildirim Merkezi | `/notifications` | `/login` | Görür | Görür | — | `GET /notifications`, `PATCH /notifications/{id}/read`, `POST /notifications/read-all` | `notifications:list`, `notifications:mark-read` |
| Dolandırıcılık Rehberi | `/education` | `/login` | Görür | Görür | — | `GET /education-contents` | `education:read` |
| Eğitim İçeriği Detayı | `/education/:slug` | `/login` | Görür | Görür | — | `GET /education-contents/{slug}` | `education:read` |
| Ayarlar | `/settings` | `/login` | Görür | Görür | `shareMessageText` yalnız `protected` mesaj metni paylaşımını etkiler | `GET /users/me`, `PATCH /users/me`, `GET /users/me/devices`, `GET /users/me/notification-preferences`, `PUT /users/me/notification-preferences` | `auth:read-profile`, `auth:update-profile`, `auth:list-devices`, `notifications:read-preferences`, `notifications:update-preferences` |
| Admin İstatistik Panosu | `/admin/stats` | `/login` | `/403` | Görür | — | `GET /stats/summary`, `GET /stats/weekly-by-category`, `GET /stats/top-reported-numbers`, `GET /stats/malicious-domains` | `stats:read` |
| Admin Geri Bildirim Onayı | `/admin/feedback` | `/login` | `/403` | Görür | — | `GET /admin/feedback`, `PATCH /admin/feedback/{id}` | `admin:read-feedback`, `admin:review-feedback` |
| Admin Sistem Ayarları | `/admin/settings` | `/login` | `/403` | Görür | — | `GET /admin/settings`, `PUT /admin/settings` | `admin:read-settings`, `admin:update-settings` |
| Yetkisiz Erişim | `/403` | `/login?redirect=/403` | Görür | Görür | — | — | — |
| Sayfa Bulunamadı | `/:pathMatch(.*)*` | Görür | Görür | Görür | — | — | — |

## 2. Ön Yüz Altyapı Çağrıları (Ekran Bağımsız)

| Bileşen / Katman | Uç | Rol / İzin | Açıklama |
|---|---|---|---|
| Axios 401 Interceptor (`api.js`) | `POST /auth/refresh` | *(public)* | `TOKEN_EXPIRED` (401) alındığında gövdede `{ refreshToken }` ile tek seferlik yenileme yapar. |
| `AppLayout` Çıkış (`stores/auth.js`) | `POST /auth/logout` | *(public)* | Gövdede `{ refreshToken }` gönderip oturumu ve yerel belirteçleri temizler. |
| `NotificationBell` (`AppLayout`) | `GET /notifications` | `notifications:list` | Girişli kullanıcıda 30 sn'de bir yoklanır; okunmamış sayısı `readAt === null` üzerinden hesaplanır. |
| `ModeIndicator` (`AppLayout`) | `GET /health` *(kökte)* | *(public)* | `/api/v1` dışındadır; açılışta ve 60 sn'de bir `modes` ve `services` durumunu okur. |

## 3. Kapsam Doğrulaması (`ORT-02`)

- `decisions.md` §3 ve `contracts/openapi/gateway.yaml` içindeki **35 / 35** REST operasyonunun tamamı bir ekrana veya ön yüz altyapı katmanına bağlıdır.
- `api-conventions.md` §4 tablosundaki **26 / 26** izin (`user`: 21, `admin`: 26) sözleşmeyle birebir eşleşmektedir.
- Kökteki `GET /health` ve Swagger UI (`/api/v1/docs`) 35 operasyon sayımının dışındadır.
