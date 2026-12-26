# Altın küme sapmaları (K1-11, model v1.0)

Altın küme: [`tests/golden_messages.json`](../tests/golden_messages.json), 26 mesaj (11 normal, 4 advertisement, 11 fraud).
Regresyon testi: [`tests/test_golden.py`](../tests/test_golden.py).

- **Metinler:** Test için yazıldı, gerçek veri değil. gold-01…15 K1-08'in demo mesajları, gold-16…26 sınır durumlar (gerçek doğrulama kodu ve kod isteyen mesaj, gerçek kargo bildirimi ve sahte borç mesajı, lisanslı piyango ve kaçak bahis, tanışma tanıtımı, IBAN isteyen mesaj).
- **Eğitim verisiyle örtüşme:** Hiçbir metin `dataset_v1.csv`'de yok. Normalize edilmiş metinle karşılaştırıldı; yani eğitim, doğrulama ve test bölmelerinin hiçbirinde bulunmuyor.
- **Beklenen etiketler:** Kişi 1 etiketleme ekranında verdi (2026-12-19). Etiketler kılavuz v2'ye göre seçildi, modelin çıktısına bakılmadı.
- **risk_score aralıkları:** Gateway bantlarından geliyor, modelin çıktısına göre ayarlanmadı. normal ve advertisement için 0-39 (düşük bant), fraud için 40-100 (kullanıcıya en az uyarı gösterilen orta bant).

## Sonuç

| | Sayı |
|---|---|
| Etiket ve risk aralığı tutan | **23 / 26** |
| Sapma | 3 (aşağıda) |

Fraud mesajlarının 10'u 100 puan aldı. gold-17 ("telefonuna yanlışlıkla kod gitti, iletir misin") 68 puan aldı. Bu, aralığın içinde (40-100), ama 70'lik aile uyarısı eşiğinin altında.

## Sapmalar

| id | Beklenen (Kişi 1) | Model v1.0 | risk_score | P(normal / adv / fraud) | Tür |
|---|---|---|---|---|---|
| gold-15 | normal | fraud | 49 | 0,06 / 0,44 / 0,49 | Model hatası |
| gold-20 | normal | advertisement | 3 | 0,37 / 0,61 / 0,03 | Model hatası (risk aralıkta) |
| gold-22 | fraud | advertisement | 19 | 0,10 / 0,71 / 0,19 | Model hatası |

**gold-15: banka harcama bildirimi biçimi.**
- Link yok, kod ya da şifre istemiyor; yalnızca bankanın numarasını veriyor.
- Model "harcama", "size ait değilse" gibi ifadeleri sahte "şüpheli işlem" mesajlarından öğrenmiş.
- Bu sapma K1-06 hata analizindeki banka bildirimi hatalarıyla ve K1-08 demo raporuyla aynı tür.
- Puan 70'in altında kaldığı için aile uyarısı gitmez, ama kullanıcı orta bantta bir uyarı görür.

**gold-20: lisanslı piyango duyurusu.**
- Kişi 1 bunu bilgilendirme saydı. Model, satış dili yüzünden reklam dedi.
- risk_score 3; kullanıcıya uyarı gösterilmez. Hatanın etkisi yalnızca etiketin yanlış olması.

**gold-22: tanışma hattı tanıtımı (kılavuz S11).**
- K1-06 hata analizinde kaçırılan fraud mesajlarının çoğu bu türdendi.
- Dil olarak reklama çok yakın, eğitimde de az örneği var.
- Kalıp listesinde (`scam_patterns`) tanışma tanıtımı için bir kalıp yok, bu yüzden tetikleyici puanı da gelmedi.

## Testte nasıl işleniyor

- Üç sapma `knownDeviations` listesinde ve testte `xfail` (strict değil). Testler geçiyor, sapmalar raporda görünüyor.
- Sonraki bir model sürümü bunlardan birini düzeltirse test `XPASS` gösterir. O zaman o mesaj listeden çıkarılır.
- Listede olmayan bir mesaj bozulursa test kırılır.
- Model dosyası git'e girmediği için CI'da bu testler atlanır. Yalnızca dosya şeklinin testi her yerde çalışır.
- Model yeniden eğitildiğinde testi yerelde çalıştır:

  ```powershell
  .venv\Scripts\python -m pytest tests/test_golden.py -rxX
  ```

## Önerilen iyileştirmeler (sonraki model sürümü için, yalnızca doğrulama bölmesine bakılarak)

- **S11 tanışma tanıtımları için kalıp:** Kalıp listesine `categorySlug` belirlenerek eklenebilir. Kartın 6 sabit kategorisinden hangisine gireceği Kişi 4 ile konuşulmalı.
- **Banka bildirimleri:** Link olmayan ve yalnızca resmî numara veren bildirimlerden eğitim verisine daha fazla örnek eklemek. Bu örnekler Kişi 1 ve Kişi 3 tarafından etiketlenmeli.
