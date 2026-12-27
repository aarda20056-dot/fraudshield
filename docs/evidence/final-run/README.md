# Gerçek kiplerde son koşu (K3-12)

Kart: K3-12 (#36). `main` @ `21275f9`, temiz klon, tam seed, izole Compose projesi, 2026-12-26.
Kipler: `MODEL_BACKEND=real` (`v1.0`), `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false`.

| Koşu | Sonuç | Çıktı |
|---|---|---|
| Birim ve modül testleri | gateway 599, link-check 25, notification 38, complaint-soap 26, db-models 63, seed 14, sözleşme 14, e2e yardımcıları 47, ön yüz 53, ml-service 261 geçti (3 `xfail`) | [`01-unit-module.txt`](01-unit-module.txt) |
| SoapUI | 5 test durumu, 9 adım, 39 doğrulama, 0 hata | [`02-soapui.txt`](02-soapui.txt) |
| Uçtan uca | 13/13 | [`03-e2e-real-live.txt`](03-e2e-real-live.txt) |
| Canlı Safe Browsing | zararlı deneme adresi `malicious`, önce `safe_browsing`, tekrarda `blacklist`; temiz adres `clean` | [`04-safe-browsing-demo-messages.txt`](04-safe-browsing-demo-messages.txt) |
| Demo mesajları (M1, M2, M3, M-SAFE) | dördü de beklenen etiket ve seviyede | aynı dosya |
| Ekran adımları (A5, D2, D6, E8, F1-F4) | hepsi geçti, ön yüzde "Canlı kip" | [`05-screen-steps-real-live.txt`](05-screen-steps-real-live.txt), [`06-live-mode-indicator.png`](06-live-mode-indicator.png) |

## Bilinmesi gerekenler

- link-check'in `/health` testi, bütün takımlar aynı anda koşarken bir kez kaldı. Test sunucunun açılmasını en çok 5 saniye bekliyor, yüklü makinede süre yetmedi. Tam takım tek başına iki kez 25/25 geçti.
- Birim ve modül testleri tanımları gereği yalıtılmış koşar. Gerçek kipler SoapUI, uçtan uca, Safe Browsing ve ekran adımlarında geçerlidir.
- Kısa ve zararsız bir mesaj bağlantı içerince model yanılabiliyor: "Merhaba, şu sayfaya bakar mısın: https://www.wikipedia.org/" `fraud`, 51 puan, orta risk aldı. Bağlantısız hâli ve başka bir zararsız bağlantılı cümle `normal` çıktı. Demoda hazırlanmış mesajlar kullanılmalı.
- Koşudan sonra `main`'e giren değişiklikler bu çıktıda yoktur.
