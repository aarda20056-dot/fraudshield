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
| Kişi 3 | Ahmet Arda Öztürk | @aarda20056-dot| complaint-soap, notification, family ve notifications modülleri; ön yüzün son tasarımı (tanıtım sayfası, panel, giriş ve kayıt ekranları) |
| Kişi 4 | Erdem Murat | @ERDMRT | MongoDB, stats, education ve admin modülleri |
| Kişi 5 | Muhammet Mücahit Aydın | @Mucahit7288 | Vue ön yüz uygulaması: ekranların işleyişi, gateway bağlantısı, ortak tema ve bileşenler, testler |

## Nasıl çalıştırılır

Bütün yığın kökteki [`docker-compose.yml`](docker-compose.yml) ile kalkar (Docker Desktop ya da Docker Engine + Compose v2.24 ve üstü):

```bash
cp .env.example .env                       # MONGO_*_PASSWORD satırlarını (docs/nosql/setup.md) ve JWT_SECRET değerini doldurun
npm ci                                     # seed ve testler için; Node.js 24 gerekir
docker compose config --quiet              # .env'i ve compose dosyasını doğrular
docker compose up -d --wait mongo mailpit  # önce altyapı
npm run seed                               # sonra veri: roller, kalıplar, demo hesapları, 50.000 mesaj
docker compose up -d --build --wait        # en son bütün servisler
curl http://localhost:8080/health          # "status":"ok" ve bütün servisler "up"
```

Arayüz http://localhost:5173 adresindedir; giriş için [demo hesapları](db/seed/README.md#demo-hesapları) kullanılabilir.

- **İlk kurulumda sıra önemlidir.** Seed atlanırsa kayıt ve giriş çalışır ama mesaj analizi 403 `FORBIDDEN` döner, çünkü roller seed ile gelir. `MODEL_BACKEND=real` iken ml-service boş veritabanında hiç açılmaz (`scam_patterns koleksiyonunda etkin kalıp yok`). Yanlış sırayla açıldıysa `npm run seed`, ardından `docker compose up -d --wait` yeter; veri silmek gerekmez.
- Sonraki açılışlarda yalnız `docker compose up -d --wait` yeter. Veritabanı doluyken `npm run seed` ikinci kez yazmaz, hata verir; `npm run seed -- --reset` demo verisini silip yeniden yükler.
- Mailpit arayüzü: http://localhost:8025. MongoDB: `mongodb://admin:<parola>@localhost:27017/?authSource=admin`.
- Makinede yerel bir MongoDB 27017'yi kullanıyorsa `up` "ports are not available" hatası verir. Konteyner kapalıyken `localhost:27017` dizesi de yerel sunucuya gider ve `Authentication failed` döner. Çözüm: `.env` içinde `MONGO_PORT=27018` yazın ve Compass/mongosh dizesinde bu portu kullanın. Servislerin `MONGO_URI_*` dizeleri (`mongo:27017`) değişmez.
- Uygulama servisleri `docker compose up -d --build --wait <servisler>` ile kalkar; ör. `docker compose up -d --build --wait mongo mailpit gateway link-check`. Her uygulama servisinin sağlık denetimi vardır, `--wait` hepsi "healthy" olana kadar bekler.
- **Geliştirme kipi** (gateway ve link-check): `docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build --watch gateway link-check`. Kaydedilen kaynak dosya konteynere kopyalanır ve süreç `node --watch` ile yeniden başlar; Windows'ta da çalışır. Ayrıntı dosyanın başında.
- Ana makineye yalnız 5173, 8080, 50051, 8001, 27017 (`MONGO_PORT`) ve 8025 açılır (hepsi `127.0.0.1`). 3001 (link-check), 3002 (notification) ve 1025 (SMTP) iç ağda kalır.
- Kipler `.env` içindeki `MODEL_BACKEND` (`real` | `stub`), `SAFE_BROWSING_MODE` (`live` | `mock`) ve `VITE_USE_MOCKS` (`true` | `false`) ile seçilir. Demo ve kanıtlar için `docker compose -f docker-compose.yml -f docker-compose.demo.yml up -d --build --wait` komutu bu üç kipi `real`, `live` ve `false` olarak sabitler. Önce `.env` içinde `SAFE_BROWSING_API_KEY` değerini (boşsa komut hata verip durur) ve `services/ml-service/models/<MODEL_VERSION>/` altında model dosyalarını (`model.joblib`, `metadata.json`; git'e girmez, Kişi 1'den alınır) hazırlayın. İlk kurulumda bu komut yukarıdaki sıranın son adımının yerine geçer; mongo ve seed yine önce gelir.

**Servis sahipleri için (Dockerfile ve sağlık denetimi):**

