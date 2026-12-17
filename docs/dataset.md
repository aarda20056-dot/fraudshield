# Veri seti (K1-05)

**Durum:** hazırlanıyor. Sınıf x kaynak tablosu, bölme büyüklükleri ve `dataset_v1.csv` özeti dosya dondurulunca buraya yazılır.

## 1. Gerçek fraud örnekleri: hedef

Ölçüt en az 150 gerçek (`source` ≠ `synthetic`) `fraud` örneği. K1-04 havuzundan 51 çıktı, en az 99 daha gerekli. Yinelenenler elenince sayı düşeceği için hedef **120**.

K1-04'teki 51 örneğin çoğu bahis, cinsel ürün ve "kazandınız" mesajı. Bugün yaygın olan kargo, HGS, icra ve sahte kurum mesajları orada yok denecek kadar az; toplama bu türlere yoğunlaşır.

| Tür | Kısa ad | Hedef |
|---|---|---|
| Sahte kargo, adres güncelleme | `kargo` | 16 |
| Banka hesabı bloke, şifre güncelleme | `banka` | 14 |
| e-Devlet, vergi iadesi, SGK, sahte ceza | `kamu` | 12 |
| Geçiş ücreti (HGS) borcu | `gecis` | 14 |
| İcra, dava, avukat tehdidi | `icra` | 14 |
| Çekiliş, hediye, puan | `cekilis` | 12 |
| "Şu IBAN'a para at", yakını gibi yazma | `iban` | 8 |
| Ek gelir, iş ilanı | `is` | 12 |
| Yatırım, kripto | `yatirim` | 8 |
| Sahte burs, sosyal yardım | `yardim` | 10 |

## 2. Toplama kuralları

- Örnekler **elle** toplanır; toplu kazıma yapılmaz.
- Yalnızca dolandırıcının mesajı alınır. Haberin, şikâyetin ya da yorumun kendi cümleleri alınmaz.
- Mesaj tam cümlesiyle alıntılanmış olmalı. "Kargonuz var mesajı" gibi özetler ve kurumların uydurduğu örnekler alınmaz.
- Her örneğin kaynak adresi yazılır. Kişinin kendi telefonuna gelen mesajda adres yerine `kendi-telefonu` yazılır; mesaj sahibinin izni alınır.
- Aynı şablondan en çok 3 örnek alınır.
- Mesajdaki bağlantı açılmaz, numara aranmaz.
- Metin düzeltilmez: yazım hatası ve büyük harf olduğu gibi kalır. Yalnızca aşağıdaki maskeleme yapılır.

## 3. Maskeleme ve bağlantı etkisizleştirme

| Veri | Kural | Örnek |
|---|---|---|
| Kişi adı | `[AD]` | `Sayın [AD], dosyanız ...` |
| Telefon | İlk rakamlar kalır, gerisi `X` | `0850XXXXXXX`, `05XXXXXXXXX` |
| IBAN | `TR` kalır, gerisi `X` | `TRXXXXXXXXXXXXXXXXXXXXXXXX` |
| TC kimlik, kart, dosya numarası | Her rakam `X` | `XXXXXXXXXXX` |
| `http://`, `https://` bağlantısı | `hxxp://`, `hxxps://` | `hxxps://ornek.com/a` |
| Başında `http` olmayan adres | Noktalar `[.]` | `ornek[.]com/a` |

Kısa numaralar (4 haneli) ve tutarlar kişisel veri değildir, olduğu gibi kalır.

Bu biçim yalnızca `fraud`'a değil **bütün kaynaklara** uygulanır (`training/build_dataset.py`, `uniform_text`). Aksi halde `hxxp` ve `X`'li numaralar yalnızca `fraud` sınıfında geçer ve model dolandırıcılığı değil maskeleme biçimini öğrenir. Aynı nedenle K1-06'daki `normalize()` `http`, `hxxp`, `[.]` ve `[LINK]` yazımlarının hepsini aynı belirtece çevirmelidir.

TurkishSMSCollection'daki kişi adları otomatik maskelenmez; mesaj metni içeren dosyalar bu yüzden de yerelde kalır.

Dosya: `services/ml-service/data/collected/fraud_real.csv` (sütunlar `sample_id`, `text`, `label`, `source`, `url`). `source` değeri `collected`. Mesaj metinleri içerdiği için git'e girmez.

