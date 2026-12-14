# Kişi 1 — ML ve gRPC

## [K1-01] classifier.proto sözleşmesini yaz, ml-service iskeletini kur

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 1
- **İster:** gRPC ile iletişim
- **Bağımlılık:** ORT-01 (depo iskeleti); Kişi 2 (sözleşme PR incelemesi, 6 katman tablosu); Kişi 4 (veri modeli belgesi); bu kart ORT-02'ye (sözleşme toplantısı) girdi verir

`contracts/proto/classifier.proto` dosyasının tek sahibi sizsiniz: `package fraudshield.v1`, `ClassifierService` içinde tek RPC `ClassifyMessage(ClassifyRequest) returns (ClassifyResponse)`; sağlık kontrolü için ayrı RPC yazılmaz, standart `grpc.health.v1` kullanılır. Yanıt `label` (LABEL_UNSPECIFIED=0, LABEL_NORMAL, LABEL_ADVERTISEMENT, LABEL_FRAUD), `risk_score` (0-100), `probabilities`, `triggers[] {term, category, weight, pattern_code}` ve `model_version` alanlarını taşır; `riskLevel` sözleşmede yoktur, bantları gateway hesaplar. Hocanın 6 katmanında `ClassifierService` "İş hizmeti", onu uygulayan Python modeli ve ml-service kodu "Bileşen gerçekleme", model dosyası ve konteyner "Operasyonel bileşenler" katmanındadır. Aynı kartta `services/ml-service/` klasörü, sanal ortam ve sürümü sabitlenmiş bağımlılıklar hazırlanır. Bu taslak ORT-02'de sözlüğe karşı okunup dondurulur; sonrasında alan numaraları değiştirilmez, yeni ihtiyaçta yalnızca yeni numarayla alan eklenir.

**Yapılacaklar**

- [ ] `contracts/proto/classifier.proto` yaz (proto3): ClassifyRequest {message_id=1, text=2, sender=3, channel=4 (string; değerler `sms | whatsapp | email`)}; ClassifyResponse {label=1, risk_score=2 (int32), probabilities=3 (map<string, double>; anahtarlar normal, advertisement, fraud), triggers=4, model_version=5}; Trigger {term=1, category=2, weight=3, pattern_code=4}; enum Label {LABEL_UNSPECIFIED=0, LABEL_NORMAL=1, LABEL_ADVERTISEMENT=2, LABEL_FRAUD=3}
- [ ] Hata kodlarını ve sınırları sözleşmeye yaz: boş metin → INVALID_ARGUMENT, model ya da kalıplar yüklenmedi → UNAVAILABLE, beklenmeyen hata → INTERNAL; gateway UNAVAILABLE durumunu 503 `ML_UNAVAILABLE` koduna çevirir; istemci deadline'ı 2 sn; 2.000 karakterden uzun metin serviste kırpılır
- [ ] Gateway istemcisinin kullanacağı `@grpc/proto-loader` ayarlarını sözleşmeye yaz (`keepCase: true`, `enums: String`); etiketi küçük harfe (`normal | advertisement | fraud`) gateway çevirir, LABEL_UNSPECIFIED hiçbir yanıtta dönmez; `channel` değerini gateway doğrular, ml-service sınıflandırmada kullanmaz
- [ ] `services/ml-service/` klasör yapısını kur: `app/server.py`, `app/classifier/`, `training/`, `scripts/`, `patterns/`, `notebooks/`, `tests/`, `reports/`, `gen/`; `data/` ve `models/` .gitignore içinde
- [ ] `services/ml-service/scripts/gen_proto.sh`: `python -m grpc_tools.protoc -I contracts/proto --python_out=services/ml-service/gen --grpc_python_out=services/ml-service/gen contracts/proto/classifier.proto`; üretilen dosyalar git'e girmez, `gen/` PYTHONPATH'e eklenir (üretilen `classifier_pb2_grpc.py` mutlak içe aktarma yapar)
- [ ] `requirements.txt` (grpcio, grpcio-tools, grpcio-health-checking, grpcio-reflection, scikit-learn, pandas, joblib, pymongo) ve `requirements-dev.txt` (pytest, pytest-cov, matplotlib, jupyter) dosyalarını sürüm sabitleyerek yaz
- [ ] `docs/grpc-contract.md` yaz: her alanın anlamı, bir örnek istek ve yanıt, hata kodları tablosu, deadline ve metin sınırı, alan numarası değiştirmeme kuralı, `riskLevel` hesabının gateway'de olduğu notu
- [ ] Kişi 4'ün veri modeli belgesine girdi ver: `scam_patterns {code, categorySlug, type, pattern, weight, isActive}`, `training_samples` ve `model_versions` alan listeleri ve indeks ihtiyaçları (`textHash` benzersiz, `version` benzersiz, tek `isActive: true`); `ml_service` DB kullanıcısının yetkileri (training_samples, model_versions yaz; user_feedback oku/güncelle; scam_patterns oku); veritabanı adı `fraudshield`
- [ ] Kişi 2'nin 6 katman tablosuna ml-service girdisini ver: `ClassifierService` (gRPC) → 3. İş hizmeti; Python modeli ve ml-service kodu → 5. Bileşen gerçekleme; `model.joblib`, ml-service konteyneri ve MongoDB → 6. Operasyonel bileşenler; ORT-02'de gRPC satırını sen açıkla

**Teslim ölçütü:** `contracts/proto/classifier.proto` ana dalda, ortak sözlükteki (DECISIONS.md §2 ve §13.3) adlarla birebir aynı, `channel` değerleri `sms | whatsapp | email` olarak belgelenmiş ve Kişi 2 tarafından PR'da onaylanmış; `gen_proto.sh` temiz bir kopyada hatasız çalışıp `classifier_pb2.py` ve `classifier_pb2_grpc.py` üretiyor; `pip install -r requirements.txt` temiz sanal ortamda hatasız; `docs/grpc-contract.md` 1 örnek istek/yanıt, hata kodları tablosu, 2 sn deadline ve 2.000 karakter sınırını içeriyor; 6 katman girdisi hocanın katman adlarıyla Kişi 2'ye verilmiş.

## [K1-02] Veri setini indir ve incele; labeling-guide.md v1'i yaz

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 1
- **İster:** Destek
- **Bağımlılık:** K1-01; Kişi 3 (kılavuz gözden geçirme)

