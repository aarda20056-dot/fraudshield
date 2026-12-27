# Yeni panel görüntüleri ve adres kuralları kaydı

K2-12 (#24) SOA raporu için, #259 (panel tasarımı) ve #261 (adres kuralları) birleştikten sonra alındı.

| | |
|---|---|
| Kod | `main` ad2e86a |
| Tarih | 2026-12-27 |
| Kip | `MODEL_BACKEND=real` (`v1.0`), `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false` |
| Ortam | Compose yığını, başsız Chrome, açık tema, 1366 px genişlik |
| Veri | Bu çekim için açılan `user` hesabı, uydurma mesaj ve gönderen |

| Dosya | Ne gösterir |
|---|---|
| [`01-analiz-sonucu.png`](01-analiz-sonucu.png) | Google'ın test adresini taşıyan mesajın sonucu, "Canlı kip" göstergesi |
| [`02-teknik-ayrinti.png`](02-teknik-ayrinti.png) | Aynı analizin Teknik ayrıntı paneli: beş adım, `safe_browsing` kaynağı |
| [`03-adres-uyarisi.png`](03-adres-uyarisi.png) | Safe Browsing'in listelemediği, banka adını taklit eden adres |
| [`04-ihbar-soap-zarfi.png`](04-ihbar-soap-zarfi.png) | `01`'deki mesajın ihbarı: durum geçmişi, SOAP istek ve yanıt zarfları |
| [`05-address-rules.json`](05-address-rules.json) | Aynı cümlede beş farklı adres için `POST /api/v1/messages/analyze` yanıtından alınan alanlar |

`05` için mesaj metni hep `Merhaba, detaylar burada: <adres>` biçimindedir ve gönderen verilmemiştir. `address` ve `http` alanları kayıt sırasında eklendi, diğerleri yanıttan alındı.
