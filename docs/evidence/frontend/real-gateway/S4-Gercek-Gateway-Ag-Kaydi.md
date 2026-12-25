# S4 ve S6 · Gerçek ön yüz ve Gateway kanıtı

Ana dal 70d39e9. İzole Compose. Ön yüz gerçek Gateway ile derlendi; tarayıcıda Canlı kip ve Gerçek Gateway doğrulandı.
Service worker kaydı ve controller yoktu. Ağ kayıtları Edge Playwright yanıt olaylarından alındı; istek gövdeleri, belirteçler ve başlıklar kayda yazılmadı.

Kip göstergesi {"frontend":"Gerçek Gateway","ml":"Gerçek ML Modeli","safeBrowsing":"Canlı Safe Browsing"}

| Metot | Gateway yolu | HTTP | Service worker |
| --- | --- | ---: | --- |
| POST | /api/v1/auth/login | 200 | yok |
| GET | /health | 200 | yok |
| GET | /api/v1/notifications | 200 | yok |
| POST | /api/v1/messages/analyze | 200 | yok |
| GET | /api/v1/education-contents | 200 | yok |

Analiz isteği ae0b0d0d-8f13-42cd-a9c8-01984a4758b9. Model v1.0, risk skoru 100, malicious / safe_browsing.

Görüntüler: S4-canli-kip.png ve S6-analiz-teknik-ayrinti.png.
