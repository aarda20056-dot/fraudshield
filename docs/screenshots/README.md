# Ekran görüntüleri (K5-12, #60)

| | |
|---|---|
| Kod | `main` 31d1f52 (`v1.0-rc1`) |
| Tarih | 2026-12-27 |
| Kip | `MODEL_BACKEND=real` (`v1.0`), `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false` |
| Ortam | Ayrı bir Compose yığını, tam seed, başsız Chrome |
| Veri | Koşuda açılan iki `user` hesabı ve seed'deki yönetici hesabı; mesajlar ve gönderenler uydurma |

Görüntüleri [`capture.mjs`](capture.mjs) alır. Aynı koşu, tarayıcının aldığı yanıtları gateway sözleşmesiyle de karşılaştırır: [`integration-diff.md`](../frontend/integration-diff.md).

Giriş yapılmış ekranların hepsinde "Canlı kip" göstergesi vardır. Mobilde yazı yerine yeşil onay simgesi görünür. Karşılama, kayıt ve giriş ekranlarında gösterge yoktur.

## Masaüstü (1280 px, açık tema)

| Dosya | Ekran |
|---|---|
| [`01-landing.png`](01-landing.png) | Karşılama sayfasının ilk ekranı |
| [`02-register.png`](02-register.png) | Kayıt |
| [`03-login.png`](03-login.png) | Giriş |
| [`04-family-invite-sent.png`](04-family-invite-sent.png) | Aile grubu kuruldu, davet gönderildi |
| [`05-family-invite.png`](05-family-invite.png) | E-postadaki bağlantıyla açılan davet |
| [`06-analyze-empty.png`](06-analyze-empty.png) | Mesaj Kontrol, boş |
| [`07-analyze-result-high.png`](07-analyze-result-high.png) | Yüksek riskli sonuç |
| [`08-analyze-technical-detail.png`](08-analyze-technical-detail.png) | **Teknik ayrıntı açık:** beş adım, model sürümü, bağlantı kaynağı |
| [`09-complaint-confirm.png`](09-complaint-confirm.png) | İhbar penceresi |
| [`10-complaint-created.png`](10-complaint-created.png) | İhbar iletildi, numarası geldi |
| [`11-analyze-result-advertisement.png`](11-analyze-result-advertisement.png) | Reklam sonucu |
| [`12-analyze-result-normal.png`](12-analyze-result-normal.png) | Normal mesaj sonucu |
| [`13-history.png`](13-history.png) | Mesaj geçmişi |
| [`14-history-detail.png`](14-history-detail.png) | Geçmişteki bir analizin ayrıntısı |
| [`15-family-alerts.png`](15-family-alerts.png) | Koruyucunun gördüğü uyarı, mesaj metni paylaşılmamış |
| [`16-notifications-guardian.png`](16-notifications-guardian.png) | Koruyucunun bildirimleri |
| [`17-complaint-detail.png`](17-complaint-detail.png) | İhbarın durum geçmişi, `in_review` |
| [`18-complaint-soap-envelope.png`](18-complaint-soap-envelope.png) | **Teknik ayrıntı açık:** ham SOAP isteği ve yanıtı |
| [`19-complaints.png`](19-complaints.png) | İhbar listesi |
| [`20-notifications-owner.png`](20-notifications-owner.png) | İhbar durumu değişti bildirimi |
| [`21-education.png`](21-education.png) | Eğitim içerikleri |
| [`22-education-detail.png`](22-education-detail.png) | Bir eğitim içeriği |
| [`23-settings.png`](23-settings.png) | Ayarlar |
| [`24-admin-stats.png`](24-admin-stats.png) | Yönetim panosu, dört grafik dolu |
| [`25-admin-feedback.png`](25-admin-feedback.png) | Geri bildirim onayı |
| [`26-admin-settings.png`](26-admin-settings.png) | Risk eşikleri |

## Mobil (390 px, koyu tema)

| Dosya | Ekran |
|---|---|
| [`m01-login.png`](m01-login.png) | Giriş |
| [`m02-analyze-empty.png`](m02-analyze-empty.png) | Mesaj Kontrol, boş |
| [`m03-analyze-result-high.png`](m03-analyze-result-high.png) | Yüksek riskli sonuç |
| [`m04-history.png`](m04-history.png) | Mesaj geçmişi, kart görünümü |
| [`m05-family.png`](m05-family.png) | Aile grubu |
| [`m06-notifications.png`](m06-notifications.png) | Bildirimler, boş |

## Yeniden almak

Betik yeni hesap, mesaj ve ihbar yazar; demo veritabanında değil, ayrı bir yığında koşun.

```bash
npm ci && npm i --no-save playwright@1
E2E_COMPOSE_PROJECT=<proje> node docs/screenshots/capture.mjs
```

Portlar farklıysa `UI`, `E2E_GATEWAY_URL` ve `E2E_MAILPIT_URL` verin.