TurkishSMSCollection veri setini Kaggle'dan indirip (veri seti adresi ve lisansı doğrulanacak) `notebooks/01-exploration.ipynb` ile inceleyin: satır sayısı (≈4.750; spam ≈2.500, doğrulanacak), sütun adları ve ayırıcı, kodlama (UTF-8 mi cp1254 mü), yinelenen mesajlar, mesaj uzunlukları. Ardından `docs/labeling-guide.md` v1'i yazın: `normal`, `advertisement`, `fraud` sınıflarının tanımı, üç soruluk karar ağacı, sınıf başına örnekler ve sınır durum kuralları. Bu kılavuz K1-04'te Kişi 1 ve Kişi 3'ün kullanacağı tek kaynaktır; başka kimse etiketleme yapmaz. Lisans netleşmeden ham veri depoya konmaz: `data/raw/` .gitignore içinde kalır, indirme adımı README'de yazar.

**Yapılacaklar**

- [ ] Veri setini indir, `services/ml-service/data/raw/` altına koy; `data/README.md` içine kaynak, atıf (Karasoy ve Ballı; künye doğrulanacak), lisans (doğrulanacak) ve indirme tarihini yaz
- [ ] pandas ile oku (`sep` ve `encoding` seçeneklerini deneyerek); sınıf dağılımı, boş ve yinelenen satır sayısı, karakter/kelime uzunluğu histogramı çıkar
- [ ] Spam sınıfından rastgele 100 mesaj oku, kabaca kaçının `fraud` olduğunu say; beklenen oranı K1-05'teki toplama hedefi için not et
- [ ] Kılavuza sınıf tanımlarını yaz: `normal` (kişisel ve işlemsel mesajlar, gerçek doğrulama kodları dahil), `advertisement` (gerçek bir işletmenin ticari tanıtımı), `fraud` (aldatarak para, kişisel veri, şifre/kod ya da tıklama elde etmeye çalışan mesaj)
- [ ] Karar ağacını yaz: (1) kurum taklidi, aldatma ya da şifre/kod/para talebi var mı → `fraud`; (2) ticari tanıtım mı → `advertisement`; (3) hiçbiri → `normal`
- [ ] En az 5 sınır durum için tek cümlelik kural koy: yasa dışı bahis tanıtımı, gerçek banka kampanyası ile sahte banka mesajı ayrımı, 'tıkla kazan' çekilişleri, kredi/borç kapatma teklifleri, bağlantı içeren ama zararsız görünen mesajlar
- [ ] Sınıf başına en az 4 gerçek örnek ekle; etiketleme dosyasının sütunlarını (sample_id, text, label) ve emin olunamayan satırda `label` hücresinin boş bırakılacağını yaz
- [ ] Kılavuzu Kişi 3 ile 20 dakikada gözden geçir, itirazları işle ve v1 olarak dondur (sürüm numarası dosyanın başında)

**Teslim ölçütü:** Keşif defteri baştan sona hatasız çalışıyor ve `data/README.md` içinde gerçek satır/sınıf sayıları yazılı; `docs/labeling-guide.md` v1 en az 12 örnek ve 5 sınır durum kuralı içeriyor, etiket değerleri yalnızca normal, advertisement, fraud; Kişi 3 kılavuzu PR'da onaylamış.

## [K1-03] Kural tabanlı sahte sınıflandırıcıyla gRPC sunucusunu ayağa kaldır

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 1
- **İster:** gRPC ile iletişim
- **Bağımlılık:** K1-01

Gerçek modeli beklemeden servisi çalışır hale getirin: `app/server.py` içinde `ClassifyMessage` uygulaması, `grpcio-health-checking` ile standart `grpc.health.v1` (SERVING) ve grpcurl için `grpcio-reflection`. Sınıflandırma `BaseClassifier.predict(text) -> Prediction` arayüzünün arkasında durur; `MODEL_BACKEND=stub` iken `RuleBasedClassifier` yerel kalıp dosyasını (`services/ml-service/patterns/scam_patterns.json`, ilk sürüm) kullanır ve `model_version` olarak `stub-0.1` döner. Aynı kalıp dosyası bu aşamada Kişi 4'e verilir ki `scam_patterns` seed'i sizin listenizden çıksın; tetikleyiciler şimdiden `pattern_code` taşır. Bu kartın teslimi gateway'e dayanmaz, yalnızca grpcurl ve health çağrılarıyla doğrulanır. Sunucu `0.0.0.0:50051` adresine bağlanmalı ve SIGTERM gelince `server.stop(grace=5)` çağırmalıdır.

**Yapılacaklar**

