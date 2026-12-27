# ORT-08: yalnız README ile temiz kurulum denemesi
# Tarih: 2026-12-26, main 863049b, herkese açık depodan temiz klon, boş volume, Windows 11, Node 24, Git Bash
# Deneyen: Kişi 3. Karttaki madde ayrıca bir kişinin kendi makinesinde kurmasını ister; bu dosya onun yerine geçmez.
# Fark: aynı makinedeki öbür yığınla çakışmasın diye proje adı ve mongo konteyner adı değiştirildi.

## 1. Eski README ile

.env.example kopyalandı, parolalar ve JWT_SECRET dolduruldu, bütün servisler açıldı (stub/mock):
  docker compose up -d --build --wait            çıkış 0, sekiz konteyner healthy, GET /health "ok"
  POST /auth/register 201, POST /auth/login 200
  POST /messages/analyze 403 FORBIDDEN           → README seed adımını yazmıyordu; roller seed ile gelir
  npm run seed -- --reset                        hata: paketler kurulu değil → README npm ci adımını yazmıyordu
npm ci ve seed'den sonra POST /messages/analyze 200.

Gerçek model, boş veritabanı:
  MODEL_BACKEND=real ... docker compose up -d --build --wait    çıkış 1, ml-service unhealthy
  ml-service: "scam_patterns koleksiyonunda etkin kalıp yok (seed çalıştı mı?)"

docker-compose.demo.yml, SAFE_BROWSING_API_KEY boş:
  çıkış 1, "set SAFE_BROWSING_API_KEY in .env for the live demo"

## 2. Düzeltilen README ile (gerçek model v1.0, volume ve node_modules silinerek)

npm ci 0
config 0
--- yanlis sira ve kurtarma
seed'siz yigin 1
seed 0
up 0
POST /messages/analyze 200 fraud
dolu veritabaninda seed 1
seed başarısız: users koleksiyonunda 198 belge var: hacim verisi iki kez yazılmasın diye --reset ile çalıştırın
--- dogru sira
mongo 0
seed 0
yigin 0
{"status":"ok","modes":{"modelBackend":"real","safeBrowsingMode":"mock"},"modelVersion":null,"services":{"mongo":"up","mlService":"up","linkCheck":"up","notification":"up","complaintSoap":"up"}}
POST /auth/register 201 
POST /auth/login 200 
POST /messages/analyze 200 fraud
toplam 89s

## Denenmeyen

- SAFE_BROWSING_MODE=live: bu makinede anahtar yok. docker-compose.demo.yml bu yüzden yalnız hata iletisine kadar denendi.
- macOS ve Linux.