- Konteyner içinde `0.0.0.0` dinlenir, `localhost` dinlenmez.
- Başka servise servis adıyla gidilir (`http://link-check:3001`, `ml-service:50051`, `mongo:27017`); `localhost` kullanılmaz.
- Node servisleri `GET /health` ucunu açar. ml-service `grpc.health.v1` kullanır.
- Her servis compose'tan yalnız kendi değişkenlerini alır: `PORT`, `MONGO_URI` (kendi DB kullanıcısının dizesi) ve gerekiyorsa kip değişkeni. Yeni değişken gerekiyorsa hem `.env.example` hem `docker-compose.yml` için PR açılır.
- gateway, ml-service, link-check, notification ve complaint-soap imajları depo kökünden derlenir (`packages/` ve `contracts/` erişilebilsin diye); Dockerfile yolu `<klasör>/Dockerfile` olur.
- Derleme bağlamı depo kökü olduğu için servis klasöründeki `.dockerignore` okunmaz. Kökteki `.dockerignore` geçerlidir; servise özel dışlama gerekiyorsa Dockerfile'ın yanına `Dockerfile.dockerignore` konur (BuildKit kök dosya yerine onu kullanır).
- **Ortak Node Dockerfile kalıbı** ([`gateway/Dockerfile`](gateway/Dockerfile), [`services/link-check/Dockerfile`](services/link-check/Dockerfile)): `node:24-bookworm-slim` ve `NODE_ENV=production`; kök `package.json`, kök `package-lock.json` ve servisin `package.json` dosyası kopyalanıp yalnız o workspace'in üretim bağımlılıkları kurulur (`npm ci --workspace <klasör> --omit=dev --ignore-scripts`); ardından yalnız `src/` kopyalanır ve süreç `node` kullanıcısıyla çalışır. Sağlık denetimi `docker-compose.yml` içinde `GET /health` ile yazılır (`node -e "fetch(...)"`; slim imajda curl yoktur).

**CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** her PR'da ve `main`'e her birleştirmede üç iş koşar: `node` (workspace başına lint ve test, `mongo:7.0` servisiyle; testler `TEST_MONGO_URI` okur), `contracts` (OpenAPI lint ve sözleşme testleri, `classifier.proto` derlemesi, `docker compose config`) ve `stack` (compose ile mongo, mailpit, gateway ve link-check'i kaldırıp duman testi). Kendi servisinizi eklemek için dosyadaki "Add" yorumlarına bakın.

- **Ön yüz (`frontend/`):** Node.js 26.x LTS (`26`, bkz. `frontend/.nvmrc` ve `frontend/package.json` `engines: ">=26 <27"`). Ayrıntılar için [`frontend/README.md`](frontend/README.md).

## Bilinen sorunlar ve kısıtlar

**Sorunlar**

- **Dar telefonda çıkış düğmesi taşar.** Normal yazıda 375 pikselden dar, büyük yazıda 390 piksele kadar olan ekranlarda üst çubuktaki "Çıkış" düğmesi kısmen ya da tamamen ekran dışında kalır. Bilgisayarda sorun yoktur.
- **Seed'den sonra "Etkin Model" boştur.** `npm run seed` model kaydı yazmaz. [Model aktarımındaki](services/ml-service/README.md#mongodbye-aktarım-k1-09) `--model` ve `--activate v1.0` adımlarından sonra dolar. Analiz bu adımlar olmadan da çalışır.
- **Tam seed'den sonraki ilk 10 dakikada ihbar durumu geç güncellenebilir.** Eşitleme işi dakikada 100 ihbar sorar, tam seed yaklaşık 750 açık ihbar bırakır. Yeni ihbarın ilk durum değişikliği etkilenmez, ikincisi bu kuyruğu bekler. Demodan önce yığını en az 10 dakika açık tutun.
- **Uzun parolanın sonu yok sayılabilir.** bcrypt ilk 72 baytı kullanır, sınır ise 72 karakterdir. ş, ğ, ı gibi harfler iki bayt tuttuğu için bu harfleri içeren uzun parolalarda görülür.
- **Bazı hatalar yanlış kodla döner.** Kayıt yazılmaz:
  - Yalnız boşluktan oluşan ad: 400 yerine 500. Ön yüz bunu önceden engeller.
  - Yarım kalmış emoji içeren mesaj: 400 yerine 502 `ML_BAD_RESPONSE`.
  - MongoDB kapalıyken giriş: 500. Oturum isteyen uçlar bu durumda 503 döner.
- **Doğrudan servis çağrılarında denetim eksikleri var.** Gateway üzerinden gelen istekleri etkilemez:
  - ml-service bilinmeyen `channel` değerini reddetmez.
  - complaint-soap, WSDL'de olmayan bir öğede SOAP Fault içinde ham `TypeError` metni döndürür.

**Kısıtlar**

- Kurum servisi bir benzetimdir, ihbarlar gerçek bir kuruma gitmez.
- Model, test bölmesindeki 24 dolandırıcılık mesajının 17'sini yakalar (duyarlılık 0,71; hedef 0,85'ti).
- Google Safe Browsing v4 kullanımdan kaldırılıyor ve ticari kullanıma kapalıdır.
- Adres kurallarındaki kurum ve bahis listeleri elle tutulur; listede olmayan bir kurumun taklidi yakalanmaz.
- Gateway tek kopya çalışır, durursa ön yüz hiçbir servise ulaşamaz.
- Oturum belirteçleri tarayıcının `localStorage` alanında durur.
- Sistemin tamamına yük testi yapılmadı.
- Ön yüz imajındaki `nginx:alpine` etiketi sürüme sabitlenmedi; ileride yapılan derleme başka bir nginx sürümü alabilir.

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
- [`docs/soa-layers.md`](docs/soa-layers.md): 6 katmanlı SOA tasarımı, bileşen ↔ katman ve izlenebilirlik tabloları, diyagramlar (`docs/diagrams/`) ve "mimariye uygun API" örnek akışı
- [`docs/plan/`](docs/plan/): kişi bazlı görev kartları
- [`docs/instructor-answers.md`](docs/instructor-answers.md): hocanın cevapları ve açık sorular
- Trello: https://trello.com/b/8bDoitUd
