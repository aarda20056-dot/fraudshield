# Demo Kontrol Listesi (ORT-07)

Kart: ORT-07 (#67). Her sahne provası ve canlı sunum öncesinde bu liste baştan sona doğrulanır. **Tek bir madde eksikse demo başlatılmaz** (`decisions.md` §11, `docs/demo/k3-demo.md` §3).

Komutlar depo kökünden ve Docker yığını çalışırken çalıştırılır; demo hesap kimlikleri [`db/seed/README.md`](../db/seed/README.md) içindedir.

---

## 1. Demo Öncesi Teknik Kontroller

> **İlk kurulum sırası önemlidir (temiz volume):** Gerçek kipteki `ml-service` etkin kalıpları açılışta MongoDB'deki `scam_patterns` koleksiyonundan okur. Veritabanı boşken tüm yığın birden açılırsa `ml-service is unhealthy` (`scam_patterns koleksiyonunda etkin kalıp yok`) hatasıyla açılmaz. Bu yüzden ilk kurulumda **önce `mongo`, sonra tam `seed`, en son bütün servisler** başlatılır (**C0**). Ayrıca `services/ml-service/models/v1.0/` (`model.joblib`, `metadata.json`) ve `.env` içindeki `SAFE_BROWSING_API_KEY` hazır olmalıdır.
>
> ```bash
> export COMPOSE_PATH_SEPARATOR=';' COMPOSE_FILE='docker-compose.yml;docker-compose.demo.yml'
> docker compose up -d --build --wait mongo
> npm run seed -- --reset
> npm run seed:check
> docker compose up -d --build --wait
> ```
>
> Yanlış sırayla açıldıysa veri silmeden `npm run seed -- --reset` çalıştırılıp `docker compose restart ml-service` yapılır (ya da en çok 1 dk içinde kendiliğinden yeniden dener).
>
> **Demo öncesi kontrol sırası:** Önce **C0** sırasıyla yığın ayağa kaldırılır (**C1–C4**), tam `seed` doğrulanır (**C5**), yığın açıkken eşitleme kuyruğunun erimesi için en az **10 dakika** beklenir (**C6**) ve ancak **ondan sonra** Mailpit temizlenir (**C7**), ardından **C8–C9** doğrulanır.

| # | Madde | Doğrulama Komutu / Yöntemi | Beklenen Sonuç | Sahip |
|---|---|---|---|---|
| **C0** | İlk kurulum sırası (`mongo → seed → servisler`) | `docker compose up -d --build --wait mongo` → `npm run seed -- --reset` → `npm run seed:check` → `docker compose up -d --build --wait` (`docker-compose.demo.yml` ile) | `ml-service` açılışta `scam_patterns` kalıplarını bularak `healthy` olur; kipler `real` / `live` / `VITE_USE_MOCKS=false` sabitlenir | Kişi 2 / Kişi 4 |
| **C1** | Konteynerler ayakta ve sağlıklı | `docker compose ps` | `frontend`, `gateway`, `ml-service`, `link-check`, `notification`, `complaint-soap`, `mongo`, `mailpit` ayakta; healthcheck olanlar `healthy` | Kişi 2 |
| **C2** | `/health` gerçek kiplerde | `curl -s http://localhost:8080/health` | `status: "ok"`, `modes.modelBackend: "real"`, `modes.safeBrowsingMode: "live"`; `services` altında `mongo`, `mlService`, `linkCheck`, `notification`, `complaintSoap` hepsi `"up"` | Kişi 2 |
| **C3** | Ön yüz gerçek gateway'e bağlı | Tarayıcı (`http://localhost:5173`) → Ağ sekmesi ve üst çubuk | `VITE_USE_MOCKS=false` ile derli; üst çubukta yeşil **"Canlı kip"** rozeti görünür, **"Sahte kip etkin"** uyarısı **yok**; API istekleri `:8080/api/v1` adresine gidiyor, service worker (`msw`) devrede değil | Kişi 5 |
| **C4** | SOAP WSDL ve sağlık ayakta | `curl -s "http://localhost:8001/complaint?wsdl"` ve `curl -s http://localhost:8001/health` | WSDL içinde `ComplaintService` tanımlı; `/health` cevabı `{"status":"ok","service":"complaint-soap","mongo":"up"}` | Kişi 3 |
| **C5** | Tam `seed` yüklü (`--reference-only` değil) | `npm run seed -- --reset` ardından `npm run seed:check` | `0 yetim, 0 uyumsuzluk`; `messages` `50.000` kayıtlı, `/admin/stats` dört grafiği dolu | Kişi 4 |
| **C6** | `seed` sonrası en az **10 dakika** eşitleme beklemesi | Yığın açıkken ≥ 10 dk bekleme (tam `seed` ~720 açık ihbar ve ~750 e-posta üretir; gateway kuyruğu dakikada 100 taramayla ~8 dk'da erir) | Eski `seed` ihbarları ilk taramayı bitirmiş olur; sahnede açılan yeni ihbar `GetComplaintStatus` kuyruğunun en önünde ~60 sn içinde güncellenir ve eski bildirim e-postaları durur | Kişi 2 / Kişi 3 / Kişi 4 |
| **C7** | Mailpit gelen kutusu boş (**C6 sonrası** temizlenir) | Mailpit arayüzünden veya `DELETE /api/v1/messages` ile temizle, ardından `curl -s http://localhost:8025/api/v1/info` | `"Messages": 0` (yalnızca `C6` kuyruğu durduktan sonra temizlenmiş) | Kişi 3 |
| **C8** | Demo hesapları temiz (grup yok) | MongoDB kontrolü (`family_groups` içinde `demo.korunan@example.com` / `demo.yakin@example.com` kaydı olmamalı) | Önceden aile grubu yok (`0` grup) — demo aile daveti → kabul ile başlar | Kişi 3 / Kişi 4 |
| **C9** | Hazır yapıştırma girdileri ve yedek terminal | Metin dosyası + açık terminal | **M-SAFE** (`sender: +905550000123` zorunlu) ve `K1-12` gerçek-model mesajları panoya hazır; `advance-status.js` + `grpcurl` + SoapUI yedek komutları hazır | Kişi 1 / Kişi 3 / Kişi 5 |

---

## 2. Sahnede Sorun Çıkarsa (Sahte Kipe Geçilmez)

Canlı modda bir servis düşerse asla `VITE_USE_MOCKS=true`, `MODEL_BACKEND=stub` veya `SAFE_BROWSING_MODE=mock` ayarına dönülmez; ilgili konteyner yeniden başlatılır ve `C1–C2` tekrar kontrol edilir (`docs/demo/k3-demo.md` §2.5):

| Belirti | Kurtarma Komutu / Adımı |
|---|---|
| `503 ML_UNAVAILABLE` veya `services.mlService = down` | `docker compose restart ml-service` → `/health` kontrol et → analizi tekrar gönder |
| `502 COMPLAINT_SERVICE_UNAVAILABLE` veya `services.complaintSoap = down` | `docker compose restart complaint-soap` → `/complaints` üzerinden **Tekrar gönder** (`clientReferenceNo` aynı kaldığı için mükerrer kayıt açmaz) |
| Davet `502` veya Mailpit'e e-posta düşmüyor | `docker compose restart notification mailpit` → davet gitmediyse yeniden gönder, `queued` kaldıysa 30 sn içinde otomatik yeniden denenir |
| Salon interneti Safe Browsing çağrısını kesiyor | Telefon internetine geç; hiç internet yoksa canlı yayını kesip **yedek videoyu** oynat |

---

## 3. Sunum Günü Çanta ve Sahne Listesi (Prova 2)

- [ ] Şarj aleti ve görüntü adaptörü (HDMI / USB-C)
- [ ] Telefon interneti (Safe Browsing canlı API için yedek bağlantı)
- [ ] İlk kurulumda `mongo → tam seed → tüm servisler` sırası (**C0**) izlendi; tam `seed` sıfırlaması (`npm run seed -- --reset`) sunumdan **en az 10-15 dakika önce** çalıştırıldı ve yığın açıkken eşitleme kuyruğu eridikten sonra Mailpit temizlendi (`"Messages": 0`)
- [ ] Ana makinede tarayıcı yakınlaştırması `%125-150`, işletim sistemi bildirimleri (**Rahatsız Etmeyin**) kapalı
- [ ] Yedek dizüstü bilgisayarda aynı `rc` etiketi canlı kiplerle kurulu ve yedek video yerel diskte hazır
- [ ] Sunum slaytlarında herkese görünür GitHub ve Trello bağlantıları mevcut (`docs/instructor-answers.md`)
