# ml-service (Kişi 1)

Python gRPC servisi, port 50051. Sözleşme: [`contracts/proto/classifier.proto`](../../contracts/proto/classifier.proto), açıklaması [`docs/grpc-contract.md`](../../docs/grpc-contract.md).

## Klasörler

| Klasör | İçerik |
|---|---|
| `app/` | gRPC sunucusu (`server.py`) ve sınıflandırıcılar (`classifier/`) |
| `training/` | Eğitim ve MongoDB aktarım betikleri |
| `scripts/` | Yardımcı betikler (`gen_proto.sh`) |
| `patterns/` | `scam_patterns.json` kalıp listesi |
| `notebooks/` | Keşif defterleri |
| `tests/` | pytest testleri |
| `reports/` | Metrikler ve grafikler |
| `gen/` | Üretilen gRPC stub'ları (git'e girmez) |
| `data/`, `models/` | Veri seti ve model dosyaları (git'e girmez) |

## Veri seti

TurkishSMSCollection, lisansı belirtilmediği için depoya konmaz. Kaynak, atıf, indirme komutu ve gerçek satır sayıları: [`data/README.md`](data/README.md). Keşif defteri: [`notebooks/01-exploration.ipynb`](notebooks/01-exploration.ipynb). Etiketleme kuralları: [`docs/labeling-guide.md`](../../docs/labeling-guide.md).

## Kurulum (Python 3.11)

Komutlar depo kökünden, Git Bash'te çalıştırılır. Linux ya da macOS'ta `.venv/Scripts/` yerine `.venv/bin/` yazılır.

```bash
py -3.11 -m venv services/ml-service/.venv
services/ml-service/.venv/Scripts/python -m pip install -r services/ml-service/requirements-dev.txt
PYTHON=services/ml-service/.venv/Scripts/python sh services/ml-service/scripts/gen_proto.sh
```

Yalnızca servisin çalışma bağımlılıkları için `requirements-dev.txt` yerine `requirements.txt` kurulur. Stub'ları içe aktaran kod `gen/` klasörünü PYTHONPATH'te bulmalıdır: `PYTHONPATH=services/ml-service/gen`.
