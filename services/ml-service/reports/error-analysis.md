# Hata analizi: model v1.0 (K1-06)

**Model:** TF-IDF (kelime 1-2 gram + `char_wb` 3-5 gram) + LogisticRegression, `C=10`, `class_weight='balanced'`. Izgara doğrulama bölmesinde macro-F1'e göre seçildi; test bölmesi seçimde kullanılmadı.
**Veri:** `dataset_v1.csv`, SHA-256 `ef1e1aa45e4a09dbfc647da44c32b98ddbf3703185f911a31f4000d7a9cde652` (`docs/dataset.md` §9).
**Ayrıntılı sayılar:** [`metrics-v1.json`](metrics-v1.json), [`confusion-matrix-v1.png`](confusion-matrix-v1.png).

Mesaj metinleri lisans ve kişisel veri nedeniyle bu dosyada alıntılanmadı. `sample_id` değerleri git dışındaki `data/processed/dataset_v1.csv` ve `test_predictions_v1.csv` dosyalarında aranabilir.

## 1. Sonuç

| Ölçüt (test, 740 mesaj) | Hedef | v1.0 | Kural tabanlı (K1-03) |
|---|---|---|---|
| macro-F1 | ≥ 0,85 | **0,905** | 0,632 |
| `fraud` recall | ≥ 0,85 | **0,708** (17/24) | 0,083 (2/24) |
| `fraud` precision | | 0,773 (17/22) | |

| Sınıf | precision | recall | F1 | n |
|---|---|---|---|---|
| `normal` | 0,989 | 0,994 | 0,991 | 345 |
| `advertisement` | 0,984 | 0,984 | 0,984 | 371 |
| `fraud` | 0,773 | 0,708 | 0,739 | 24 |

**macro-F1 hedefi tuttu, `fraud` recall hedefi tutmadı.** Testte 24 `fraud` mesajı olduğundan recall için %95 güven aralığı (Wilson) 0,51–0,85. Aynı model doğrulama bölmesinde 19/24 (0,79) yakaladı. Yani asıl değer büyük olasılıkla 0,85'in altında, ama tek bir sayıyla kesin konuşmak için test küçük.

## 2. Nasıl incelendi

Doğrulama ve test bölmelerindeki yanlış sınıflanan **31 mesajın** hepsi okundu: 15 doğrulama, 16 test (düzeltmeden önceki ilk eğitim). Her biri için etiketin `docs/labeling-guide.md` kurallarına uyup uymadığına bakıldı.

- Etiketi kılavuz kuralına ya da Kişi 1'in daha önceki grup kararına dayananlar **model hatası** sayıldı.
- Etiketi tartışmalı görünen 5 mesaj Kişi 1'e soruldu. Kararları Kişi 1 verdi (etiketleri yalnızca Kişi 1 ve Kişi 3 verir).

## 3. Etiket hataları (4)

| sample_id | Bölme | Önceki | Karar | Neden |
|---|---|---|---|---|
| `fr-000050` | val | `fraud` | çıkarıldı | Metin eksik, ne istediği okunmuyor |
| `fr-000036` | val | `normal` | `advertisement` | Kılavuza göre yeniden bakıldı |
| `fr-000035` | test | `advertisement` | `normal` | Başvuru bilgilendirmesi, satış yok |
| `tsc-003181` | val | `normal` | `advertisement` | Şirketin kendi özellik tanıtımı; etiket TurkishSMSCollection'dan geliyordu |

`fr-000028` da soruldu, `fraud` olarak kaldı. Düzeltmeler `data/labeled/label_overrides.csv` üzerinden ve bölmeden sonra uygulandı: başka hiçbir mesajın bölmesi değişmedi, model aynı testte yeniden eğitildi. Etkisi küçük: test macro-F1 0,904 → 0,905, `fraud` recall değişmedi (17/24).

## 4. Model hataları (27)

Düzeltilmiş veriyle yeniden eğitilen modelin hataları: doğrulamada 12, testte 15.

### Kaçırılan `fraud` (test 7, doğrulama 5)

| Tür | Test | Doğrulama | Model ne dedi |
|---|---|---|---|
| Cinsel ürün ve tanışma tanıtımı (S10, S11) | `tsc-002263`, `tsc-002830`, `tsc-002855` | `tsc-003502`, `tsc-003524` | `advertisement` ya da `normal` |
| "Kazandınız" ödül vaadi, kurum adıyla | `tsc-000229`, `tsc-000231` (aynı şablon), `tsc-003774` | | `advertisement` |
| Yasa dışı casino tanıtımı (S1) | `fr-000302` | | `normal` |
| Ücretli abonelik başlatma, kripto hesabı yemi | | `fr-000012`, `fr-000038` | `advertisement` |
| Eksik metin (kod bildirimi) | | `fr-000028` | `normal` |

