# risk_score eşikleri: model v1.0 + kalıplar (K1-07)

`risk_score = min(100, round(100 * P(fraud) + bonus))`, `bonus = 20 * min(1, eşleşen kalıp ağırlıkları toplamı)`. Bantlar gateway'de: low 0-39, medium 40-69, high 70-100 (`risk.mediumThreshold` 40, `risk.highThreshold` 70).

Doğrulama bölmesi: 740 mesaj (advertisement 374, fraud 24, normal 342). Kalıplar: `patterns/scam_patterns.json`, 70 etkin. Üreten: `python -m training.risk_report`.

## 1. 40 ve 70 eşikleri

| Eşik | Yakalanan `fraud` | Yanlış alarm (`fraud` olmayan) | `normal` | `advertisement` | Bonus olmadan yakalanan |
|---|---|---|---|---|---|
| 40 | 19/24 (%79) | 4/716 (%1) | 2/342 (%1) | 2/374 (%1) | 19/24 (%79) |
| 70 | 18/24 (%75) | 1/716 (%0) | 0/342 (%0) | 1/374 (%0) | 15/24 (%62) |

Yakalanan: risk_score eşiğe eşit ya da üstünde olan `fraud` mesajı (40'ta medium ya da high, 70'te high). Yanlış alarm: aynı durumda olan `normal` ya da `advertisement` mesajı. Son sütun kalıp bonusu olmadan, yalnız `100 * P(fraud)` ile.

Bilgi için başka eşikler:

| Eşik | Yakalanan `fraud` | Yanlış alarm (`fraud` olmayan) | `normal` | `advertisement` | Bonus olmadan yakalanan |
|---|---|---|---|---|---|
| 30 | 20/24 (%83) | 5/716 (%1) | 3/342 (%1) | 2/374 (%1) | 20/24 (%83) |
| 50 | 19/24 (%79) | 3/716 (%0) | 2/342 (%1) | 1/374 (%0) | 19/24 (%79) |

![risk_score dağılımı](risk-distribution-v1.png)

## 2. Tetikleyici kapsamı

- Model `fraud` dediği doğrulama mesajlarının 19/22 (%86) en az bir tetikleyici taşıyor (ölçüt %90): **tutmadı**.
- Dönen her tetikleyicide `pattern_code` dolu: **evet**.
- Tetikleyicisiz `fraud` tahminleri: `neg-000049 (normal)`, `tsc-000000 (normal)`, `tsc-002174 (fraud)`.
- Kalıplar eğitim ve doğrulama mesajlarına bakılarak yazıldı; doğrulamadaki oran bu yüzden iyimser. Kalıp yazarken bakılmayan test bölmesinde aynı oran: 13/22 (%59).
- Neden %90'a ulaşmıyor: tetikleyicisiz tahminlerin ikisi zaten yanlış alarm (gerçek etiket `normal`); kalan kaçaklar cinsel ürün ve tanışma tanıtımları (kılavuz S10, S11). Kart altı `categorySlug` değerini sabit tutuyor ve bu türler hiçbirine uymuyor; yanlış kategoriyle kalıp yazılmadı. Yeni kategori gerekiyorsa `scam_categories` (Kişi 4) ile birlikte karar verilir.

## 3. Gerçek doğrulama kodu ve banka bildirimleri

Zor negatiflerden `normal` etiketli doğrulama kodu ve banka mesajları (bütün bölmeler, 33 mesaj). Ölçüt: hepsinde risk_score < 70.

| Bölme | Mesaj | En yüksek risk_score | Kalıp bonusu alan | 70 ve üstü (risk, bonus) |
|---|---|---|---|---|
| train | 21 | 9 | 0 | yok |
| val | 3 | 30 | 0 | yok |
| test | 9 | 76 | 0 | `neg-000036` (76, +0) |

- Kalıp bonusu bu mesajlardan 0 tanesine puan ekliyor: bonus gerçek bildirimleri yukarı **itmiyor**.
- 70 ve üstü: 1 mesaj; puanın tamamı modelin olasılığından geliyor (bonus 0). Kalıplarla düzeltilecek bir şey değil, model hatası (`reports/error-analysis.md` §4, gerçek banka bildirimi). Ölçüt bu mesajda **tutmadı**.

## 4. LR'de `fraud` için en yüksek katkılı 20 kelime ve kalıp adayları

Katsayılar kullanıcıya gösterilmez; yalnızca kalıp listesindeki boşlukları bulmak için.

| Kelime | Katsayı | Kalıp var mı |
|---|---|---|
| `nedeniyle` | 1.48 | aday |
| `<AMOUNT>` | 1.44 | belirteç |
| `bonusu` | 1.28 | aday |
| `<SHORT_URL>` | 1.18 | belirteç |
| `saat` | 1.17 | aday |
| `yatirim` | 1.08 | aday |
| `iban` | 1.07 | aday |
| `saat icinde` | 1.07 | aday |
| `iade` | 1.05 | aday |
| `kullanicisi` | 1.04 | aday |
| `bahis` | 0.98 | aday |
| `uzerinden` | 0.97 | aday |
| `icin` | 0.97 | aday |
| `cekim` | 0.91 | aday |
| `kazandiniz` | 0.91 | aday |
| `uye` | 0.91 | aday |
| `trbet` | 0.90 | aday |
| `su iban` | 0.90 | aday |
| `<URL> b000` | 0.90 | belirteç |
| `ucreti` | 0.88 | aday |

Model belirteçleri (`<SHORT_URL>`, `<AMOUNT>` ...) kalıp olamaz, aday sayılmaz.
