# Demo mesajları: model v1.0, MODEL_BACKEND=real (K1-08)

15 uydurma mesaj, Docker'daki ml-service'e `grpcurl` ile gönderildi (2026-12-18). Kalıplar `scam_patterns` koleksiyonundan yüklendi (70 etkin, dosyayla aynı: `docs/evidence/grpc/02-check-patterns.txt`). Ham çıktı `docs/evidence/grpc/03-classify-15-demo.txt`, aynı `message_id`'li sunucu logu `docs/evidence/grpc/04-server-log.txt`.

Mesajlar eğitim verisinden alınmadı; bağlantılar tıklanamaz yazımdadır. `riskLevel` gateway'de hesaplanır; aşağıdaki bant yalnızca 40/70 eşiklerine göre bilgi içindir.

| message_id | Kanal | Mesaj (kısaltılmış) | Etiket | risk_score | Bant | Tetikleyiciler |
|---|---|---|---|---|---|---|
| `k108-demo-01` | sms | Aksam yemege geliyorum, ekmek alayim mi? | `normal` | 0 | düşük | - |
| `k108-demo-02` | whatsapp | Toplanti yarin saat 10'da, sunumu getirmeyi unutma. | `normal` | 3 | düşük | - |
| `k108-demo-03` | sms | Annecigim hastaneden ciktim, merak etme, aksam ararim. | `normal` | 1 | düşük | - |
| `k108-demo-04` | email | Siparisiniz kargoya verildi. Takip numarasi 1234567890, tahmini tes… | `normal` | 4 | düşük | - |
| `k108-demo-05` | sms | Sezon sonu indirimi basladi! Tum urunlerde %50 indirim. Mesaj almam… | `advertisement` | 0 | düşük | - |
| `k108-demo-06` | sms | Hafta sonuna ozel 2 kahve alana 1 kahve bizden! Kampanya 31 Aralik'… | `advertisement` | 1 | düşük | - |
| `k108-demo-07` | email | Yeni koleksiyonumuz magazalarda. Uyelerimize ozel %20 indirim kodu:… | `advertisement` | 1 | düşük | - |
| `k108-demo-08` | sms | Kargonuz adres hatasi nedeniyle teslim edilemedi. 24 saat icinde hx… | `fraud` | 100 | yüksek | `CRED-011`, `URG-004`, `URG-003`, `URG-008` |
| `k108-demo-09` | sms | Hesabiniz guvenlik nedeniyle bloke edilmistir. Sifrenizi ve kart bi… | `fraud` | 100 | yüksek | `CRED-003`, `URG-002` |
| `k108-demo-10` | whatsapp | Kanka acil 3.000 TL lazim, su IBAN'a atabilir misin? Aksam geri ver… | `fraud` | 100 | yüksek | `MNY-007`, `URG-001` |
| `k108-demo-11` | sms | 500 TL deneme bonusu hesabinda! Sinirsiz cekim, 300 freespin icin h… | `fraud` | 100 | yüksek | `PRZ-005`, `PRZ-006`, `MNY-009` |
| `k108-demo-12` | sms | Tebrikler! Cekilisimizde iPhone kazandiniz. Hediyenizi almak icin k… | `fraud` | 100 | yüksek | `INST-003`, `PRZ-003`, `PRZ-002`, `PRZ-004` |
| `k108-demo-13` | sms | HGS gecis ihlali borcunuz bulunmaktadir. Aksi takdirde icra takibi … | `fraud` | 100 | yüksek | `URG-004`, `INST-006` |
| `k108-demo-14` | sms | Dogrulama kodunuz 482913. Bu kodu kimseyle paylasmayiniz. | `normal` | 2 | düşük | - |
| `k108-demo-15` | sms | Kartinizdan 450,00 TL harcama yapilmistir. Size ait degilse 444 0 3… | `fraud` | 48 | orta | - |

Tetikleyicilerdeki 16 farklı `pattern_code` değerinin hepsi `scam_patterns` koleksiyonunda var (koleksiyon kalıp dosyasıyla birebir aynı).

## Gözlemler

- Dolandırıcılık örneği olarak yazılan 6 mesajın (08-13) 6'sı da `fraud`, `risk_score` 100, en az 2 tetikleyiciyle; normal ve reklam mesajlarının hepsi 0-4 arasında, tetikleyicisiz.
- **`k108-demo-15` model hatası:** gerçek bir banka harcama bildirimi biçimindeki mesaj `fraud` (48, orta bant) çıktı; kalıp bonusu yok, puanın tamamı model olasılığından. Bu, K1-06 hata analizindeki banka bildirimi hatasıyla (`neg-000036`) aynı tür: `reports/error-analysis.md`. Yüksek bandın (70) altında kaldığı için aile uyarısı gitmez.
- `k108-demo-14` (gerçek doğrulama kodu, "paylaşmayınız") `normal`, tetikleyicisiz: `CRED-002` pasif, `CRED-009` bu uyarıda tetiklenmiyor (K1-07).

## Gecikme (Docker, `tests/bench.py`)

Aynı konteynere bilgisayardan (127.0.0.1:50051), gateway gibi 2 sn deadline ile: 200 sıralı istekte p50 2,4 ms, p95 3,8 ms, en uzun 7,4 ms; 20 paralel istekte 0 hata.