### Yanlış alarm: `fraud` denen gerçek mesajlar (test 5, doğrulama 3)

| Tür | Test | Doğrulama |
|---|---|---|
| "Size özel indirim çeki hesabınızda" + kısa bağlantı (gerçek mağaza) | `tsc-003729`, `tsc-003730`, `tsc-003731` | |
| Gerçek banka ve kargo bildirimi (zor negatif) | `neg-000036` (gelen havale), `neg-000064` (taksit hatırlatma) | `neg-000049` (kargo takip bağlantısı) |
| Operatör uygulama tanıtımı + kısa bağlantı | | `tsc-000572` |
| Yalnızca tutar içeren çok kısa mesaj | | `tsc-000000` |

### `normal` ile `advertisement` karışması (test 3, doğrulama 4)

- **Reklam → normal:** davet, dernek bağış hattı, plaka sorgu hizmeti (`tsc-000522`, `tsc-001686`, `tsc-002992`), tencere seti (`tsc-002245`). Ürün adı az, dili kişisel.
- **Normal → reklam:** kampanyadan kazanılan paketin tanımlandığı bildirimi, yükleme limiti duyurusu (`neg-000011`, `neg-000015`, `neg-000054`). İçinde "kampanya", "paket", "GB" geçiyor.

## 5. Neden recall hedefi tutmadı

1. **Eski veri setinden gelen `fraud` mesajları yakalanmıyor.** Testte kaynağa göre yakalama:

   | Kaynak | Yakalanan |
   |---|---|
   | `collected` (2024-2026 mesajları, açık veri setleri, haberler) | 15/16 |
   | `turkish_sms` (TurkishSMSCollection, K1-04 etiketleri) | **2/8** |

   Kaçan 7 mesajın 6'sı TurkishSMSCollection'dan. Bunlar dil olarak reklama çok benziyor: ürün adı, fiyat, "ücretsiz kargo". Kılavuz bunları içeriği yüzünden `fraud` sayıyor (S10, S11, ödül vaadi). Model ise metnin biçimine bakıyor.
2. **Bu türlerden eğitimde az örnek var.** `train`'deki 109 gerçek `fraud`'un 34'ü TurkishSMSCollection'dan; cinsel ürün ve tanışma türleri bunun bir kısmı. Sentetik örnekler bu türleri kapsamıyor (`training/synth.py` 12 türü).
3. **Model kısa bağlantıya ve tutara yaslanıyor.** `<SHORT_URL>` ve `<AMOUNT>` belirteçleri `fraud` yönüne ağır basıyor. Gerçek reklamlardaki kısa bağlantılar yanlış alarma, bağlantısız dolandırıcılık mesajları kaçırmaya yol açıyor.
4. **Test küçük.** Bir mesaj recall'u yaklaşık 4 puan değiştiriyor (§1'deki aralık).

## 6. Sonraki adımlar

v1.0 olduğu gibi kalır. Test sonucu görüldükten sonra modeli teste göre ayarlamak ölçümü bozar. Aşağıdakiler yalnızca doğrulama bölmesine bakılarak denenir:

| Adım | Kart | Beklenen etki |
|---|---|---|
| Karar eşiği: `fraud` olasılığı en yüksek olmasa da belli bir değeri geçince yakalamak. Doğrulamada eşik 0,30 → 20/24 yakalama, 5 yanlış alarm; 0,20 → 23/24, 8 yanlış alarm | K1-07 (`risk_score` eşikleri, `reports/risk-thresholds.md`) | Recall artar, yanlış alarm biraz artar |
| Kalıp listesine S10, S11 ve ödül vaadi kalıpları; tetikleyici bonusu `risk_score`'a eklenir | K1-07 | Kaçan türler tetikleyiciyle yakalanır |
| Bu türlerden daha çok gerçek örnek; kısa bağlantılı gerçek reklam ve bildirimlerden zor negatif | sonraki veri sürümü | Model biçim yerine içerik öğrenir |

Gerçek kullanımda modelin tek başına etiket kararı değil, `risk_score` (0-100) dönmesi planlanıyor (K1-07). Gateway bantları 40 ve 70 eşikleriyle hesaplıyor. Bu yüzden eşik ayarı, recall hedefinin asıl çözüm yeri.
