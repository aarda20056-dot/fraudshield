# notification

Dahili bildirim servisi (Kişi 3): e-posta (Nodemailer → geliştirmede Mailpit) ve uygulama içi bildirim. Sözleşme: [`docs/notification-contract.md`](../../docs/notification-contract.md).

> **Durum: iskelet (K3-03).** `POST /internal/notifications` gövdeyi doğrular, loglar, sözleşmedeki biçimde **sabit** yanıt döner ve Mailpit'e sabit metinli bir deneme e-postası atar. Alıcı çözümleme, şablon, `notifications` kaydı, yeniden deneme ve okundu uçları K3-06'da gelir. Bu aşamada MongoDB kullanılmaz.

| | |
|---|---|
| Port | 3002 (`PORT`); compose'ta yalnız iç ağda, ana makineye açılmaz |
| Uç | `POST /internal/notifications {eventType, userId, payload}` |
| Sağlık | `GET /health` → `{"status":"ok","service":"notification"}` |

## Sabit yanıt (iskelet)

| İstek | Yanıt |
|---|---|
| Geçerli gövde (üç `eventType`'tan biri) | **202** `{"notificationIds":["6650a0000000000000000141"],"recipientCount":1}` |
| Geçersiz gövde | **400** `{code: "VALIDATION_ERROR", message, details: {issues: [{path, message}]}, requestId}` |

Doğrulama: `eventType` üç değerden biri, `userId` 24 karakterlik ObjectId, `payload` olaya göre zorunlu alanlar ([sözleşme §2](../../docs/notification-contract.md)). Bilinmeyen alan reddedilir; böylece mesaj metni ya da link payload'a sızamaz. Yanıt e-posta gönderimini beklemez; SMTP kapalıyken de 202 döner ve hata loglanır.

Deneme e-postasının alıcısı sabittir (`deneme.alici@fraudshield.local`), konusu Türkçe karakter içerir.

## Çalıştırma

```bash
npm ci                          # depo kökünde: bağımlılıklar kök package-lock.json'dan (npm workspace)
cd services/notification
SMTP_HOST=localhost npm start   # Mailpit ana makinede 1025'i dinliyorsa; yoksa e-posta hatası yalnızca loglanır
npm run lint
npm test                        # 10 test: gerçek HTTP, sahte e-posta taşıyıcısı
```

Compose ile: depo kökünde `docker compose up -d --build mailpit notification`. Mailpit arayüzü: http://localhost:8025.

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `3002` | Dinlenen port |
| `HOST` | `0.0.0.0` | Dinlenen adres |
| `SMTP_HOST`, `SMTP_PORT` | `mailpit`, `1025` | SMTP sunucusu |
| `MAIL_FROM` | `Dolandırıcılık Kalkanı <no-reply@fraudshield.local>` | Gönderen |
| `FRONTEND_BASE_URL` | `http://localhost:5173` | Davet bağlantısının tabanı (K3-06'da kullanılır) |
| `LOG_LEVEL` | `info` | |

## curl ile deneme

Servis compose'ta ana makineye açık değildir; komutlar konteynerin içinden ya da servis ana makinede çalışırken koşulur.

```bash
curl -s -i -X POST http://localhost:3002/internal/notifications \
  -H 'Content-Type: application/json' -H 'X-Request-Id: demo-1' \
  -d '{"eventType":"HIGH_RISK_DETECTED","userId":"6650a0000000000000000001","payload":{"messageId":"6650a0000000000000000051","riskScore":92,"riskLevel":"high","label":"fraud"}}'
# HTTP/1.1 202 Accepted
# {"notificationIds":["6650a0000000000000000141"],"recipientCount":1}

curl -s -X POST http://localhost:3002/internal/notifications \
  -H 'Content-Type: application/json' \
  -d '{"eventType":"NOPE","userId":"6650a0000000000000000001","payload":{}}'
# 400 {"code":"VALIDATION_ERROR", ...}
```

Compose içinden: `docker compose exec notification node -e "fetch('http://127.0.0.1:3002/health').then((r) => r.text()).then(console.log)"`.

## Loglar

pino, JSON satırları. Her istek `requestId` (gateway'in `X-Request-Id` başlığı), `eventType`, `userId` ve payload ile loglanır; davet token'ı loglanmaz.