- [ ] `BaseClassifier` arayüzünü ve `Prediction` veri sınıfını yaz (label, probabilities, risk_score, triggers, model_version); `riskLevel` alanı yok
- [ ] `patterns/scam_patterns.json` ilk sürümünü yaz: her kayıt {code, categorySlug, type: keyword | regex, pattern, weight, isActive}; 6 kategoride (`categorySlug`: urgency, credential-request, prize-reward, institution-impersonation, suspicious-link, money-transfer) en az 20 kalıp (ör. code `URG-001`); dosyayı ve altı kategori değerini seed girdisi olarak Kişi 4'e ver
- [ ] `RuleBasedClassifier` yaz: kalıp dosyasını yükle, eşleşmelere göre sabit olasılık ve risk_score üret, her eşleşmeyi {term, category, weight, pattern_code} tetikleyicisi olarak döndür (`category` = kalıbın `categorySlug` değeri)
- [ ] `app/server.py`: servis kaydı, health, reflection, SIGTERM ile düzgün kapanma; `GRPC_PORT` ve `MODEL_BACKEND` (real | stub) ortam değişkenlerinden okuma; bilinmeyen `MODEL_BACKEND` değerinde servis açılmaz
- [ ] Girdi doğrulama: boş ya da yalnız boşluk olan metin → INVALID_ARGUMENT; 2.000 karakterden uzun metin kırpılır (sınır `docs/grpc-contract.md` içinde yazılı)
- [ ] Günlükleme: her çağrıda message_id, channel, label, risk_score, model_version ve süre (ms) tek satır JSON olarak yazılsın; mesaj metni günlüğe yazılmasın (kişisel veri)
- [ ] Dockerfile (`python:3.11-slim`, önce requirements katmanı, stub'lar derlemede üretilir, kök olmayan kullanıcı, EXPOSE 50051), `.dockerignore` ve health çağırıp çıkış kodu dönen `app/healthcheck.py` yaz
- [ ] docker-compose.yml'nin sahibi Kişi 2 olduğu için ml-service tanımını (port 50051, `GRPC_PORT`, `MODEL_BACKEND`, healthcheck olarak `app/healthcheck.py`) ekleyen PR'ı aç; `MODEL_BACKEND` aynı değerle gateway'e de verilir; kendi doğrulamanı `docker run` ile yap
- [ ] grpcurl ile `fraudshield.v1.ClassifierService/ClassifyMessage` (`channel: sms`) ve `grpc.health.v1.Health/Check` çağrılarını dene; çalışan komutları ve örnek çıktıyı README'ye yaz, Kişi 2'ye istemciyi bağlayabileceğini haber ver

**Teslim ölçütü:** `docker build` ve `docker run -p 50051:50051 -e MODEL_BACKEND=stub` sonrası `grpcurl -plaintext localhost:50051 grpc.health.v1.Health/Check` SERVING dönüyor; grpcurl ile gönderilen 3 örnek mesajda (normal, advertisement, fraud) label, risk_score, probabilities ve model_version dolu, fraud örneğinde en az 1 tetikleyicide `pattern_code` var; boş metin INVALID_ARGUMENT dönüyor; `services/ml-service/patterns/scam_patterns.json` ilk sürümü (en az 20 kalıp, altı alanın tamamı dolu) depoda; komutlar ve çıktılar README'de. Gateway bağlantısı bu kartın ölçütü değildir.

## [K1-04] Spam mesajlarını Kişi 3 ile advertisement/fraud olarak etiketle

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 1
- **İster:** Destek
- **Bağımlılık:** K1-02; Kişi 3 (kendi payı ≈1.200 mesaj ve 100 kalibrasyon mesajı)

Veri etiketleme projede tek iştir: kılavuz, bölüştürme ve kappa hesabı bu karttadır, Kişi 3'ün kartı yalnızca kendi payını izler ve bu karta bağlıdır; diğer ekip üyeleri etiketlemez. ≈2.500 spam mesajlık havuzun (veri setindeki gerçek sayı doğrulanacak) içinden sabit tohumla 100 kalibrasyon mesajı ayrılır ve ikiniz de bağımsız etiketlersiniz; kalan ≈2.400 mesaj ikiye bölünür, kişi başı yük ≈1.200 + ortak 100 kalibrasyon mesajıdır. Kalibrasyon kümesinde Cohen kappa (`sklearn.metrics.cohen_kappa_score`) en az 0,70 olmalıdır; altında kalırsa kılavuza kural eklenip uyuşmayan mesajlar yeniden etiketlenir. Etiket değerleri `normal | advertisement | fraud`, dosya sütunları sample_id, text, label; her biriniz ayrı dosyada çalışır ki diğerinin etiketini görmesin.

**Yapılacaklar**

- [ ] `training/split_for_labeling.py`: spam havuzunu `random_state=42` ile karıştır; havuzun içinden 100 kalibrasyon mesajı ayır (her etiketleyiciye ayrı dosya: `calibration_k1.csv`, `calibration_k3.csv`), kalanı iki eşit parçaya böl (`part_k1.csv`, `part_k3.csv`; her biri ≈1.200); her satıra kalıcı `sample_id` ver
- [ ] Etiketleme dosyalarını hazırla (sütunlar sample_id, text, label; `label` için açılır liste yerine `training/labeling_tool.html` etiketleme ekranı: normal, advertisement, fraud ve boş; Kişi 3 kabul etti, #135); teslim klasörü `services/ml-service/data/labeling/`, kalibrasyon dosyaları kişiye göre ayrı (`calibration_k1.csv`, `calibration_k3.csv`); veri seti lisansı (doğrulanacak) izin verene kadar bu klasör git'e girmez, dosyalar ekip içi paylaşımla aktarılır; kalibrasyon ve ana tur için iki ara tarih koy
- [ ] Kalibrasyon turu: 100 ortak mesajı Kişi 3 ile birbirinizden bağımsız, `docs/labeling-guide.md` v1'e göre etiketleyin
- [ ] `training/agreement.py`: iki etiketleyici arasında Cohen kappa ve 3x3 uyuşmazlık matrisini hesapla; hedef ≥ 0,70
- [ ] Uyuşmayan kalibrasyon mesajlarını Kişi 3 ile 30 dakikalık oturumda konuş, nihai etiketi birlikte belirle; en çok karışan durumlar için kılavuza kural ekleyip v2 yap; kappa < 0,70 ise uyuşmayanları yeniden etiketleyip tekrar ölç
- [ ] Ana tur: kendi parçanı (≈1.200 mesaj) etiketle, Kişi 3 kendi parçasını (≈1.200 mesaj) etiketler; iş son güne yığılmasın diye yarı yol tarihinde ilerlemeyi karşılaştırın
- [ ] `label` hücresi boş bırakılan (emin olunamayan) satırları toplayıp Kişi 3 ile tek oturumda karara bağla; çıkan yeni kuralları kılavuza ekle
- [ ] Biçim denetimi yap (boş ve geçersiz etiket sayısı 0), sonra hepsini `data/labeled/spam_relabeled.csv` içinde birleştir (sample_id, text, label); kimin etiketlediği ayrı `labelers.csv` (sample_id, labeler) dosyasında tutulur
- [ ] Sınıf dağılımını ve kappa değerini `reports/labeling-summary.md` içine yaz; fraud sayısına göre K1-05'teki toplama hedefini güncelle

**Teslim ölçütü:** Spam havuzunun tamamı (≈2.500: 100 kalibrasyon + 2 × ≈1.200) `normal | advertisement | fraud` değerlerinden biriyle etiketli ve `data/labeled/spam_relabeled.csv` içinde birleşik (boş `label` sayısı 0); 100 kalibrasyon mesajının Cohen kappa değeri `reports/labeling-summary.md` içinde ve ≥ 0,70 (ilk ölçüm düşükse yeniden etiketleme sonrası değer ve alınan önlem yazılı); kılavuz v2 ve sınıf dağılım tablosu depoda.

## [K1-05] Gerçek fraud örnekleri topla, sentetik çoğalt, dataset_v1'i dondur

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 1
- **İster:** Destek
- **Bağımlılık:** K1-02, K1-04

`fraud` sınıfını güçlendirmek için haberlerde, banka/operatör/kamu kurumu uyarılarında ve şikâyet sitelerinde alıntılanan gerçek dolandırıcılık SMS metinlerini elle toplayın; toplu kazıma yapmayın (sitelerin kullanım koşulları doğrulanacak) ve her örneğin kaynak adresini kaydedin. `training/synth.py` ile şablon + boşluk doldurma yöntemiyle sentetik örnek üretip elle eleyin. Hepsini K1-04 çıktısı ve normal sınıfla birleştirerek `data/processed/dataset_v1.csv` olarak dondurun; eğitim/doğrulama/test bölmeleri bu dosyada sabitlenir. Sentetik örnekler test bölmesine girmez ve aynı şablondan türeyenler aynı bölmede kalır. Telefon, ad, IBAN ve TC kimlik numarası maskelenir (KVKK), oltalama bağlantıları `hxxp` biçiminde etkisizleştirilir.

**Yapılacaklar**

- [ ] Senaryo listesi çıkar ve tür başına hedef adet belirle: sahte kargo, banka hesabı bloke/şifre güncelleme, e-Devlet/vergi iadesi, geçiş ücreti borcu, icra tehdidi, çekiliş/hediye, 'şu IBAN'a para at', ek gelir/iş ilanı, yatırım/kripto, sahte burs/yardım
- [ ] Gerçek örnekleri `data/collected/fraud_real.csv` içinde kendin topla (sütunlar sample_id, text, label, source, url); kişisel verileri maskele ve bağlantı etkisizleştirme kuralını `docs/dataset.md` içine yaz
- [ ] `training/synth.py`: şablonlar ve boşluk sözlükleri (kurum adı, tutar, bağlantı, aciliyet ifadesi); Türkçe karaktersiz yazım, büyük harf ve yazım hatası çeşitlemeleri; her çıktıda `template` sütunu dolu ve `source` değeri `synthetic`
- [ ] Sentetik örnekleri elle ele: gerçekçi olmayanları at; sentetik payını fraud eğitim örneklerinin en fazla yarısıyla sınırla
- [ ] Zor negatif örnekler ekle: gerçek banka bilgilendirmesi, gerçek kargo bildirimi, gerçek doğrulama kodu (yoksa model 'banka' ya da 'kargo' gören her mesaja fraud der)
- [ ] Tüm kaynakları birleştir (`source`: turkish_sms | collected | synthetic); normalize edilmiş metnin SHA-256 özetiyle yinelenenleri ayıkla
- [ ] Böl: `split` = train | val | test (%70 / %15 / %15), sınıfa göre katmanlı; aynı `template` ve yakın kopyalar aynı bölmede, test bölmesinde yalnızca gerçek mesajlar
- [ ] `dataset_v1.csv` (sütunlar sample_id, text, label, source, split, template, url) ve `docs/dataset.md` yaz: sınıf x kaynak tablosu, bölme büyüklükleri, dosyanın SHA-256 özeti

**Teslim ölçütü:** `dataset_v1.csv` dondurulmuş ve SHA-256 özeti `docs/dataset.md` içinde kayıtlı; `label` sütununda yalnızca normal, advertisement, fraud değerleri var; fraud sınıfında en az 150 gerçek (source ≠ synthetic) örnek var; test bölmesindeki sentetik örnek sayısı 0 (betik çıktısıyla gösterilmiş); sınıf x kaynak tablosu belgede.

## [K1-06] Türkçe ön işleme ve TF-IDF + Logistic Regression modelini eğit, ölç

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 1
- **İster:** Destek
- **Bağımlılık:** K1-05

`app/classifier/preprocess.py` içinde tek bir `normalize(text)` fonksiyonu yazın ve hem eğitimde hem serviste aynısını kullanın: Unicode NFKC, Türkçeye uygun küçük harf (önce `İ→i` ve `I→ı`, sonra `lower()`), bağlantı/telefon/IBAN/tutar/kod değerlerinin `<URL>`, `<PHONE>`, `<IBAN>`, `<AMOUNT>`, `<CODE>` belirteçleriyle değiştirilmesi ve Türkçe karakterlerin ASCII'ye katlanması. Model `training/train.py` içinde scikit-learn `Pipeline` olarak kurulur: kelime 1-2 gram ve `char_wb` 3-5 gram `TfidfVectorizer` birleşimi, ardından `LogisticRegression(class_weight='balanced', max_iter=1000)`. Değerlendirme test bölmesinde sınıf bazlı precision/recall/F1, karışıklık matrisi ve macro-F1 ile yapılır; en önemli ölçüt `fraud` sınıfının recall değeridir. Hiperparametre seçerken test bölmesine bakılmaz, doğrulama bölmesi kullanılır. Bu kod 6 katmanda "Bileşen gerçekleme", ürettiği `model.joblib` dosyası "Operasyonel bileşenler" katmanındadır.

**Yapılacaklar**

- [ ] `normalize()` fonksiyonunu ve birim testlerini yaz: İ/I dönüşümü, ASCII katlama, URL/PHONE/IBAN/AMOUNT/CODE maskeleme, çoklu boşluk ve emoji
- [ ] Kısaltılmış bağlantılar için ayrı belirteç ekle (`<SHORT_URL>`: bit.ly, tinyurl, t.co vb.); bu bilgi tek bir `<URL>` belirtecinde kaybolmasın
- [ ] `training/train.py`: `dataset_v1.csv` oku, Pipeline kur, `--seed` ve `--out models/<version>/` parametrelerini destekle
- [ ] Küçük bir ızgara dene (C: 0.1, 1, 10; n-gram aralıkları); seçimi doğrulama bölmesindeki macro-F1'e göre yap
- [ ] Test bölmesinde sınıf bazlı tablo ve karışıklık matrisi üret; `reports/metrics-v1.json` ve `reports/confusion-matrix-v1.png` olarak kaydet
- [ ] Kaynak bazlı kırılım çıkar (yalnız gerçek fraud örneklerindeki recall ayrıca raporlansın) ve karşılaştırma tabanı olarak K1-03'teki `RuleBasedClassifier` sonuçlarını aynı test bölmesinde ölç
- [ ] Hata analizi: yanlış sınıflanan 30 mesajı oku; etiket hatası mı model hatası mı ayır, bulguları `reports/error-analysis.md` içine yaz
- [ ] Modeli kaydet: `model.joblib` ve camelCase alanlı `metadata.json` (version, algorithm, hyperparams, datasetVersion, datasetHash, classCounts, metrics, sklearnVersion, trainedAt)

**Teslim ölçütü:** `python -m training.train` tek komutla `model.joblib`, `metadata.json` ve metrik dosyalarını üretiyor; sınıf bazlı precision/recall/F1 tablosu ve karışıklık matrisi görseli depoda; hedef macro-F1 ≥ 0,85 ve fraud recall ≥ 0,85, ulaşılamadıysa nedeni `reports/error-analysis.md` içinde yazılı; `normalize()` testlerinin tamamı geçiyor.

## [K1-07] Risk skoru, tetikleyiciler ve scam_patterns kalıp listesini üret

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 1
- **İster:** NoSQL 2: En az 20 koleksiyon
- **Bağımlılık:** K1-03, K1-06; Kişi 4 (scam_categories içinde altı kategori, scam_patterns seed'i)

`app/classifier/risk.py` yalnızca `risk_score` (0-100 tam sayı) üretir: `min(100, round(100 * P(fraud) + bonus))`, bonus eşleşen kalıpların ağırlığından gelir ve en çok +20'dir; `riskLevel` bu serviste hesaplanmaz, bantlar gateway'de `settings` eşiklerinden (`risk.mediumThreshold` 40, `risk.highThreshold` 70) çıkar. Bağlantı sonucu ve ihbar edilmiş numara bu skora katılmaz: link verdict `malicious` olduğunda riskScore'u en az `risk.highThreshold` değerine (varsayılan 70; eşik değişirse taban da değişir) çeken gateway'dir. Tetikleyiciler kalıp eşleşmelerinden üretilir ve her biri `{term, category, weight, pattern_code}` taşır: `term` orijinal metindeki eşleşen parçadır (ön yüz vurgulamayı bu değeri metinde arayarak yapar), `category` kalıbın `categorySlug` değeridir, `pattern_code` kalıbın `code` değeridir. Kalıp listesinin sahibi sizsiniz: son sürümü `services/ml-service/patterns/scam_patterns.json` olarak dışa aktarıp Kişi 4'e verirsiniz, `scam_patterns` seed'i bu dosyadan üretilir ve gateway `pattern_code` → `matchedPatternIds` eşlemesini bu kodlarla yapar. Logistic Regression katsayıları kullanıcıya doğrudan gösterilmez, eksik kalıpları bulmak için kullanılır.

**Yapılacaklar**

- [ ] Kalıp listesini genişlet: K1-03'teki altı `categorySlug` değeri (urgency, credential-request, prize-reward, institution-impersonation, suspicious-link, money-transfer) değişmez; kategori başına 8-15 kalıp, normalize biçimde yazılmış (ör. 'sifre', 'onay kodu', 'hesabiniz bloke')
- [ ] Her kalıba kalıcı ve benzersiz `code` ver (ör. `URG-001`); yayımlanan kod sonradan değiştirilmez, kaldırılacak kalıp silinmez, `isActive: false` yapılır
- [ ] `scripts/export_patterns.py`: listeyi doğrula (benzersiz code, derlenebilir regex, altı `categorySlug` değerinden biri) ve `services/ml-service/patterns/scam_patterns.json` olarak dışa aktar {code, categorySlug, type, pattern, weight, isActive}; dosyayı seed girdisi olarak Kişi 4'e teslim et
- [ ] `app/classifier/patterns.py`: kalıp listesini bellekte derleyen `PatternMatcher`; eşleşme normalize metinde aranır, `term` olarak orijinal metindeki karşılığı döner
- [ ] `risk.py`: skor formülünü yaz; bant fonksiyonu yazma (riskLevel ve 0-39 / 40-69 / 70-100 bantları gateway'in işi)
- [ ] `explain.py`: eşleşmeleri ağırlığa göre sırala, en çok 8 tetikleyici döndür; LR'de fraud için en yüksek katkılı 20 kelime/ikiliyi listele, kalıp listesinde karşılığı olmayanları yeni kalıp adayı olarak değerlendir
- [ ] Doğrulama bölmesinde sınıf başına risk_score dağılımını çiz; `settings` varsayılanları olan 40 (`risk.mediumThreshold`) ve 70 (`risk.highThreshold`) eşiklerinde yakalanan fraud oranı ve yanlış alarm oranını `reports/risk-thresholds.md` içine yaz, tabloyu Kişi 2 ve Kişi 4'e ilet
- [ ] Bonusun normal mesajları yukarı itmediğini kontrol et: gerçek doğrulama kodu ve banka bilgilendirme mesajlarında risk_score 70'in altında kalmalı
- [ ] Birim testleri: 10 örnek mesaj için beklenen risk_score aralığı ve en az bir beklenen `pattern_code`; `predict()` çıktısına bağla ve formülü `docs/grpc-contract.md` içine ekle

**Teslim ölçütü:** `predict()` her mesaj için 0-100 arası tam sayı `risk_score` döndürüyor ve `riskLevel` üretmiyor; doğrulama bölmesindeki fraud tahminlerinin en az %90'ında en az 1 tetikleyici var ve dönen her tetikleyicide `pattern_code` dolu; `services/ml-service/patterns/scam_patterns.json` (en az 50 kalıp, kodlar benzersiz, her kayıtta code, categorySlug, type, pattern, weight, isActive) `export_patterns.py` doğrulamasından geçmiş ve Kişi 4'e teslim edilmiş; 10 örneklik birim testi geçiyor; 40 ve 70 eşikleri için tablo `reports/` altında.

## [K1-08] Gerçek modeli servise bağla, kalıpları scam_patterns'tan yükle

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 1
- **İster:** gRPC ile iletişim
- **Bağımlılık:** K1-03, K1-06, K1-07; Kişi 4 (scam_patterns seed'i, ml_service DB kullanıcısı); Kişi 2 (gateway gRPC istemcisi, docker-compose); ORT-04 (entegrasyon günü; son alt adım orada yapılır)

`TfidfLrClassifier(BaseClassifier)` sınıfını yazın: `MODEL_BACKEND=real` iken `models/<MODEL_VERSION>/model.joblib` dosyasını ve `fraudshield` veritabanındaki `scam_patterns` koleksiyonundan `isActive: true` kalıpları servis açılırken bir kez yükler (`ml_service` DB kullanıcısı, `MONGO_URI`). Model ya da kalıplar yüklenemezse health NOT_SERVING olur ve çağrılara UNAVAILABLE dönülür; sessizce `stub` kipine düşülmez. Açılıştan sonra tahmin yolu MongoDB'ye gitmez, kalıplar bellekte tutulur. İlk gerçek gRPC çağrı kanıtı (grpcurl çıktısı + sunucu logu) bu kartta alınır ve `docs/evidence/grpc/` altına konur. Aşama 3'ün sonundaki entegrasyon gününde (ORT-04) Kişi 2 ile gerçek akış denenir: gateway → `ClassifyMessage` → `analysis_results` kaydı; ML servisi kapalıyken gateway 503 `ML_UNAVAILABLE` döner.

**Yapılacaklar**

- [ ] `TfidfLrClassifier` yaz: modeli yükle, `normalize` → tahmin → risk_score → tetikleyiciler zincirini kur; model her istekte yeniden yüklenmez
- [ ] `app/pattern_store.py`: açılışta pymongo ile `scam_patterns` içinden `isActive: true` kalıpları oku (code, categorySlug, type, pattern, weight) ve `PatternMatcher`'a ver; kalıp sayısını açılış loguna yaz; sıfır kalıp ya da bağlantı hatası → NOT_SERVING
- [ ] Yapılandırmayı ortam değişkenlerinden oku: `MODEL_BACKEND` (real | stub), `MODEL_DIR`, `MODEL_VERSION`, `GRPC_PORT`, `MONGO_URI` (`ml_service` kullanıcısı, veritabanı `fraudshield`); compose tanımına bu değişkenleri ve model birimini (volume) ekleyen PR'ı aç, onay Kişi 2'de; aynı değişkenleri ORT-01'deki `.env.example` dosyasına da PR ile ekle
- [ ] Açılışta bir ısınma tahmini çalıştır, health ancak ondan sonra SERVING olsun; açılış logunda etkin `MODEL_BACKEND` ve `model_version` görünsün; gateway `/health` çıktısındaki `modes.modelBackend` gateway'e compose'ta verilen `MODEL_BACKEND` değerinden geldiği için iki serviste aynı değerin tanımlı olduğunu kontrol et
- [ ] Hata eşlemesi: INVALID_ARGUMENT, UNAVAILABLE, INTERNAL; yığın izi istemciye sızmaz, yalnız loga yazılır
- [ ] `scripts/check_patterns.py`: `services/ml-service/patterns/scam_patterns.json` içindeki kodlarla koleksiyondaki `code` değerlerini karşılaştır; fark varsa Kişi 4'e bildir ve seed yenilensin
- [ ] grpcurl ile gerçek modelden 15 demo mesajının yanıtını al; sonuç tablosunu `reports/demo-messages-v1.md` içine yaz; grpcurl çıktısını ve aynı `message_id` değerlerini gösteren sunucu logunu `docs/evidence/grpc/` altına koy
- [ ] Gecikme ve eşzamanlılık: `tests/bench.py` ile 200 istek, p50 ve p95 README'ye; 20 paralel istek hatasız; p95 2 sn'lik gateway deadline'ının altında
- [ ] ORT-04 (entegrasyon günü, Aşama 3 sonu) Kişi 2 ile: gateway üzerinden 5 mesaj gönder; `modelVersion` ve tetikleyicilerin geldiğini, `steps` içinde `classify` adımının süresinin göründüğünü, `matchedPatternIds` alanının dolduğunu ve servis durdurulunca 503 `ML_UNAVAILABLE` döndüğünü birlikte doğrula

**Teslim ölçütü:** `MODEL_BACKEND=real` ile açılan serviste açılış logu `scam_patterns` koleksiyonundan yüklenen kalıp sayısını (> 0) ve `model_version` değerini gösteriyor; grpcurl ile 15 demo mesajının yanıtı alınmış ve her tetikleyicideki `pattern_code` koleksiyondaki bir `code` ile eşleşiyor; grpcurl çıktısı + sunucu logu `docs/evidence/grpc/` altında; model dosyası ya da MongoDB yokken health NOT_SERVING; p95 ölçülmüş ve 2 sn'nin altında; ORT-04'te gateway üzerinden 5 mesaj gerçek modelle sınıflanmış.

## [K1-09] training_samples ve model_versions aktarım betiğini yaz

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 1
- **İster:** NoSQL 5: CRUD
- **Bağımlılık:** K1-05, K1-06; Kişi 4 (training_samples ve model_versions şema/indeksleri, ml_service DB kullanıcısı)

`training_samples` ve `model_versions` koleksiyonlarına veri aktarmanın tek sahibi sizsiniz; Kişi 4'ün seed betiği bu koleksiyonlara belge yazmaz, yalnız şema ve indeksleri tanımlar. `training/export_to_mongo.py` pymongo ile, `ml_service` DB kullanıcısıyla ve `fraudshield` veritabanına yazar; alan adları camelCase'tir. `training_samples` belgesi: sampleId, text, label (`normal | advertisement | fraud`), source (turkish_sms | collected | synthetic | feedback), sourceUrl, templateId, split, datasetVersion, textHash, createdAt (geri bildirim örneklerinde ayrıca feedbackId). `model_versions` belgesi: version, algorithm, hyperparams (gömülü), datasetVersion, datasetHash, classCounts, metrics (gömülü: macroF1, perClass[], confusionMatrix), isActive, trainedAt. Aktarım yinelenebilir olmalı (`bulk_write` içinde `UpdateOne(..., upsert=True)`, anahtar `textHash`) ve aynı anda yalnızca bir sürüm `isActive: true` olmalıdır.

**Yapılacaklar**

- [ ] Kişi 4'ün oluşturduğu `$jsonSchema` kurallarını ve indeksleri mongosh ile oku, aktarım alanlarıyla karşılaştır (`textHash` benzersiz, `label` + `split` bileşik, `version` benzersiz, `isActive: true` için kısmi benzersiz indeks); eksik ya da farklı olanı Kişi 4'e bildir; şema ve indeks Kişi 4'te, veri sende
- [ ] `export_to_mongo.py --samples data/processed/dataset_v1.csv`: CSV sütunlarını camelCase alanlara çevir (sample_id → sampleId, template → templateId, url → sourceUrl), `textHash` = normalize edilmiş metnin SHA-256 özeti; toplu upsert
- [ ] `export_to_mongo.py --model models/<version>/metadata.json`: model kaydını `hyperparams` ve `metrics` gömülü belgeleriyle `model_versions` koleksiyonuna yaz
- [ ] `--activate <version>` seçeneği: eski aktif sürümü `isActive: false`, yenisini `isActive: true` yap; kısmi benzersiz indeks ihlalini yakalayıp anlaşılır hata ver
- [ ] Bağlantıyı `MONGO_URI` ortam değişkeninden oku (veritabanı `fraudshield`), koda gömme; betik yalnız `training_samples` ve `model_versions` koleksiyonlarına yazar (`ml_service` kullanıcısının izinsiz bir koleksiyonda reddedildiği deneme, dar yetkiler Aşama 4'te geldikten sonra K1-10'da yapılır)
- [ ] Sayıları doğrula: CSV satır sayısı = `training_samples` belge sayısı; `$group` ile alınan sınıf x kaynak dağılımı `docs/dataset.md` tablosuyla aynı
- [ ] Güncelleme ve silme yolları: `--fix-label <sampleId> <label>` ve `--delete <sampleId>`; dört işlemin (ekle, oku, güncelle, sil) mongosh çıktısını `docs/evidence/mongo/` altına kanıt olarak kaydet
- [ ] Kişi 4'e NoSQL raporu için 2 örnek pipeline ver (sınıf ve kaynağa göre örnek sayısı; sürümler arası metrik karşılaştırması); README'ye komutları ve gerekli ortam değişkenlerini yaz

**Teslim ölçütü:** Betik boş `training_samples` ve `model_versions` koleksiyonlarında çalıştırıldığında `training_samples` belge sayısı `dataset_v1.csv` satır sayısına eşit ve `model_versions` içinde tam 1 `isActive: true` kayıt var; ikinci çalıştırmada belge sayıları değişmiyor; alan adları camelCase (textHash, isActive, hyperparams, trainedAt) ve `label` için mongosh `distinct` çıktısı yalnız normal, advertisement, fraud; güncelleme ve silme çıktıları `docs/evidence/mongo/` altında kayıtlı.

## [K1-10] Admin onaylı geri bildirimle yeniden eğitim betiğini yaz

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 1
- **İster:** NoSQL 5: CRUD
- **Bağımlılık:** K1-06, K1-09; Kişi 4 (user_feedback şeması, admin onay ucu, ml_service yetkileri); Kişi 2 (POST /messages/:id/feedback, `messageText` kopyasının yazılması)

`training/retrain.py` kullanıcı düzeltmelerini eğitime geri besler: `user_feedback` koleksiyonundan yalnızca `status: approved` kayıtları okur (onay ucu `PATCH /admin/feedback/:id` Kişi 4'tedir; onayı siz vermezsiniz), metni kaydın `messageText` alanından alır (`ml_service` kullanıcısı `messages` koleksiyonunu okuyamaz), bunları `source: feedback` ve `split: train` olarak `training_samples` koleksiyonuna aktarır, modeli yeniden eğitir ve aynı dondurulmuş test bölmesinde ölçer. `pending` ya da `rejected` kayıt eğitime girmez; onaysız geri bildirim veriyi zehirleyebilir. Kullanılan her `user_feedback` kaydına `usedInModelVersion` yazılır; bu alanı dolu olan kayıt sonraki çalıştırmada yeniden aktarılmaz. Yeni sürüm `model_versions` koleksiyonuna yazılır ve ancak aktif sürümden kötü değilse `isActive: true` yapılır: fraud recall ve macro-F1 en çok 0,01 düşebilir. Servis yeni modeli yeniden başlatılınca yükler; çalışırken model değiştirme kapsam dışıdır.

**Yapılacaklar**

- [ ] `user_feedback` belgesinden kullanılan alanlar: messageText, isCorrect, suggestedLabel, status (pending | approved | rejected), usedInModelVersion; `ml_service` kullanıcısıyla `user_feedback` üzerinde find ve update'in çalıştığını, `messages` üzerinde find'ın reddedildiğini birer denemeyle göster
- [ ] `retrain.py`: `status: approved`, `isCorrect: false` ve `usedInModelVersion` alanı boş kayıtları çek; metni `messageText`, etiketi `suggestedLabel` alanından al; `normalize` + `textHash` ile tekilleştir; aynı metne çelişkili etiket gelenleri eğitime alma, ayrı listede raporla
- [ ] Örnekleri `training_samples` koleksiyonuna upsert et (source: feedback, split: train, feedbackId); eğitime giren `user_feedback` kayıtlarına `usedInModelVersion` = yeni sürüm adı yaz (`ml_service` kullanıcısının bu koleksiyondaki tek güncellemesi)
- [ ] Eğitim kümesini `training_samples` koleksiyonundan oku (`split: train`; dataset_v1 + geri bildirim örnekleri) ve `train.py` fonksiyonlarını yeniden kullanarak eğit; yeni sürüm adı üret (ör. v1.1-YYYYMMDD); geri bildirim örnekleri test bölmesine girmez
- [ ] Aynı test bölmesinde eski ve yeni sürümün karşılaştırma tablosunu yazdır; terfi kuralını uygula (fraud recall ve macro-F1 en çok 0,01 düşebilir); `--dry-run` seçeneği veritabanına yazmaz
- [ ] `model_versions` koleksiyonuna kaydet (parentVersion, feedbackCount, hyperparams, trainedAt); terfi ettiyse `isActive` değerini değiştir, eski sürüm kaydı silinmez
- [ ] Deneme verisi: admin onay ucundan (`PATCH /admin/feedback/:id`) 10 kaydı (`isCorrect: false`, `suggestedLabel` dolu) `approved`, 2 kaydı `rejected` yap, 3 kaydı `pending` bırak; betiğin yalnız 10 onaylı kaydı aldığını göster
- [ ] Opsiyonel: BERTurk (`dbmdz/bert-base-turkish-cased`, Colab GPU; model kartı ve lisansı doğrulanacak) aynı bölmelerle ince ayarlanır ve yalnız rapora karşılaştırma tablosu olarak girer; demoda TF-IDF modeli kalır

**Teslim ölçütü:** 10 approved + 3 pending + 2 rejected `user_feedback` kaydıyla `python -m training.retrain` çalıştırıldığında `training_samples` koleksiyonuna tam 10 `source: feedback` belge ekleniyor (pending ve rejected kayıtlardan 0), yeni bir `model_versions` kaydı oluşuyor, eski/yeni metrik tablosu çıktıda görünüyor ve terfi kuralı uygulanıyor; `--dry-run` belge sayılarını değiştirmiyor; işlenen 10 kayıtta `usedInModelVersion` yeni sürüm adını taşıyor, diğer 5 kayıtta bu alan yok; betik ikinci kez çalıştırıldığında yeni `source: feedback` belge sayısı 0. Opsiyonel adım yapılmasa da kart tamamdır.

## [K1-11] ML servisini test et: birim, gRPC entegrasyon ve altın küme

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 1
- **İster:** gRPC ile iletişim
- **Bağımlılık:** K1-08, K1-09, K1-10; Kişi 2 (CI dosyası)

pytest ile üç katman test yazın: birim testleri (preprocess, patterns, risk), gRPC entegrasyon testleri (sunucu test içinde `add_insecure_port('localhost:0')` ile boş bir portta açılır ve gerçek stub ile çağrılır) ve `tests/golden_messages.json` içindeki 20-30 mesajın beklenen etiket ve `risk_score` aralığıyla karşılaştırıldığı regresyon testi. Altın kümedeki mesajlar eğitim bölmesinden seçilmez. Testler `riskLevel` beklemez, yalnız `risk_score` aralığını denetler. Kalıp yükleme yolu da test edilir: `scam_patterns` boşken ya da MongoDB kapalıyken servis NOT_SERVING kalmalıdır. Kart sonunda gRPC'nin gerçek çağrı kanıtı güncel sürümle yenilenir.

**Yapılacaklar**

- [ ] Birim testlerini tamamla (normalize, PatternMatcher, risk formülü, explain); `pytest --cov` ile kapsam raporu al; test komutunu CI'daki Python işine ekleyen PR'ı aç (CI dosyasının sahibi Kişi 2)
- [ ] gRPC entegrasyon testleri: üç `channel` değeriyle (sms, whatsapp, email) başarılı çağrı (tüm alanlar), boş metin → INVALID_ARGUMENT, health SERVING, model yokken UNAVAILABLE
- [ ] Sözleşme testi: yanıttaki alan adları ve enum değerleri `contracts/proto/classifier.proto` ile aynı; LABEL_UNSPECIFIED hiç dönmüyor; her tetikleyicide `pattern_code` dolu
- [ ] Kalıp deposu testi: geçici bir `mongo:7.0` konteyneriyle `isActive: false` kalıbın yüklenmediğini ve boş koleksiyonda NOT_SERVING olduğunu doğrula
- [ ] `tests/golden_messages.json`: her sınıftan ve sınır durumlardan 20-30 mesaj {text, expectedLabel, minRiskScore, maxRiskScore}; regresyon testini yaz
- [ ] Betik testleri: `export_to_mongo.py` iki kez çalışınca kopya belge yok; `retrain.py --dry-run` yazmıyor; onaysız `user_feedback` kaydı eğitime girmiyor; kullanılan kayıtta `usedInModelVersion` dolu
- [ ] gRPC kanıtını yenile: `MODEL_BACKEND=real` iken grpcurl ile 3 çağrı (normal, advertisement, fraud) ve aynı `message_id` değerlerini içeren sunucu logunu `docs/evidence/grpc/` altına koy
- [ ] Opsiyonel: yük testi (ör. 1.000 istek, 50 eşzamanlı) çalıştır, p95 ve hata sayısını README'ye ekle

**Teslim ölçütü:** `pytest` tümüyle geçiyor (en az 25 test; `app/classifier/` kapsamı ≥ %70); altın kümedeki beklenen etiketler tutuyor ya da sapmalar `reports/golden-deviations.md` içinde belgelenmiş; sözleşme testi her tetikleyicide `pattern_code` doğruluyor; `MODEL_BACKEND=real` ile alınmış güncel grpcurl çıktısı ve sunucu logu `docs/evidence/grpc/` altında.

## [K1-12] Demoyu MODEL_BACKEND=real ile hazırla; gRPC kanıtı ve rapor girdisi

- **Aşama:** Aşama 5 – Test, rapor, sunum
- **Sorumlu:** Kişi 1
- **İster:** gRPC ile iletişim
- **Bağımlılık:** K1-08, K1-10, K1-11; Kişi 2 (SOA raporu derleme, gateway logu, /health); Kişi 4 (NoSQL raporu); Kişi 5 ("Teknik ayrıntı" paneli); ORT-05 (kod dondurma); bu kart ORT-06 (sunum), ORT-07 (demo senaryosu) ve ORT-08'e (kanıt tablosu) girdi verir

Demo ve kanıtlar gerçek modelle alınır: ml-service `MODEL_BACKEND=real` ile çalışır, `stub` kipi demoda kullanılmaz. ORT-08'deki kanıt tablosu için gRPC'nin gerçek çağrı kanıtını siz verirsiniz: grpcurl çıktısı + ml-service sunucu logu `docs/evidence/grpc/` altında durur; gateway tarafının logunu Kişi 2 ekler ve gateway üzerinden yapılan çağrıda aynı `message_id` iki tarafta da görünür. Rapor gözden geçirme ve sunum ORT-06'da, demo senaryosu ORT-07'de, kanıt tablosu ORT-08'dedir; bu kart yalnızca girdi üretir: SOA raporu için gRPC/ML bölümü (derleyen Kişi 2) ve NoSQL raporu için `training_samples`, `model_versions`, `scam_patterns` kullanımı (yazan Kişi 4). Rapor girdisinde katmanlar hocanın adlarıyla yazılır: `ClassifierService` "İş hizmeti", Python modeli ve ml-service kodu "Bileşen gerçekleme", model dosyası ve konteyner "Operasyonel bileşenler". Sınırlılıklar açıkça yazılır: veri setinin toplandığı dönem, sentetik örnek payı, mesajların çoğunun tek kişi tarafından etiketlenmiş olması.

**Yapılacaklar**

- [ ] Demo yapısını ORT-05 kod dondurmasıyla birlikte dondur: son `model_versions` kaydı `isActive: true`, `MODEL_VERSION` sabit; demo makinesinde `MODEL_BACKEND=real` ile temiz kurulumdan açılışı dene
- [ ] ORT-07 için demo mesaj seti: normal, advertisement ve fraud için ikişer mesaj + 1 sınır durum; eğitim bölmesinde olmadıklarını `textHash` ile doğrula; beklenen label ve risk_score değerlerini tabloya yaz
- [ ] Nihai gRPC kanıtı: demo yapısında grpcurl ile `ClassifyMessage` ve health çağrısı; çıktı + sunucu logu (aynı `message_id`, `model_version`, süre) `docs/evidence/grpc/` altına; gateway üzerinden yapılan bir analiz çağrısının `message_id` değerini taşıyan ml-service log satırını da ekle ve ORT-08 kanıt tablosuna satır girdisi ver
- [ ] ORT-07 demo provasında Kişi 2 ve Kişi 5 ile doğrula: gateway `/health` çıktısında `modes.modelBackend` değeri `real` ve `modelVersion` dolu; ön yüzdeki "Teknik ayrıntı" panelinde `steps` içindeki `classify` adımının süresi ve `modelVersion` geliyor
- [ ] Yeniden eğitim gösterimi: 5 onaylı geri bildirim → `retrain.py` → yeni `model_versions` kaydı ve `usedInModelVersion` işaretleri → servisi yeniden başlat → yanıtta yeni `model_version`
- [ ] SOA raporu girdisi (2-3 sayfa, Kişi 2'ye): veri seti ve etiketleme (Cohen kappa), ön işleme ve model, metrik tablosu ve karışıklık matrisi, risk_score formülü, .proto özeti, neden gRPC; `POST /messages/analyze` akışında `ClassifierService`'in "İş hizmeti" katmanındaki yeri
- [ ] NoSQL raporu girdisi (Kişi 4'e): `training_samples` ve `model_versions` belge örnekleri, upsert ve tek aktif sürüm kuralı, `user_feedback` (`messageText`, `usedInModelVersion`) → `training_samples` akışı, `scam_patterns` okuma
- [ ] ORT-06 sunumu için 2-3 slayt ve olası sorular (neden gRPC, neden TF-IDF, yanlış alarmda ne olur, model nasıl güncellenir); atıflar: Karasoy ve Ballı (künye doğrulanacak), veri seti lisansı (doğrulanacak); `services/ml-service/README.md` son hali

**Teslim ölçütü:** Demo makinesinde ml-service `MODEL_BACKEND=real` ile açılıyor ve açılış logu aktif `model_version` ile yüklenen kalıp sayısını gösteriyor; `docs/evidence/grpc/` altında demo yapısından alınmış grpcurl çıktısı + sunucu logu var ve ORT-08 kanıt tablosuna girdi verilmiş; demo mesaj setindeki 7 mesajın beklenen etiketi tutuyor ve set ORT-07'ye teslim edilmiş; rapor girdileri hocanın katman adlarıyla Kişi 2 ve Kişi 4'e teslim edilmiş; README'deki komutlar temiz kopyada çalışıyor.
