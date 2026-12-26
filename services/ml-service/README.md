# ml-service (Kişi 1)

Python gRPC servisi, port 50051. Sözleşme: [`contracts/proto/classifier.proto`](../../contracts/proto/classifier.proto), açıklaması [`docs/grpc-contract.md`](../../docs/grpc-contract.md).

## Klasörler

| Klasör | İçerik |
|---|---|
| `app/` | gRPC sunucusu (`server.py`) ve sınıflandırıcılar (`classifier/`) |
| `training/` | Etiketleme (bölüştürme, ekran, kappa), eğitim ve MongoDB aktarım betikleri |
| `scripts/` | Yardımcı betikler (`gen_proto.sh`, `export_patterns.py`) |
| `patterns/` | Kalıp kataloğu (`catalog.json`, düzenlenen dosya) ve seed'e giden `scam_patterns.json` |
| `notebooks/` | Keşif defterleri |
| `tests/` | pytest testleri |
| `reports/` | Metrikler ve grafikler |
| `gen/` | Üretilen gRPC stub'ları (git'e girmez) |
| `data/`, `models/` | Veri seti ve model dosyaları (git'e girmez) |

## Veri seti

TurkishSMSCollection, lisansı belirtilmediği için depoya konmaz. Kaynak, atıf, indirme komutu ve gerçek satır sayıları: [`data/README.md`](data/README.md). Keşif defteri: [`notebooks/01-exploration.ipynb`](notebooks/01-exploration.ipynb). Etiketleme kuralları: [`docs/labeling-guide.md`](../../docs/labeling-guide.md).

### MongoDB'ye aktarım (K1-09)

`training_samples` ve `model_versions` koleksiyonlarının tek yazanı bu betiktir (seed yalnız şema ve indeksleri kurar). Bağlantı `MONGO_URI` ortam değişkeninden, `ml_service` kullanıcısıyla; yollar `data/` ve `models/` ile sınırlı.

```bash
python -m training.export_to_mongo --samples data/processed/dataset_v1.csv   # textHash ile upsert, CSV'de olmayan eski örnekler silinir
python -m training.export_to_mongo --model models/v1.0/metadata.json         # metrikler reports/metrics-v1.json'dan (test bölmesi)
python -m training.export_to_mongo --activate v1.0                           # önce eski aktif sürüm pasif
python -m training.export_to_mongo --verify data/processed/dataset_v1.csv    # CSV satırı = belge, sınıf × kaynak aynı
python -m training.export_to_mongo --fix-label <sampleId> <label>
python -m training.export_to_mongo --delete <sampleId>
```

Yerel deneme (2026-12-18): 5.019 örnek, ikinci koşuda 0 yeni belge; `v1.0` aktif. Kişi 3'ün etiket kontrolünden sonra aynı komut 3 belgeyi güncelledi, 1 belgeyi sildi (5.018). Kanıt: [`docs/evidence/mongo/k1-09-export/`](../../docs/evidence/mongo/k1-09-export/).

### Geri bildirimle yeniden eğitim (K1-10)

`user_feedback` kayıtlarından yalnız admin onaylı olanlar (`status: approved`, `isCorrect: false`, `suggestedLabel` dolu, `usedInModelVersion` boş) eğitime girer; onayı gateway'deki `PATCH /admin/feedback/:id` verir. Metin kaydın `messageText` kopyasından okunur (`ml_service`, `messages` koleksiyonunu okuyamaz). Aynı metne çelişkili etiket gelenler ve `training_samples`'ta zaten olan metinler eğitime alınmaz, çıktıda ayrı listelenir.

```bash
python -m training.retrain --dry-run   # eğitir, test bölmesinde eski/yeni tablosunu basar, hiçbir şey yazmaz
python -m training.retrain             # training_samples (source: feedback, split: train), usedInModelVersion, models/v1.N/, model_versions
```

Terfi kuralı: yeni sürümün test bölmesindeki macro-F1 ve fraud recall değeri aktif sürümden en çok 0,01 düşük olabilir; değilse kayıt pasif kalır. Eski sürüm kaydı silinmez. Servis yeni sürümü kendiliğinden yüklemez: `MODEL_VERSION` değiştirilip ml-service yeniden başlatılır. Yerel deneme (10 onaylı, 2 reddedilen, 3 bekleyen): [`docs/evidence/mongo/k1-10-retrain/`](../../docs/evidence/mongo/k1-10-retrain/).

## Etiketleme (K1-04)

Spam havuzu Kişi 1 ve Kişi 3 tarafından elle `normal | advertisement | fraud` olarak etiketlenir; kurallar [`docs/labeling-guide.md`](../../docs/labeling-guide.md). Etiketleme dosyaları ham mesaj içerdiği için `data/labeling/` altında durur ve **git'e girmez**.

**1. Bölüştürme** (depo kökünden, bir kez):

```bash
python services/ml-service/training/split_for_labeling.py
# Spam 2536 satır, 10 yinelenen ayrıldı, havuz 2526: kalibrasyon 100, part_k1 1213, part_k3 1213
```

- `sample_id` = `tsc-` + veri setindeki satır numarası (pandas index, 0'dan; kılavuzdaki örnek numaralarıyla aynı), 6 hane.
- Birebir aynı 10 metin bir kez etiketlenir; tekrarlar `duplicates.csv`'de durur, birleşik dosyaya girmez.
- Kalibrasyon kümesi kartta `calibration_100.csv` diye geçer; her etiketleyici diğerinin etiketini görmesin diye aynı 100 mesaj iki ayrı dosyaya yazılır: `calibration_k1.csv`, `calibration_k3.csv`.
- Sabit tohum (`random_state=42`) ve kaynak dosyanın SHA-256 denetimi sayesinde betiği çalıştıran herkes **aynı** dosyaları alır: Kişi 3 kendi `calibration_k3.csv` ve `part_k3.csv` dosyasını kendisi üretebilir, ham veri paylaşmak gerekmez.
- Var olan dosyaların üzerine yazmaz (içlerinde etiket olabilir); bilerek yeniden üretmek için `--force`.

**2. Etiketleme ekranı:** [`training/labeling_tool.html`](training/labeling_tool.html) dosyasını tarayıcıda aç (çift tıkla), kendi CSV'ni seç. `1` normal, `2` advertisement, `3` fraud, `0` emin değilim (label boş kalır), `←` `→` gezinme, `N` bakılmamış ilk mesaj. İlerleme tarayıcıya kendiliğinden kaydedilir; asıl kayıt **CSV olarak kaydet** ile inen dosyadır, onu `data/labeling/` altına eskisinin yerine koy. Sayfanın ağ erişimi yoktur (CSP `default-src 'none'`), mesajlar bilgisayardan çıkmaz. **Excel ile açıp kaydetme:** Türkçe bölge ayarlı Windows'ta Excel dosyayı `;` ile ayırarak kaydeder (başlık `sample_id;text;label` olur, betikler dosyayı reddeder) ve uzun rakam dizilerini ya da tarihe benzeyen metinleri değiştirebilir. Etiketleme için yalnızca bu ekranı kullan.

**3. Kalibrasyon uyumu** (iki dosya da bitince):

```bash
python services/ml-service/training/agreement.py \
    services/ml-service/data/labeling/calibration_k1.csv \
    services/ml-service/data/labeling/calibration_k3.csv \
    --disagreements services/ml-service/data/labeling/disagreements.csv
```

Cohen kappa (hedef ≥ 0,70), yüzde uyum ve 3x3 uyuşmazlık matrisini Markdown olarak yazar (`reports/labeling-summary.md`'ye kopyalanır). Uyuşmayan ve boş satırlar `disagreements.csv`'ye `final_label` sütunu boş olarak çıkar; karar oturumunda doldurulur. Çıkış kodu: 0 hedef tuttu, 1 hedefin altında, 2 dosya hatası.

**4. Sonuç:** birleşik etiketler `data/labeled/spam_relabeled.csv` (`sample_id`, `text`, `label`), etiketleyen `data/labeled/labelers.csv` (`sample_id`, `labeler`: `k1`, `k3` ya da ortak karar için `k1+k3`). İkisi de git'e girmez. Sayılar, uyum ölçüleri ve dosya özetleri: [`reports/labeling-summary.md`](reports/labeling-summary.md).

## Kurulum (Python 3.11)

Komutlar depo kökünden, Git Bash'te çalıştırılır. Linux ya da macOS'ta `.venv/Scripts/` yerine `.venv/bin/` yazılır.

```bash
py -3.11 -m venv services/ml-service/.venv
services/ml-service/.venv/Scripts/python -m pip install -r services/ml-service/requirements-dev.txt
PYTHON=services/ml-service/.venv/Scripts/python sh services/ml-service/scripts/gen_proto.sh
```

Yalnızca servisin çalışma bağımlılıkları için `requirements-dev.txt` yerine `requirements.txt` kurulur. Stub'ları içe aktaran kod `gen/` klasörünü PYTHONPATH'te bulmalıdır: `PYTHONPATH=services/ml-service/gen`.

### Bağımlılık kilitleri

Docker imajı ve CI işi paketleri sürüm adıyla değil, hash'li kilit dosyasından kurar (`--require-hashes`, `--only-binary :all:`): PyPI'de aynı sürüm adıyla değişmiş bir dosya kurulmaz, kurulum sırasında paketlerin setup betiği çalışmaz.

| Kilit | Kaynak | Kullanan |
|---|---|---|
| `requirements.lock` | `requirements.txt` | `Dockerfile` |
| `requirements-ci.lock` | `requirements-ci.txt` (çalışma bağımlılıkları + pytest) | `.github/workflows/ci.yml` → ml-service |

`requirements.txt` ya da `requirements-ci.txt` değişince kilitler yeniden üretilir ([uv](https://docs.astral.sh/uv/) ile; imaj ve CI Linux, Python 3.11):

```bash
cd services/ml-service
uv pip compile requirements.txt --generate-hashes --python-version 3.11 --python-platform x86_64-manylinux_2_28 --no-header -o requirements.lock
uv pip compile requirements-ci.txt --generate-hashes --python-version 3.11 --python-platform x86_64-manylinux_2_28 --no-header -o requirements-ci.lock
```

## Servisi çalıştırma (K1-03)

`MODEL_BACKEND=stub` iken servis kural tabanlı sınıflandırıcıyla (`model_version: stub-0.1`) ve [`patterns/scam_patterns.json`](patterns/scam_patterns.json) kalıp listesiyle çalışır. `MODEL_BACKEND=real` K1-08'de gelir; bilinmeyen bir değerde servis açılmaz.

**Docker ile** (depo kökünden; derleme bağlamı depo kökü, bağlama giren dosyalar `Dockerfile.dockerignore` içinde):

```bash
docker build -f services/ml-service/Dockerfile -t fraudshield-ml-service .
docker run --rm -p 127.0.0.1:50051:50051 -e MODEL_BACKEND=stub fraudshield-ml-service
```

Ekip yığınıyla: `docker compose up -d --build ml-service` (`.env` gerekir, bkz. kök README). Sağlık denetimi `python -m app.healthcheck` ile `grpc.health.v1` çağırır: compose'da `ml-service` için açıkça tanımlıdır (`docker compose ps` → `healthy`), imajın kendi `HEALTHCHECK`'i de aynı komutu kullanır (compose dışında `docker run` için).

**Docker'sız** (geliştirme; `services/ml-service` klasöründen, stub'lar üretilmiş olmalı):

```bash
PYTHONPATH=gen .venv/Scripts/python -m app.server
```

Ortam değişkenleri: `GRPC_PORT` (varsayılan 50051; adres her zaman `0.0.0.0`), `MODEL_BACKEND` (`stub` | `real`). SIGTERM gelince sunucu health'i `NOT_SERVING` yapar ve `server.stop(grace=5)` ile kapanır.

**Günlük:** her çağrı için tek satır JSON yazılır: `message_id`, `channel`, `status`, `label`, `risk_score`, `model_version`, tetikleyici sayısı, kırpma bilgisi ve süre (ms). Mesaj metni ve gönderen yazılmaz.

### grpcurl ile deneme

grpcurl kurulu değilse Docker imajı kullanılabilir: `docker run --rm --network host fullstorydev/grpcurl ...` (Windows/macOS'ta `--network container:<ml-service konteyneri>` ile `localhost:50051`).

```bash
grpcurl -plaintext localhost:50051 list
# fraudshield.v1.ClassifierService
# grpc.health.v1.Health
# grpc.reflection.v1alpha.ServerReflection

grpcurl -plaintext localhost:50051 grpc.health.v1.Health/Check
# { "status": "SERVING" }

grpcurl -plaintext -d '{"message_id":"m-fraud","text":"Değerli müşterimiz, hesabınız bloke edilmiştir. Açmak için şifrenizi giriniz.","sender":"+905000000000","channel":"sms"}' \
  localhost:50051 fraudshield.v1.ClassifierService/ClassifyMessage
```

Örnek çıktılar (`stub-0.1`):

| Mesaj | label | risk_score | Tetikleyiciler |
|---|---|---|---|
| Akşam 7 gibi geliyorum, ekmek alayım mı? | `LABEL_NORMAL` | 5 | yok |
| Boyner'de tüm spor markalarında %15 indirim! Çıkmak için RET yaz 4933'e gönder. | `LABEL_ADVERTISEMENT` | 10 | yok |
| Değerli müşterimiz, hesabınız bloke edilmiştir. Açmak için şifrenizi giriniz. | `LABEL_FRAUD` | 100 | `URG-002` (hesabınız bloke), `CRED-001` (şifrenizi giriniz) |

Tam yanıtlar (2026-12-12, `docker compose up ml-service`, grpcurl). Boş `triggers` listesi grpcurl çıktısında yazılmaz; gateway `defaults: true` ile `[]` olarak alır (`docs/grpc-contract.md` §6).

Normal örnek (`m-normal`):

```json
{
  "label": "LABEL_NORMAL",
  "risk_score": 5,
  "probabilities": { "advertisement": 0.1, "fraud": 0.05, "normal": 0.85 },
  "model_version": "stub-0.1"
}
```

Reklam örneği (`m-ad`):

```json
{
  "label": "LABEL_ADVERTISEMENT",
  "risk_score": 10,
  "probabilities": { "advertisement": 0.8, "fraud": 0.1, "normal": 0.1 },
  "model_version": "stub-0.1"
}
```

Fraud örneği (`m-fraud`):

```json
{
  "label": "LABEL_FRAUD",
  "risk_score": 100,
  "probabilities": { "advertisement": 0.1, "fraud": 0.85, "normal": 0.05 },
  "triggers": [
    { "term": "hesabınız bloke", "category": "urgency", "weight": 0.8, "pattern_code": "URG-002" },
    { "term": "şifrenizi giriniz", "category": "credential-request", "weight": 0.9, "pattern_code": "CRED-001" }
  ],
  "model_version": "stub-0.1"
}
```

Boş ya da yalnızca boşluk olan metin: `Code: InvalidArgument, Message: text boş olamaz`. 2.000 karakterden uzun metin hata vermez, ilk 2.000 karakter sınıflandırılır.

### Stub sınıflandırıcının kuralları

- Etkin kalıplardan her biri metnin normalize edilmiş halinde aranır (küçük harf, Türkçe karakterler sadeleşmiş: `şifrenizi` → `sifrenizi`). Bulunan her kalıp bir tetikleyici olur; `term` orijinal metinden kesilir.
- Ağırlığı 0,8 ve üstü bir kalıp ya da ağırlıkları toplamı 1,0 ve üstü → `fraud`. Değilse ticari tanıtım işareti (indirim, kampanya, `%`, "RET yaz", Mersis ...) varsa `advertisement`, yoksa `normal`.
- Olasılıklar etiket başına sabittir. `risk_score` gerçek modelle aynı formülle hesaplanır (aşağıda).
- TurkishSMSCollection üzerinde (yerel deneme): 2.215 Normal mesajın hiçbiri `fraud` olarak işaretlenmedi; 2.536 Spam mesajından 18'i `fraud` (çoğu yasa dışı bahis, `docs/labeling-guide.md` S1).

### Gerçek model (K1-08)

`MODEL_BACKEND=real` iken servis açılırken bir kez:

1. `MODEL_DIR/<MODEL_VERSION>/model.joblib` yüklenir (compose'ta `services/ml-service/models` salt okunur olarak `/models`'a bağlanır). Sürüm adı `v<sayı>.<sayı>` olmalı; `metadata.json`'daki sürüm ve scikit-learn sürümü serviste kurulu olanla aynı olmalı.
2. `scam_patterns` koleksiyonundan `isActive: true` kalıplar okunur (`MONGO_URI`, `ml_service` kullanıcısı, veritabanı `fraudshield`). Sıfır kalıp ya da bağlantı hatası açılışı durdurur.
3. Bir ısınma tahmini yapılır; sunucu ancak ondan sonra dinler ve health `SERVING` döner.

Biri yüklenemezse süreç `{"event": "start_failed", ...}` logu yazıp çıkış kodu 1 ile kapanır; stub kipine düşmez, compose `restart` ile yeniden dener. Başarılı açılış logu: `{"event": "start", "model_backend": "real", "model_version": "v1.0", "patterns": 70, "pattern_source": "mongodb:scam_patterns", "warmup_ms": ...}`.

Model dosyası git'e girmez (eğitim verisi de girmez). Demo makinesine `models/v1.0/` klasörü (`model.joblib` + `metadata.json`) ekip içi paylaşımla kopyalanır.

- Kalıp dosyası ile koleksiyonun aynı olduğunu denetlemek: `MONGO_URI=... python scripts/check_patterns.py` (fark varsa 1 ile çıkar; seed yenilenmeli).
- Gecikme: `PYTHONPATH=gen:. python tests/bench.py --address 127.0.0.1:50051` (200 sıralı istek p50/p95, 20 paralel istek). Docker'daki servise (2026-12-18, model v1.0, 70 kalıp): p50 2,4 ms, p95 3,8 ms, en uzun 7,4 ms; 20 paralel istekte 0 hata. 15 demo mesajının sonuçları: [`reports/demo-messages-v1.md`](reports/demo-messages-v1.md); grpcurl çıktısı ve sunucu logu: [`docs/evidence/grpc/`](../../docs/evidence/grpc/).

### Kalıplar ve risk_score (K1-07)

- Kalıplar `patterns/catalog.json` dosyasında düzenlenir: her kayıtta seed'e giden altı alan ve yalnızca katalogda kalan `examples`, `counterExamples`, `note`. `python scripts/export_patterns.py` kataloğu doğrular ve `patterns/scam_patterns.json` dosyasını yazar; `--check` dosyanın güncel olduğunu denetler (testlerde de var).
- Doğrulama: code benzersiz ve öneki kategoriyle uyumlu; yayımlanmış code silinmez, kategorisi, türü ve kalıbı değişmez (kaldırmak için `isActive: false`); regex JavaScript'te de geçerli (Kişi 4'ün seed'i `db/seed/lib/patterns.js` aynı kalıpları derler); her kalıp örneklerinde eşleşir, karşı örneklerinde eşleşmez; kategori başına 8-15 etkin kalıp.
- `risk_score = min(100, round(100 × P(fraud) + bonus))`, `bonus = 20 × min(1, tetikleyici ağırlıkları toplamı)`. En çok 8 tetikleyici döner, ağırlığa göre sıralı. `riskLevel` gateway'dedir ([`docs/grpc-contract.md`](../../docs/grpc-contract.md)).
- Eşik raporu: `python -m training.risk_report` → [`reports/risk-thresholds.md`](reports/risk-thresholds.md).

### Testler

```bash
cd services/ml-service && .venv/Scripts/python -m pytest -q
```

Kapsam raporu (`pytest-cov`, `requirements-dev.txt`'de):

```bash
cd services/ml-service && .venv/Scripts/python -m pytest -q --cov=app --cov-report=term
```

| Dosya | Ne denetler | Model dosyası gerekir mi | Nerede atlanır |
|---|---|---|---|
| `test_preprocess.py`, `test_risk*.py`, `test_rule_based.py`, `test_export_patterns.py` | Birim: ön işleme, kalıplar, risk_score | Hayır | Hiçbir yerde |
| `test_server.py` | gRPC: health, boş metin → INVALID_ARGUMENT, uzun metin kırpılır | Hayır | Hiçbir yerde |
| `test_contract.py` (K1-11) | Üretilmiş stub'lar `classifier.proto` ile aynı; her yanıtta LABEL_UNSPECIFIED yok, risk 0-100, olasılıklar, her tetikleyicide `pattern_code` | Gerçek model kısmı için | Model yoksa gerçek model kısmı |
| `test_real_backend.py` (K1-08) | Gerçek model gRPC üzerinden; üç kanal; model ya da kalıp yoksa açılmama (çıkış 1) | Evet | Model yoksa (CI) |
| `test_golden.py` (K1-11) | Altın küme: 26 mesajın beklenen etiketi ve risk aralığı; sapmalar [reports/golden-deviations.md](reports/golden-deviations.md) | Evet | Model yoksa (CI) |
| `test_pattern_store_mongo.py` (K1-11) | Geçici `mongo:7.0` konteyneriyle kalıp deposu: yalnız etkin kalıplar; boş, pasif, geçersiz ya da ulaşılamaz durumda açılmama | Bir kısmı | Docker kapalıysa ya da `mongo:7.0` imajı yoksa (imaj indirilmez) |

Model dosyası git'e girmez. Model yeniden eğitildiğinde altın küme ve gerçek model testlerini yerelde çalıştırın.
