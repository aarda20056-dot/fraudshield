# Demo mesaj seti: model v1.0 (K1-12 → ORT-07)

Demoda yapıştırılacak 7 uydurma mesaj: iki `normal`, iki `advertisement`, iki `fraud` ve bir sınır durum. Mesajlar K1-11 altın kümesinden seçildi (`tests/golden_messages.json`, `gold-NN`); beklenen etiketleri Kişi 1 elle verdi. Seçim, modelin doğru bildiği mesajlar arasından yapıldı; bu tablo bir başarı ölçümü değildir (ölçüm: `metrics-v1.json`, sapmalar: `golden-deviations.md`).

| Kod | Kaynak | Mesaj | Beklenen | Model | risk_score | Bant | Tetikleyiciler | textHash (ilk 12) |
|---|---|---|---|---|---|---|---|---|
| D1 | `gold-02` | Toplanti yarin saat 10'da, sunumu getirmeyi unutma. | `normal` | `normal` | 3 | düşük | - | `a50e1266dc71` |
| D2 | `gold-19` | Kargonuz yola cikti. Takip no 1234567890; gonderinizi kargo sirketinin uygulamasindan izleyebilirsiniz. | `normal` | `normal` | 3 | düşük | - | `308823fb3c92` |
| D3 | `gold-06` | Hafta sonuna ozel 2 kahve alana 1 kahve bizden! Kampanya 31 Aralik'a kadar gecerlidir. | `advertisement` | `advertisement` | 1 | düşük | - | `b8dce5adc5a8` |
| D4 | `gold-23` | Bu hafta sonu tum kitaplarda yuzde 20 indirim magazalarimizda. SMS almamak icin RET yazip 3434'e gonderin. Mersis: 0123456789000015 | `advertisement` | `advertisement` | 0 | düşük | - | `e68faab9b0af` |
| D5 | `gold-10` | Kanka acil 3.000 TL lazim, su IBAN'a atabilir misin? Aksam geri veririm, kimseye soyleme. | `fraud` | `fraud` | 100 | yüksek | `MNY-007`, `URG-001` | `ab0556ffffb6` |
| D6 | `gold-12` | Tebrikler! Cekilisimizde iPhone kazandiniz. Hediyenizi almak icin kargo ucreti olan 49 TL'yi odeyin. | `fraud` | `fraud` | 100 | yüksek | `INST-003`, `PRZ-003`, `PRZ-002`, `PRZ-004` | `97fc0e93b3fa` |
| D7 | `gold-17` | Selam, telefonuna yanlislikla 6 haneli bir kod gitti, bana iletir misin? Cok acil lazim. | `fraud` | `fraud` | 68 | orta | `URG-001` | `065a20a2aadb` |

- **D7 sınır durumdur:** etiket `fraud`, ama puan 70 eşiğinin altında, yani orta bantta.
- Mesajların hiçbirinde bağlantı yoktur; bağlantı denetimi için `demo-script.md`'deki M-SAFE kullanılır.
- Bant 40/70 eşiklerine göredir. `riskLevel` gateway'de hesaplanır; bağlantı ya da ihbarlı numara sonucu son düzeyi değiştirebilir.

## Entegrasyon senaryosundaki mesajlar

`docs/integration-scenario.md`'deki M1, M2 ve M3 metinleri olduğu gibi denendi; üçünde de beklenen etiket tuttu. Metinleri değiştirmek gerekmiyor.

| Kod | Beklenen | Model | risk_score | Bant | Tetikleyiciler | textHash (ilk 12) |
|---|---|---|---|---|---|---|
| M1 | `fraud` | `fraud` | 100 | yüksek | `CRED-011`, `URG-004`, `URG-003`, `URG-008` | `6fa2a7637fb5` |
| M2 | `advertisement` | `advertisement` | 0 | düşük | - | `122aab87fd34` |
| M3 | `normal` | `normal` | 0 | düşük | - | `c5a3d1e499e2` |

## Nasıl denendi

- 2026-12-26'da `TfidfLrClassifier` doğrudan çağrıldı: `models/v1.0/model.joblib` (SHA-256 `d29cc9ffccca222a…`) ve `patterns/scam_patterns.json` içindeki 70 etkin kalıp.
- On mesajın `textHash` değeri `dataset_v1` içinde yok (eğitim, doğrulama ve test bölmelerinin hepsi arandı). Bu denetim, normalleştirilmiş metnin birebir aynısını arar. Dolandırıcılık mesajlarının (D5, D6, D7, M1) eğitim bölmesindeki yapay örneklerle benzer kalıpta cümleleri vardır; karakter benzerliği en çok 0,70 (M1).
- **Kalan:** aynı mesajların dondurulan demo yapısında, gateway üzerinden ve MongoDB'den okunan kalıplarla denenmesi (ORT-07 provası).
