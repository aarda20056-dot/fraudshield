# Etiketleme özeti (K1-04)

Tarih: 2026-12-17. Etiketleyenler: Kişi 1 ve Kişi 3. Kılavuz: [`docs/labeling-guide.md`](../../../docs/labeling-guide.md) v2.
Bu dosyada yalnızca sayılar var; mesaj metinleri ve etiket dosyaları lisans belirsiz olduğu için depoya girmez ([`data/README.md`](../data/README.md)).

## Sonuç

TurkishSMSCollection'ın 2.536 spam satırından birebir aynı 10 tekrar ayrıldı, kalan **2.526 mesajın tamamı** etiketlendi. Boş ya da geçersiz etiket yok (`check_labels.py check --strict`).

| Sınıf | Mesaj | Oran |
|---|---|---|
| `advertisement` | 2.469 | %97,7 |
| `fraud` | 51 | %2,0 |
| `normal` | 6 | %0,2 |

| Bölüm | Etiketleyen | Mesaj | `advertisement` | `fraud` | `normal` |
|---|---|---|---|---|---|
| Kalibrasyon | ikisi | 100 | 98 | 2 | 0 |
| `part_k1` | Kişi 1 | 1.213 | 1.192 | 20 | 1 |
| `part_k3` | Kişi 3 | 1.213 | 1.179 | 29 | 5 |

## Etiketleyiciler arası uyum

**Cohen kappa hedefi (≥ 0,70) tutmadı.** İki ölçümde de etiketler birbirinden bağımsız verildi.

| Ölçü | Kalibrasyon | Yeniden ölçüm |
|---|---|---|
| Mesaj | 100 (5'inde en az bir boş, 95 karşılaştırma) | 50 (`part_k1`'den, tohum 4250) |
| Yüzde uyum | %81,1 | %92,0 |
| **Cohen kappa** | **0,067** | **−0,026** |
| PABAK | 0,72 | 0,88 |
| Gwet AC1 | 0,79 | 0,92 |

Kalibrasyon (95 mesaj):

| Kişi 1 \ Kişi 3 | normal | advertisement | fraud |
|---|---|---|---|
| normal | 0 | 2 | 0 |
| advertisement | 0 | 76 | 1 |
| fraud | 0 | 15 | 1 |

Yeniden ölçüm (50 mesaj):

| Kişi 1 \ Kişi 3 | normal | advertisement | fraud |
|---|---|---|---|
| normal | 0 | 1 | 0 |
| advertisement | 0 | 46 | 1 |
| fraud | 0 | 2 | 0 |

**Yorum.** Mesajların yaklaşık %98'i tek sınıfta. Bu kadar dengesiz dağılımda Cohen kappa, rastlantısal uyumu neredeyse 1 saydığı için yüksek yüzde uyumda bile sıfıra iner (kappa paradoksu); PABAK ve AC1 bu etkiyi düzeltir. Ama bu ölçüler asıl sorunu kapatmaz: **iki etiketleyici `fraud` sınıfında ölçülebilir bir uyum göstermedi.** Kalibrasyonda en az birimizin `fraud` dediği 17 mesajın 1'inde, yeniden ölçümde 3 mesajın hiçbirinde anlaştık.

## Alınan önlemler

1. Kalibrasyondaki 18 uyuşmazlık ve 5 boş satır ortak oturumda konuşuldu (21'i karara bağlandı, 2'si son oturuma kaldı).
2. Ana tur sonunda 39 mesajlık ortak oturum yapıldı: boş satırların tamamı (29), yeniden ölçümdeki 4 uyuşmazlık ve neredeyse aynı olup farklı etiket almış 6 mesaj.
3. Havuz, benzer metinlerin farklı etiket alıp almadığına göre tarandı. Çıkan gruplar ortak karara bağlandı, 17 etiket daha değişti.
4. Kararlar kılavuz v2'ye kural olarak yazıldı (S2, S4, S10, S11, S12).

Toplam 29 boş satır dolduruldu, dolu 20 etiket değişti. Ham dosyalar (`calibration_k1.csv`, `calibration_k3.csv` ve parçaların yedekleri) değiştirilmeden yerelde duruyor.

## Sınırlar

- Mesajların çoğunu (2.374) tek kişi etiketledi; iki kişinin birlikte karar verdiği satır sayısı 152.
- v2 kararları ortak oturumda alındı, bağımsız yeniden ölçüm yapılmadı. v2'nin uyumu artırıp artırmadığı bilinmiyor.
- Benzerlik taraması metin eşleştirmesi ve konu anahtar sözcükleriyle yapıldı; farklı sözcüklerle yazılmış çelişkileri yakalamaz.
- Kişi 3'ün kendi içinde tutarlılığı 50/50, ama o örnekte hiç `fraud` yoktu.

## K1-05 için toplama hedefi

Ölçüt en az 150 gerçek `fraud` örneği. Havuzdan 51 çıktı, yani **en az 99 gerçek örnek daha** toplanmalı. Yinelenen ve yakın kopyalar elenince 51 azalabilir; güvenli hedef **110-120**.

## Dosya özetleri (SHA-256)

| Dosya | SHA-256 |
|---|---|
| `data/labeled/spam_relabeled.csv` | `91aeda46d9cc5f381fc5ddd808d8218af760fa0a6169426040c589d0faeb7f68` |
| `data/labeled/labelers.csv` | `1a30a2918064db44aad2221e5d188ad0fb993a144fc9790b529c2ccba6b67a6e` |
