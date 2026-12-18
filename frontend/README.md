# Dolandırıcılık Kalkanı — Ön Yüz (`frontend/`)

Vue 3 + Vite + Pinia + Vue Router 5 (5.6.1) + Vuetify 4 (4.3.6) + Axios ile geliştirilen kullanıcı, aile ve admin arayüzü (geliştirme portu: `5173`).

## Gereksinimler

- **Node.js:** `26.x` LTS (bkz. [`.nvmrc`](.nvmrc) ve `package.json` `engines` alanı).

## Kurulum ve Komutlar

```bash
npm ci
npm run dev          # http://localhost:5173 (strictPort: true)
npm run build        # Üretim derlemesi -> dist/
npm run preview      # Derlenmiş çıktıyı 5173 portunda önizle
npm run lint         # ESLint (eslint-plugin-vue)
npm run format       # Prettier ile src/ biçimlendirme
npm run check:mocks  # MSW handler'larını gateway.yaml ile karşılaştır
```

## Klasör Yapısı (`src/`)

- `views/`: Rota görünümleri (lazy-load).
- `components/`: Ortak arayüz bileşenleri. `components/landing/` tanıtım sayfasının (`/`) bölümleri ve `motion/` altındaki hareket katmanıdır.
- `assets/landing/`: Tanıtım sayfasının `.lp` köküne kapsamlı stilleri (içe aktarma sırası `index.css` içinde).
- `stores/`: Pinia durum depoları.
- `services/`: Axios istemcisi ve kaynak başına API servis modülleri.
- `router/`: Vue Router 5 rota tanımları ve yetki korumaları.
- `mocks/`: MSW v2 sahte API handler ve fixture dosyaları (Aşama 1'de eklenir).
- `composables/`: Yeniden kullanılabilir Composition API yardımcıları.
- `locales/`: Türkçe arayüz sözlüğü (`tr.js`).
- `assets/`: Statik görseller ve stiller.
- `plugins/`: Vuetify 4 eklenti ve tema tanımı.

## Sahte / Gerçek Gateway Geçişi (`VITE_USE_MOCKS`)

Ortam değişkenleri için `.env.example` dosyasını `.env` olarak kopyalayın (`.env` hiçbir zaman commit edilmez):

- `VITE_API_BASE_URL=http://localhost:8080/api/v1`
- `VITE_USE_MOCKS=true`: Tarayıcıda MSW v2 sahte API kipini açar (`src/mocks/browser.js` dinamik yüklenir; gateway kapalıyken geliştirme).
- `VITE_USE_MOCKS=false`: Sahte kod hiç yüklenmez, istekler doğrudan gerçek gateway'e (`http://localhost:8080/api/v1`) gider.

### Hata ve Yavaşlık Senaryolarını Test Etme (`x-mock-scenario`)

`VITE_USE_MOCKS=true` iken istek başlığında `x-mock-scenario` (veya tarayıcı `localStorage.setItem('x-mock-scenario', '<değer>')`) kullanarak hata senaryoları tetiklenebilir:

- `429` (`RATE_LIMITED`), `502` (`COMPLAINT_SERVICE_UNAVAILABLE` — ihbarı `failed` kaydeder), `503` (`ML_UNAVAILABLE`), `504` (`ML_TIMEOUT`), `token_expired` (`401 TOKEN_EXPIRED`), `empty` (boş liste), `slow` (5 sn gecikme).

`npm run check:mocks` komutu `../contracts/openapi/gateway.yaml` içindeki 35 operasyonun tamamının `src/mocks/handlers/*.js` içinde kapsandığını doğrular.

> **Güvenlik notu:** `VITE_` ön ekli değişkenler tarayıcı derlemesine gömülür. API anahtarı veya gizli bilgi (ör. Google Safe Browsing anahtarı) kesinlikle `VITE_` değişkenlerine konmaz.

## Docker ve `docker-compose.yml` Notu (Kişi 2 için)

`frontend/Dockerfile` çok aşamalıdır (Node ile `npm run build`, ardından Nginx ile sunum; SPA yönlendirmesi için `try_files $uri $uri/ /index.html`). Nginx içinde `/api` ters vekili **yoktur**; tarayıcı gateway'e doğrudan `http://localhost:8080` üzerinden gider.

- **Port:** `5173:5173` (kapsayıcı `5173` portunu dinler)
- **Build args:**
  - `VITE_API_BASE_URL=http://localhost:8080/api/v1`
  - `VITE_USE_MOCKS=false` (demo ve entegrasyon için)

```bash
docker build \
  --build-arg VITE_API_BASE_URL=http://localhost:8080/api/v1 \
  --build-arg VITE_USE_MOCKS=false \
  -t fraudshield-frontend .
docker run --rm -p 5173:5173 fraudshield-frontend
```
