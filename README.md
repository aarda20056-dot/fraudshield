# Dolandırıcılık Kalkanı (fraudshield)

Türkçe SMS ve mesajlardaki dolandırıcılık girişimlerini yapay zekâ ile tespit eden, kullanıcıyı ve ailesini uyaran servis odaklı sistem. SOA ve NoSQL (MongoDB) derslerinin ortak dönem projesi.

## Servisler, portlar ve sahipleri

| Klasör | Servis | Port | Sahibi |
|---|---|---|---|
| `frontend/` | frontend (Vue 3) | 5173 | Kişi 5 |
| `gateway/` | gateway (Node.js/Express) | 8080 | Kişi 2 (çekirdek) |
| `services/ml-service/` | ml-service (Python gRPC) | 50051 | Kişi 1 |
| `services/link-check/` | link-check (dahili REST) | 3001 | Kişi 2 |
| `services/notification/` | notification (dahili REST) | 3002 | Kişi 3 |
| `services/complaint-soap/` | complaint-soap (SOAP) | 8001 | Kişi 3 |
| `packages/db-models/` | ortak Mongoose modelleri | – | Kişi 4 |
| `db/` | mongo (MongoDB 7.0) | 27017 | Kişi 4 |
| – | mailpit (geliştirme e-postası) | 1025 / 8025 | Kişi 3 |
| `contracts/` | `proto/` (Kişi 1), `wsdl/` (Kişi 3), `openapi/` (Kişi 2) | – | – |
| `docs/` | belgeler, kanıtlar, toplantı notları | – | herkes |

## Gateway modül sahipleri

| Modül (`gateway/src/modules/`) | Sahibi |
|---|---|
| `auth`, `messages`, `complaints` | Kişi 2 |
| `family`, `notifications` | Kişi 3 |
| `stats`, `education`, `admin` | Kişi 4 |

## Ekip

Herkes ilk PR'ında kendi satırını doldurur.

| Kişi | Ad Soyad | GitHub | Alan |
|---|---|---|---|
| Kişi 1 | Hüseyin Kocagöz | @huseyin-python | Veri seti, ML modeli, gRPC ml-service |
| Kişi 2 | Hasan Recep Müslim | @HasanMuslim | Gateway çekirdeği, link-check, compose ve CI |
| Kişi 3 | | | complaint-soap, notification, family ve notifications modülleri |
| Kişi 4 | Erdem Murat | @ERDMRT | MongoDB, stats, education ve admin modülleri |
| Kişi 5 | Muhammet Mücahit Aydın | @Mucahit7288 | Vue ön yüz |

## Nasıl çalıştırılır

> Kişi 2 dolduracak (docker-compose ve CI kartı).

- **Ön yüz (`frontend/`):** Node.js 26.x LTS (`v26.14.0`, bkz. `frontend/.nvmrc`). Ayrıntılar için [`frontend/README.md`](frontend/README.md).

## Kurallar

- Kod, klasör, uç, alan, koleksiyon ve enum adları **İngilizce**; belgeler ve arayüz metinleri Türkçe.
- Kesin adlar ve kararlar [`docs/decisions.md`](docs/decisions.md) dosyasındadır. Depoda olmayan karar geçerli sayılmaz.
- Dal, PR ve toplantı kuralları: [`docs/contributing.md`](docs/contributing.md).
- `.env` dosyası ve API anahtarları hiçbir zaman commit edilmez.

## Belgeler

- [`docs/decisions.md`](docs/decisions.md): ortak sözlük ve kararlar
- [`docs/enums.md`](docs/enums.md): bütün enum değerlerinin tek tablosu
- [`docs/api-conventions.md`](docs/api-conventions.md): REST kuralları, hata kodları, izin tablosu ve `/health` (sözleşme: [`contracts/openapi/gateway.yaml`](contracts/openapi/gateway.yaml))
- [`docs/mongo-design.md`](docs/mongo-design.md): MongoDB tasarım özeti (24 koleksiyon)
- [`docs/plan/`](docs/plan/): kişi bazlı görev kartları
- [`docs/instructor-answers.md`](docs/instructor-answers.md): hocanın cevapları ve açık sorular
- Trello: https://trello.com/b/8bDoitUd
