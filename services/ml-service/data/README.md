# ml-service veri klasörü

Bu klasörde yalnızca bu dosya git'e girer. Ham ve işlenmiş veri (`raw/`, `interim/`, `processed/`) yerelde durur, `.gitignore` içindedir.

## TurkishSMSCollection

| | |
|---|---|
| **Dosya** | `raw/TurkishSMSCollection.csv` |
| **Kaynak** | Yazarın GitHub deposu: https://github.com/onrkrsy/TurkishSMS-Collection (commit `1bf571bf52dbd1f3b1f87110112da64983751f96`). Kaggle'daki kopyası: https://www.kaggle.com/datasets/onurkarasoy/turkish-sms-collection |
| **Atıf** | Karasoy, O., Ballı, S. Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods. *Arab J Sci Eng* (2021). https://doi.org/10.1007/s13369-021-06187-1 |
| **Lisans** | **Belirtilmemiş.** GitHub deposunda lisans dosyası yok, Kaggle sayfasında "Unknown". Depo yalnızca atıf istiyor. Bu yüzden ham veri ve mesaj metinleri depoya konmaz; veri yalnızca bu ders projesinde, atıf verilerek kullanılır. |
| **İndirme tarihi** | 2026-12-10 |
| **Boyut ve özet** | 605.233 bayt, SHA-256 `fe4e9b1e7f4d2a6281a89f864b730e1fc7cd894ed29a816ecbf037b048c7025d` |

### İndirme

Depo kökünden, Git Bash'te:

```bash
mkdir -p services/ml-service/data/raw
curl -sSfL -o services/ml-service/data/raw/TurkishSMSCollection.csv \
  https://raw.githubusercontent.com/onrkrsy/TurkishSMS-Collection/1bf571bf52dbd1f3b1f87110112da64983751f96/TurkishSMSCollection.csv
sha256sum services/ml-service/data/raw/TurkishSMSCollection.csv   # yukarıdaki özetle aynı olmalı
```

Kaggle kopyası aynı dosyadır ama indirmek için Kaggle hesabı gerekir. Sabit commit adresi her indirmede aynı dosyayı verir.

### Biçim

- Ayırıcı `;`, kodlama UTF-8 (cp1254 ile okunamıyor), satır sonu CRLF. Okuma: `pd.read_csv(path, sep=";", encoding="utf-8")`
- Sütunlar: `Message` (metin), `Group` (1 = Spam, 2 = Normal), `GroupText` (`Spam` | `Normal`)

### Gerçek sayılar (`notebooks/01-exploration.ipynb`)

| | Normal | Spam | Toplam |
|---|---|---|---|
| Satır | 2.215 | 2.536 | 4.751 |
| Ortanca uzunluk (karakter) | 37 | 159 | |
| Ortanca uzunluk (kelime) | 6 | 21 | |
| En uzun mesaj (karakter) | 255 | 453 | |
| Türkçe karakter içeren | %72,4 | %13,3 | |

- Boş hücre ya da boş metin yok.
- 11 yinelenen metin var (10'u Spam, 1'i Normal; 9 farklı metin). Aynı metin hiçbir yerde farklı etiketle geçmiyor.
- 2.000 karakter sınırını aşan mesaj yok.

### Spam içindeki dolandırıcılık oranı (K1-05 için)

Spam sınıfından rastgele 100 mesaj (`random_state=42`) `docs/labeling-guide.md` karar ağacıyla okundu: 95 `advertisement`, 2 `fraud`, 3 kararsız. Spam havuzunun neredeyse tamamı gerçek işletme reklamı; dolandırıcılık oranı yaklaşık **%2-5**, yani 2.536 spam mesajından yaklaşık **50-125 fraud** örneği beklenir. Bu sayı modelin fraud sınıfı için yetmez: K1-05'teki en az 150 gerçek dolandırıcılık örneği toplama ve sentetik örnek üretme adımları zorunludur.

**K1-04 sonucu (2026-12-17):** havuzun tamamı etiketlendi, 2.526 mesajın **51'i `fraud`** (%2,0). Ayrıntı: [`reports/labeling-summary.md`](../reports/labeling-summary.md).
