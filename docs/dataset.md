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

Dosya: `services/ml-service/data/collected/fraud_real.csv` (sütunlar `sample_id`, `text`, `label`, `source`, `url`). `source` değeri `collected`. Mesaj metinleri içerdiği için git'e girmez.
