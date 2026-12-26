# SOA raporu §3 için Kişi 1 bölümü: ML servisi ve model (K1-12)

> Bu dosya [`soa-report.md`](soa-report.md) §3'e ("gRPC ile iletişim") girecek bölümün taslağıdır. Raporu Kişi 2 derler; metni yerine koyar ya da bu dosyaya bağlantı verir. Rakamlar model **v1.0** ve `dataset_v1` ile ölçüldü. Mesaj metni alıntılanmaz, örnekler `sample_id` ile anılır.

## 3.x ml-service katmanlarda nerede?

| Katman (hocanın adı) | Bizdeki karşılığı |
|---|---|
| İş hizmeti | `fraudshield.v1.ClassifierService` ve tek işlemi `ClassifyMessage` ([`classifier.proto`](../contracts/proto/classifier.proto)) |
| Bileşen gerçekleme | Python ile yazılmış ml-service: ön işleme, TF-IDF + Logistic Regression modeli, kalıp eşleştirici, risk puanı ([`services/ml-service/app/`](../services/ml-service/app)) |
| Operasyonel bileşenler | Model dosyası (`models/v1.0/model.joblib` + `metadata.json`), ml-service Docker konteyneri, MongoDB'deki `scam_patterns`, `training_samples` ve `model_versions` koleksiyonları |

`POST /messages/analyze` akışında gateway, mesajı kaydetmeden önce `ClassifyMessage`'ı çağırır. Dönen etiket, risk puanı ve tetikleyiciler bağlantı denetimi sonucuyla birleştirilir; risk bandını (düşük, orta, yüksek) gateway hesaplar. ml-service bant üretmez.

## 3.x Veri seti ve etiketleme

- **Temel veri:** TurkishSMSCollection, 4.751 Türkçe SMS (2.215 normal, 2.536 spam) [Karasoy ve Ballı, 2021]. Lisansı belirtilmediği için ham veri depoya konmadı, yalnızca atıfla kullanıldı ([`data/README.md`](../services/ml-service/data/README.md)).
- **Üç sınıfa yeniden etiketleme (K1-04):** Veri setinde yalnızca "spam" ve "normal" var; projede reklam ile dolandırıcılığı ayırmak gerekiyor. 2.526 spam mesajı Kişi 1 ve Kişi 3 elle `normal`, `advertisement` ya da `fraud` olarak etiketledi. Kurallar [`labeling-guide.md`](labeling-guide.md) v2'de.
- **Etiketleyiciler arası uyum:** İki bağımsız ölçüm yapıldı.

| Ölçü | Kalibrasyon (95 mesaj) | Yeniden ölçüm (50 mesaj) |
|---|---|---|
| Yüzde uyum | %81,1 | %92,0 |
| Cohen kappa | 0,067 | −0,026 |
| PABAK | 0,72 | 0,88 |
| Gwet AC1 | 0,79 | 0,92 |

Yüzde uyum yüksek olduğu halde kappa düşük, çünkü mesajların büyük çoğunluğu tek sınıfta (reklam). Bu dengesizlikte kappa, rastlantısal uyumu neredeyse 1 sayar ve sıfıra yaklaşır (kappa paradoksu); PABAK ve AC1 bu etkiyi düzeltir ([`labeling-summary.md`](../services/ml-service/reports/labeling-summary.md)). Kappa hedefi (≥ 0,70) tutmadı; bu bir sınırlılık olarak yazıldı.
- **Gerçek dolandırıcılık örnekleri (K1-05):** Yeniden etiketlemeden yalnızca 51 `fraud` çıktı ve bunların çoğu bahis mesajıydı. Haber ve şikâyet kaynaklarından elle 107 gerçek örnek daha toplandı (kişisel veriler maskelendi, bağlantılar etkisizleştirildi). 67 gerçek banka, kargo ve doğrulama kodu mesajı "zor negatif" olarak eklendi.
- **Sentetik örnekler:** 98 sentetik `fraud` örneği yalnızca eğitim bölmesinde; doğrulama ve test bölmelerinde 0.

| Sınıf | TurkishSMS | Toplanan | Sentetik | Toplam |
|---|---|---|---|---|
| normal | 2.217 | 72 | 0 | 2.289 |
| advertisement | 2.460 | 14 | 0 | 2.474 |
| fraud | 50 | 107 | 98 | 255 |

Bölme %70 / %15 / %15, sınıfa ve kaynağa göre katmanlı; yakın kopyalar aynı bölmede. Doğrulama ve testte 24'er `fraud` örneği var. Dosyanın SHA-256 özeti [`dataset.md`](dataset.md) §9'da.

## 3.x Model

- **Ön işleme:** Türkçe büyük-küçük harf (İ/ı), aksan katlama ve maskeler: `<URL>`, `<SHORT_URL>`, `<IBAN>`, `<PHONE>`, `<AMOUNT>`, `<CODE>`. Böylece model belirli bir numarayı ya da bağlantıyı değil, mesajın biçimini öğrenir.
- **Model:** TF-IDF (kelime 1-2 gram + harf 3-5 gram) ve Logistic Regression (C = 10). Hiperparametreler 12 kombinasyonluk ızgarada doğrulama bölmesinin macro-F1'ine göre seçildi; test bölmesine yalnızca bir kez bakıldı.
- **Neden bu model?** Küçük ve dengesiz bir veri için hızlı eğitilir, tahmin süresi milisaniye düzeyindedir, hangi kelimelerin `fraud` kararını etkilediği okunabilir.

**Test bölmesi (740 mesaj):**

| Sınıf | Kesinlik | Duyarlılık | F1 | Mesaj |
|---|---|---|---|---|
| normal | 0,99 | 0,99 | 0,99 | 345 |
| advertisement | 0,98 | 0,98 | 0,98 | 371 |
| fraud | 0,77 | 0,71 | 0,74 | 24 |