## 4. Hazır veri setleri

Elle toplamaya ek olarak iki açık veri setinden aday alındı. İkisi de CC BY 4.0, kaynak gösterilir.

| Veri seti | Ham | Aday listesine giren |
|---|---|---|
| Agarwal vd., *Fishing for Smishing*, IMC 2025 ([depo](https://github.com/reportsmishing/Smishing-Dataset-IMC25), [makale](https://doi.org/10.1145/3730567.3764431)) | 95 Türkçe mesaj | 52 |
| [Bulwark Bench TR](https://huggingface.co/datasets/SavienWalker/bulwark-bench-tr), `real_sms` | `fraud` etiketli 129 SMS, 125'i bahis | 54 (50'si bahis) |

- Neredeyse aynı olan mesajlardan biri tutuldu.
- Maskeleme yüzünden okunmayan 4 mesaj elendi.
- Bahis mesajları 50 ile sınırlandı (önce 30, 150 ölçütü için 20 daha). K1-04 havuzunda da çok oldukları için modelin fraud'u yalnızca bahisten öğrenmesi istenmez.
- Veri setlerinin kendi etiketleri kullanılmadı; adaylar `labeling-guide.md`'ye göre elle etiketlenir.
- `sample_id` değerleri `fr-` ile başlar. Hangi mesajın nereden geldiği yerel `data/labeling/fraud_aday_manifest.csv` dosyasında durur.

## 5. Ara durum (2026-12-17)

| Kaynak | Gerçek `fraud` |
|---|---|
| K1-04 havuzu | 51 |
| Açık veri setleri (bölüm 4) | 86 |
| Haber ve uyarı yazılarında alıntılanan mesajlar | 22 |
| **Toplam** | **159** |
| **Neredeyse aynı olanlar tek sayılınca** | **153** |

En az 150 ölçütü karşılandı. Eksik kısım Bulwark'tan 20 bahis mesajıyla tamamlandı; gerçek örneklerin yaklaşık 70'i bahis. Diğer türlerden (kargo, banka, IBAN, iş ilanı) yeni gerçek mesaj geldikçe eklenir ve bahis payı azaltılır.

İnternette dolaşan "örnek dolandırıcılık mesajı" listeleri gerçek sayılmaz. Gerçekten birine gönderildiği kaynağında görülmeyen mesaj yalnızca `synthetic` olarak kullanılabilir.

## 6. Sentetik örnekler

`training/synth.py` 12 türde 34 şablondan üçer aday üretir (102). Bağlantılar uydurmadır. Çeşitlemeler: Türkçe karaktersiz yazım, büyük harf, yazım hatası. Adaylar elle elenir: gerçekçi olana `fraud` verilir, olmayan boş bırakılır ve atılır.

Sentetik örnekler yalnızca `train`'dedir ve oradaki `fraud`'un en fazla yarısıdır. 150 gerçek örnek ölçütüne sayılmazlar.

## 7. Zor negatifler

Gerçek banka, kargo, fatura, e-Devlet ve doğrulama kodu mesajları. Bunlar olmazsa model "banka" ya da "kargo" gören her mesaja `fraud` der: TurkishSMSCollection'ın 2.215 normal mesajında hiç bağlantı yok, yalnızca 13'ünde banka ya da hesap, 9'unda kargo geçiyor. Adaylar Bulwark Bench TR'den seçilen 68 mesajdır ve elle etiketlenir.

## 8. Dosyayı üretmek

`services/ml-service` içinden:

```bash
python -m training.synth generate       # adaylar ve eleme dosyası
python -m training.synth collect        # elemeden geçenler
python -m training.build_dataset        # dataset_v1.csv, tablolar ve SHA-256 özeti
```

- Normalize metnin SHA-256 özeti aynı olan mesajlardan ilki tutulur.
- Harf üçlülerinin Jaccard benzerliği en az 0,7 olan mesajlar ve aynı şablondan türeyenler tek gruptur; grup bölünmez.
- Bölme %70 / %15 / %15, sınıf ve kaynağa göre katmanlıdır (tohum 42).
- 150'den az gerçek `fraud` varsa ya da `train` dışında sentetik kalırsa dosya yazılmaz.
