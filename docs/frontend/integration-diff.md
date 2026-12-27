# Ön yüz ↔ gerçek gateway farkları (K5-08, #56)

2026-12-27'de `main` 31d1f52 (`v1.0-rc1`) ile, gerçek servislerle ve `VITE_USE_MOCKS=false` derlemesiyle denendi. Ham çıktı: [`evidence/k5-08-integration.txt`](evidence/k5-08-integration.txt).

## Nasıl denetlendi

[`capture.mjs`](../screenshots/capture.mjs) kayıttan ihbar ve bildirime kadar bütün ekranları tarayıcıda dolaşır. Tarayıcının aldığı her yanıt [`gateway.yaml`](../../contracts/openapi/gateway.yaml) içindeki şemayla karşılaştırılır.

| Denetim | Sonuç |
|---|---|
| Sözleşmedeki uçlar | 35 ucun 35'i denendi |
| Alan adı ve biçim farkı | 0 |
| Service worker yanıtı | 0 |
| Yakalanmamış sayfa hatası | 0 |
| Yatay taşma (1280 px ve 390 px) | 0 |
| Gateway dışına giden istek | Yalnız Google Fonts |

Tur başarılı akışları kapsar. 502 ve 503 hataları ayrı denendi: [`05-screen-steps-real-live.txt`](../evidence/final-run/05-screen-steps-real-live.txt) F1-F4.

## Fark tablosu

| # | Beklenen | Görülen | Durum |
|---|---|---|---|
| 1 | Yenileme belirteci de geçersizse "Oturumunuz sona erdi" iletisiyle `/login?redirect=...` | Yönlendirme doğru, ileti çıkmıyordu | Düzeltildi, [#275](https://github.com/aarda20056-dot/fraudshield/pull/275) ile kapanır |

## Oturum

| Adım | Sonuç |
|---|---|
| 15 dakika dolduktan sonra `/family` | 401, tek `/auth/refresh` (200), kullanıcı aynı sayfada kaldı, yenileme belirteci değişti |
| Yenileme belirteci geçersiz | `/login?redirect=%2Fhistory` |
| İleti, `main` 31d1f52 | Yok (fark 1) |
| İleti, düzeltme dalı | Çıkıyor; yeniden girince `/history` açılıyor, olağan çıkışta görünmüyor |

## Davet

Mailpit'teki e-postanın bağlantısı `/family/invites/:token` ekranını açtı. Daveti kabul eden hesap gruba `guardian` olarak girdi.