- macro-F1 **0,905** (hedef ≥ 0,85, tuttu). Fraud duyarlılığı **0,71** (hedef ≥ 0,85, tutmadı).
- Karşılaştırma: Kural tabanlı ilk sürüm aynı testte macro-F1 0,63, fraud duyarlılığı 0,08.
- Toplanan gerçek dolandırıcılık mesajlarında duyarlılık 16'da 15; TurkishSMS'ten gelenlerde 8'de 2. Kaçanlar çoğunlukla cinsel ürün ve tanışma tanıtımları; dil olarak reklama çok yakınlar ([`error-analysis.md`](../services/ml-service/reports/error-analysis.md)).
- Karışıklık matrisi: [`confusion-matrix-v1.png`](../services/ml-service/reports/confusion-matrix-v1.png).
- Altın küme: Kişi 1'in etiketlediği, veri setinde olmayan 26 mesajın 23'ünde model aynı etiketi veriyor ([`golden-deviations.md`](../services/ml-service/reports/golden-deviations.md)).

## 3.x Risk puanı ve tetikleyiciler

```
risk_score = min(100, round(100 × P(fraud) + bonus))
bonus      = 20 × min(1, eşleşen kalıpların ağırlık toplamı)
```

- **Kalıplar:** 6 kategoride 70 etkin kalıp; kategoriler aciliyet, bilgi isteme, ödül, kurum taklidi, şüpheli bağlantı, para transferi. Kalıplar MongoDB'deki `scam_patterns` koleksiyonundan okunur; kodları kalıcıdır (ör. `URG-003`).
- **Tetikleyiciler:** Eşleşen her kalıp, metindeki karşılığı (`term`) ve kodu (`pattern_code`) ile yanıtta döner; en çok 8 tane. Ön yüz bu parçaları vurgular.
- **Eşikler (doğrulama bölmesi):**

| Eşik | Yakalanan fraud | Yanlış alarm |
|---|---|---|
| 40 (orta bant) | 19/24 (%79) | 4/716 (%1) |
| 70 (yüksek bant, aile uyarısı) | 18/24 (%75) | 1/716 (%0) |

Kalıp bonusu 33 gerçek banka ve doğrulama kodu mesajının hiçbirine puan eklemiyor ([`risk-thresholds.md`](../services/ml-service/reports/risk-thresholds.md)).

## 3.x Servisin çalışması

- **Açılış:** `MODEL_BACKEND=real` iken servis açılırken modeli dosyadan, etkin kalıpları `scam_patterns`'tan bir kez yükler ve bir deneme tahmini yapar. Tahmin sırasında veritabanına gitmez.
- **Yüklenemezse:** Model dosyası, veritabanı ya da kalıplar yoksa servis açılmaz (çıkış kodu 1). Sessizce sahte kipe geçmez; gateway bu durumda 503 `ML_UNAVAILABLE` döner.
- **Hız:** Docker'da, gateway'in 2 saniyelik süresiyle, 200 sıralı istekte p95 3,8 ms; 20 paralel istekte hata yok.
- **Yeniden eğitim (K1-10):** Yöneticinin onayladığı kullanıcı geri bildirimleri `training_samples`'a eklenir. Yeni sürüm, testte eski sürümden belirgin kötü değilse (macro-F1 ve fraud duyarlılığında en çok 0,01 düşüş) etkin yapılır. Denemede v1.1 bu kuralı geçemedi ve v1.0 etkin kaldı.

## 3.x Kanıtlar

| Kanıt | Dosya |
|---|---|
| Kalıplar yokken servis açılmıyor | [`01-startup-without-patterns.txt`](evidence/grpc/01-startup-without-patterns.txt) |
| Kalıp dosyası ile veritabanı aynı (71 kayıt, 70 etkin) | [`02-check-patterns.txt`](evidence/grpc/02-check-patterns.txt) |
| grpcurl ile 15 demo mesajı ve sunucu logu | [`03-classify-15-demo.txt`](evidence/grpc/03-classify-15-demo.txt), [`04-server-log.txt`](evidence/grpc/04-server-log.txt) |
| grpcurl ile 3 çağrı (normal, reklam, fraud) ve aynı `message_id`'li sunucu logu | [`06-k1-11-three-calls.txt`](evidence/grpc/06-k1-11-three-calls.txt), [`07-k1-11-server-log.txt`](evidence/grpc/07-k1-11-server-log.txt) |
| Gateway üzerinden gerçek modelle çağrı (iki tarafın logu) | [`05-gateway-real-model.txt`](evidence/grpc/05-gateway-real-model.txt) (Kişi 2, K2-10) |

## 3.x Sınırlılıklar

- Veri seti 2021 yayınından geliyor; bugün yaygın olan kargo, HGS ve icra dolandırıcılıkları elle toplanarak eklendi, ama sayıları az.
- Testte yalnızca 24 `fraud` örneği var; bir mesaj duyarlılığı yaklaşık 4 puan değiştirir.
- Eğitimdeki `fraud` örneklerinin yaklaşık yarısı sentetik.
- Mesajların çoğunu tek kişi etiketledi; iki ortak ölçümde kappa düşük çıktı (dengesiz dağılım nedeniyle).
- Model gerçek banka bildirimlerinin bir kısmını hâlâ dolandırıcılık sanıyor ve tanışma tanıtımlarını reklam sanıyor (altın kümedeki 3 sapma).

## Kaynak

- Karasoy, O., Ballı, S. (2021). Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods. *Arabian Journal for Science and Engineering*. https://doi.org/10.1007/s13369-021-06187-1
