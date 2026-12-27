# Demo girdisi: Kişi 3 adımları, kontrol listesi ve soru notları (K3-12)

Kart: K3-12 (#36). Yazan Kişi 3. Demo senaryosunun ve kontrol listesinin sahibi ORT-07'dir (Kişi 5; `docs/demo-script.md`, `docs/demo-checklist.md`). Bu dosya o iki belgeye girdi verir: Kişi 3 halkasının adımları, demo öncesi denetimleri ve hoca sorularına kısa yanıtlar. §5, SOA sunumundaki S2 ve S3 slaytlarının konuşma notlarıdır (ORT-06, #66).

Kurallar ([`decisions.md`](../decisions.md) §11, §13.6; #36):

- Demo gerçek kiplerle yapılır: `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false`. SOAP gerçek HTTP ve WSDL üzerinden çalışır.
- Sorun çıkarsa sahte kipe geçilmez. Düşen servis yeniden başlatılır (§3).
- `STATUS_STEP_SECONDS` varsayılan 60'ta kalır. Durum değişimi sahnede elle ilerletme betiğiyle tetiklenir.
- Demo "aile daveti → kabul" adımıyla başlar. Bu yüzden demo hesapları arasında önceden aile grubu olmamalıdır.

Süreler bir provadan ölçülmedi, tahmindir **(öneri)**. Prova 1'de ölçülüp güncellenir.

## 1. Ana dalın durumu

Bu dosya `main`'e göre yazıldı (son denetim: 2026-12-26). Kişi 3 adımlarının hepsi `main`'de gerçek veriyle çalışır: aile grubu ve davet, bildirim merkezi, "Yakınlarımın uyarıları", ihbar ve ham SOAP zarfı, `/health` içindeki servis ve kip alanları.

Gerçek model de `main`'dedir (K1-08, #213). Kişi 3 adımları gerçek kiplerle (`real`, `live`) uçtan uca takımda geçti (13/13, #64). Demo makinesinde iki şey elle hazırlanır, git'e girmez: `services/ml-service/models/v1.0/` klasörü (`model.joblib` ve `metadata.json`, Kişi 1'den) ve `.env` içinde `SAFE_BROWSING_API_KEY`. Biri eksikse K5 geçmez. Model dosyaları tam olarak `models/v1.0/` altında durmalıdır; bir üst klasöre kopyalanırsa ml-service `model.joblib yok` logu ile açılmaz.

**İlk kurulumda sıra önemlidir: önce mongo, sonra seed, en son yığın.** Gerçek kipteki ml-service kalıpları açılışta veritabanından okur. Veritabanı boşken bütün yığın birden açılırsa komut `ml-service is unhealthy` diyerek çıkış kodu 1 verir (2026-12-26'da boş volume ile denendi; log: `scam_patterns koleksiyonunda etkin kalıp yok`). Komutlar Git Bash'te, depo kökünde, `npm ci` sonrası:

```bash
export COMPOSE_PATH_SEPARATOR=';' COMPOSE_FILE='docker-compose.yml;docker-compose.demo.yml'   # bu terminalde kipleri sabitler
docker compose up -d --build --wait mongo
npm run seed -- --reset
docker compose up -d --build --wait
```

- `COMPOSE_FILE` satırı bu belgedeki bütün `docker compose` komutlarının demo kipleriyle çalışmasını sağlar. O olmadan verilen bir `docker compose up -d`, konteynerleri `.env`'deki kiplerle yeniden kurar; `.env`'de `stub`/`mock` yazıyorsa demo sahte kipe düşer. `restart` ve `exec` kipi değiştirmez.
- Yanlış sırayla açıldıysa veri silmeye gerek yoktur: seed'i yükleyin, ml-service kendiliğinden yeniden dener (denemeler arası en çok 1 dk) ya da `docker compose restart ml-service`.
- Bundan sonra yaklaşık 10 dakika beklenir, Mailpit en son temizlenir (§3, "Sıra").

## 2. Kişi 3 adımları (ORT-07 senaryosuna)

### 2.1 Ön koşullar

- §3'teki kontrol listesinin bütün maddeleri geçti.
- Ekranda dört pencere hazır:
  - **Tarayıcı 1:** korunan kişi, `demo.korunan@example.com` ile girişli, `/family` açık.
  - **Tarayıcı 2** (ayrı profil): yakın, `demo.yakin@example.com` ile girişli. Daveti kabul eden kişi davetin gönderildiği adresle girmiş olmalı, yoksa 403 `FAMILY_INVITE_EMAIL_MISMATCH` alınır (`gateway/src/modules/family/handlers.js`).
  - **Mailpit:** http://localhost:8025, gelen kutusu boş.
  - **Terminal:** depo kökünde, elle ilerletme komutu yazılmış, yalnız ihbar numarası eksik.
- Demo hesaplarının giriş bilgileri `db/seed/README.md` "Demo hesapları" bölümündedir. Burada tekrarlanmaz.
- Örnek mesaj metni yazılmaz, yapıştırılır. Metinler ORT-07'nin girdi dosyasındadır (Kişi 1); entegrasyon senaryosundaki M1 aynı amaçlıdır ([`integration-scenario.md`](../integration-scenario.md)).

### 2.2 Adımlar

| # | Kim / nerede | Adım | Beklenen | Süre (öneri) |
|---|---|---|---|---|
| A1 | Korunan, Tarayıcı 1 | Ailem → grup kur (`POST /family-groups {name}`) | 201; korunan kişi `protected` üye | 20 sn |
| A2 | Korunan, Tarayıcı 1 | `demo.yakin@example.com` adresine davet (`POST /family-groups/:id/invites {email}`) | 201; bekleyen davet listede; yanıtta token yok | 20 sn |
| A3 | Yakın, Mailpit → Tarayıcı 2 | Davet e-postasını açar, `/family/invites/<token>` bağlantısına tıklar, kabul eder (`POST /family-invites/:token/accept`) | Mailpit'te Türkçe davet e-postası; kabulde 200, yakın `guardian` olur | 40 sn |
| A4 | Korunan, Tarayıcı 1 | Analiz ekranına fraud mesajını yapıştırır (`POST /messages/analyze`) | `label = fraud`, `riskLevel = high`; Teknik ayrıntı panelinde `steps[]` içinde `notify`; `familyNotified = true` | 40 sn |
| A5 | Yakın, Tarayıcı 2 ve Mailpit | Uyarıyı gösterir | Mailpit'te yakına "Yakınınıza şüpheli bir mesaj geldi" e-postası, mesaj metni ve link **yok**; bildirim zili en geç 30 sn içinde (ön yüz 30 sn'de bir yoklar) ve "Yakınlarımın uyarıları" listesinde uyarı | 40 sn |
| A6 | Korunan, Tarayıcı 1 | Analiz sonucundan "İhbar et" (`POST /complaints {messageId}`) | 201; `complaintNo` `CMP-<yıl>-<8 karakter>`, durum `received`; ihbar detayında Teknik ayrıntı panelinde ham SOAP isteği ve yanıtı | 30 sn |
| A7 | Terminal | Kurum durumunu elle ilerletir (§2.3) | `CMP-…: RECEIVED → IN_REVIEW (…)` | 10 sn |
| A8 | Anlatım, sonra Tarayıcı 1 ve Mailpit | Eşitleme turu için **en çok 60 sn** beklenir; bu sırada SOAP ve eşitleme işi anlatılır (§2.4) | Korunan kişiye "İhbarınızın durumu değişti" e-postası; bildirim zilinde aynı bildirim (+ en çok 30 sn yoklama); ihbar detayında durum `in_review` | 60-90 sn |

Toplam: yaklaşık 4-5 dk **(öneri)**. ORT-07'nin 6-8 dakikalık hedefinde admin panosu gibi öteki halkalara yer kalır.

### 2.3 Durum değişimini tetikleme

```bash
docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX
```

Komut `services/complaint-soap/README.md` "Durum zamanlayıcısı" bölümündendir. Betik kaydı bir sonraki duruma geçirir ve sonucu tek satırla basar. Kayıt yoksa ya da son durumdaysa çıkış kodu 1 olur.

- `complaintNo` A6'da ekranda görünür. Ekrandan okunamazsa son ihbar §3'teki mongosh komutuyla (K6/K7 bloğundaki bağlantıyla) şöyle bulunur:

  ```js
  db.complaints.find({}, { complaintNo: 1, status: 1 }).sort({ createdAt: -1 }).limit(1)
  ```

- **Zamanlayıcıyla yarış.** `STATUS_STEP_SECONDS=60` olduğu için kurum zamanlayıcısı kaydı ihbardan 60-70 sn sonra kendisi de `IN_REVIEW` yapar (`services/complaint-soap/src/scheduler.js`). Betiği A6'dan hemen sonra çalıştırın: yeni ihbar eşitlemede sıranın başındadır, ilk turda sorulur. İlk tur ihbarı `received` görürse ihbar sıranın sonuna geçer; seed'in açık ihbarları henüz erimemişse yeniden sorulması dakikalar alır (§3, "Sıra"). Geç kalınırsa betiğin çıktısı `IN_REVIEW → RESOLVED` olur; bu da geçerli bir gösterimdir. Eşitleme turu kurumu `RESOLVED` görürse `complaints.status` doğrudan `resolved` olur, `statusHistory[]` bir satır büyür ve bildirim "sonuçlandı" der (`gateway/src/jobs/complaintStatusSync.js`).
- `REJECTED` göstermek istenirse: `docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX REJECTED`.

### 2.4 60 sn'lik bekleme için anlatım notu

Gateway'deki eşitleme işi 60 sn'de bir açık ihbarlar için `GetComplaintStatus` çağırır (`SYNC_INTERVAL_MS`). Bekleme en çok 60 sn'dir. Bu sürede şunlar gösterilebilir **(öneri)**:

1. `http://localhost:8001/complaint?wsdl`: `ComplaintService`, iki operasyon, `ComplaintFault`.
2. İhbar detayındaki ham SOAP zarfı: `CreateComplaint` isteği ve `CreateComplaintResponse` yanıtı.
3. `clientReferenceNo` = ihbar edilen mesajın kimliği; aynı mesaj ikinci kez ihbar edilince gateway 409 `COMPLAINT_ALREADY_EXISTS` döner, kurumda ikinci kayıt açılmaz.
4. Tur bitince: `complaints.statusHistory[]` yeni satır, `COMPLAINT_STATUS_CHANGED` bildirimi ihbarı yapana (yakına değil).

### 2.5 Sahnede sorun çıkarsa

Sahte kipe geçilmez. Servis yeniden başlatılır, `/health` yeniden denetlenir:

| Belirti | Komut |
|---|---|
| İhbar 502 `COMPLAINT_SERVICE_UNAVAILABLE` ya da `services.complaintSoap = down` | `docker compose restart complaint-soap`, sonra ihbar "Tekrar gönder" ile yeniden denenir. Aynı `clientReferenceNo` kurumda ikinci kayıt açmaz |
| Davet 502 `NOTIFICATION_SERVICE_UNAVAILABLE`; e-posta gelmiyor | `docker compose restart notification`; davet geri alındığı için yeniden gönderilir |
| E-posta Mailpit'e düşmüyor ama davet 201 döndü | `docker compose restart mailpit`; kayıt `queued` kalır, notification 30 sn'lik turda yeniden dener (+1 dk, +5 dk) |
| Durum değişmiyor | `docker compose logs gateway \| grep "complaint status sync"`: açılışta `complaint status sync is off` uyarısı varsa iş hiç başlamamıştır (`COMPLAINT_SOAP_URL` ya da `MONGO_URI` yok, `gateway/src/server.js`). Tur yalnız değişiklik ya da Fault olunca log yazar; `institution_complaints` kaydının durumu betikle değiştiyse bir sonraki turu bekleyin |

Her yeniden başlatmadan sonra: `docker compose ps` ile `healthy`, sonra §3 K5.

## 3. Demo öncesi kontrol listesi

#36'daki maddeler. Her madde bir komutla doğrulanır. Tek madde eksikse demo başlamaz (ORT-07). Komutlar depo kökünde, Git Bash'te, yığın açıkken çalışır.

**Sıra:** seed (K6) → en az 10 dakika yığın açık bekleme → Mailpit temizliği (K4) → ötekiler. Tam seed yaklaşık 750 açık ihbar bırakır, eşitleme turda 100 tanesini sorar; 2026-12-26 ölçümünde kuyruk seed'den yaklaşık 8 dakika sonra bitti. Bu sürede eski ihbarların e-postaları Mailpit'e düşmeye devam eder (500'den fazla). Kuyruk bitmeden yapılan denemede hemen elle ilerletilen ihbar 46 sn'de görüldü, zamanlayıcıya bırakılan ihbar ise 6 dk 48 sn sonra ve `in_review` atlanıp doğrudan `resolved` olarak geldi. Ortak listedeki karşılığı: [`demo-checklist.md`](../demo-checklist.md) C5-C7.

Komutlardaki `<parola>` `.env` içindeki değerdir; buraya yazılmaz. mongosh komutları kök kullanıcının parolasını mongo konteynerinin kendi ortam değişkeninden (`MONGO_INITDB_ROOT_PASSWORD`, `db/docker-compose.mongo.yml`) okur, parola komut satırına girmez.

| # | Madde | Doğrulama komutu | Beklenen |
|---|---|---|---|
| K1 | Yığın ayakta | `docker compose ps` | frontend, gateway, ml-service, link-check, notification, complaint-soap, mongo, mailpit çalışıyor; sağlık denetimi olanlar `healthy` |
| K2 | `?wsdl` açılıyor | `curl -s "http://localhost:8001/complaint?wsdl" \| grep -c 'wsdl:service name="ComplaintService"'` | `1` |
| K3 | complaint-soap sağlıklı | `curl -s http://localhost:8001/health` | `{"status":"ok","service":"complaint-soap","mongo":"up"}` |
| K4 | Mailpit temiz (seed'den ≥ 10 dk sonra) | `curl -s http://localhost:8025/api/v1/info` | `"Messages":0` |
| K5 | `/health` kipleri canlı, servisler dolu | `curl -s http://localhost:8080/health` | `modes.modelBackend = "real"`, `modes.safeBrowsingMode = "live"`; `services` altında `mongo`, `mlService`, `linkCheck`, `notification`, `complaintSoap` hepsi `"up"`. `modelVersion` ilk analizden önce `null` olabilir, sorun değildir |
| K6 | Tam seed (`--reference-only` değil) | `npm run seed:check` ve aşağıdaki mongosh denetimi | `SONUÇ: 0 yetim, 0 uyumsuzluk`; `messages` 50.000 (`db/seed/README.md`) |
| K7 | Demo hesapları hazır, aralarında aile grubu yok | Aşağıdaki mongosh denetimi | `demoHesap: 2`, `aileGrubu: 0` |
| K8 | `STATUS_STEP_SECONDS` varsayılanda | `docker compose exec complaint-soap printenv STATUS_STEP_SECONDS` | `60` |
| K9 | Elle ilerletme betiği konteynerde | `docker compose exec complaint-soap node scripts/advance-status.js` | Kullanım satırı, çıkış kodu 2 (argüman yok) |
| K10 | Veritabanı doğrulayıcıları güncel `main` ile aynı | `docker cp db/init/01-collections.js fraudshield-mongo:/tmp/01-collections.js` sonra `docker compose exec -T mongo sh -c 'mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield --file /tmp/01-collections.js'` | Son satır `toplam: 23 collection + 1 timeseries`; veri silinmez, betik tekrar çalıştırılabilir |
| K11 | Bildirim zili temiz | Korunan ve yakın hesapta bildirim merkezi → "Tümünü okundu say" (10 dk'lık beklemeden sonra) | İki hesapta okunmamış bildirim 0. Seed ve erime kuyruğu demo hesaplarına da bildirim yazar (denemede akıştan sonra korunanda 15, yakında 5 okunmamış sayıldı) |

**K6 ve K7 için mongosh denetimi** (yalnız okur):

```bash
docker compose exec -T mongo sh -c 'mongosh --quiet -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield' <<'JS'
const emails = ['demo.korunan@example.com', 'demo.yakin@example.com'];
const ids = db.users.find({ email: { $in: emails } }).toArray().map((u) => u._id);
printjson({
  demoHesap: ids.length,
  aileGrubu: db.family_groups.countDocuments({ $or: [{ 'members.userId': { $in: ids } }, { 'invites.email': { $in: emails } }] }),
  mesaj: db.messages.estimatedDocumentCount(),
  sablon: db.notification_templates.countDocuments(),
});
JS
```

Beklenen (tam seed'den hemen sonra): `demoHesap: 2`, `aileGrubu: 0`, `mesaj: 50000`, `sablon: 6`. `mongosh` çıktısında `fraudshield>` satırları da görünür, normaldir.

**Demo makinesi (2026-12-27, 16.38):** K1-K11'in hepsi `real` / `live` kipte, tam seed ile geçti. A1-A8 aynı gün ayrı bir yığında tarayıcıda denendi, sekizi de geçti ([`06-tarayici-akisi-real-live.txt`](../evidence/e2e/06-tarayici-akisi-real-live.txt)). İkisi de ORT-07'deki ekip provasının yerine geçmez; liste sunumdan hemen önce yeniden koşulur.

**Önceki deneme (2026-12-26):** K1-K4 ve K6-K10 ayrı bir yığında, gerçek model (`v1.0`) ve tam seed ile çalıştırıldı, beklenen değerler alındı. K5'te bütün servisler `up`, `modelBackend` `real` idi; `safeBrowsingMode` `mock` kaldı, çünkü makinede Safe Browsing anahtarı yoktu. K5'in `live` kısmı ve K11 provada denetlenir. Aynı yığında §2.2'nin A1-A8 adımları demo hesaplarıyla ve M1 metniyle API üzerinden koştu: `fraud`, `high`, `familyNotified: true`; elle ilerletilen durum 45 sn sonra `in_review` oldu ve bildirimi geldi. Ekran adımları bu denemede yoktur.

**Bir madde tutmazsa:**

| Madde | Düzeltme |
|---|---|
| K4 Mailpit dolu | Mailpit arayüzünde (8025) bütün iletileri silin ya da `curl -s -X DELETE http://localhost:8025/api/v1/messages` (`ok` döner). Birkaç dakika sonra yine doluyorsa seed kuyruğu bitmemiştir, bekleyip yeniden silin |
| K5 kip `stub` / `mock` | Model klasörü ve `SAFE_BROWSING_API_KEY` yerindeyse §1'deki `COMPOSE_FILE` satırı ve `docker compose up -d --build --wait`; üç kipi `real`, `live` ve `false` olarak sabitler. Anahtar boşsa komut baştan `set SAFE_BROWSING_API_KEY in .env` hatası verir |
| K5 `mlService: down` | `docker compose logs ml-service \| tail -3`. `etkin kalıp yok` → seed; `model.joblib yok` → dosyaların yeri `models/v1.0/` |
| K6 seed eksik ya da K7'de aile grubu var | `npm run seed -- --reset` (tam seed; `db/seed/README.md`), sonra `npm run seed:check` ve K7 yeniden. **Ardından 10 dakikalık bekleme yeniden başlar**, bu yüzden K6 ve K7'ye sunumdan en az 15 dakika önce bakın. `--reset` 22 koleksiyonu boşaltır; demo hesapları yeniden oluşur ve seed onları hiçbir gruba koymaz |
| K10 atlanırsa | Volume eski bir şemayla kurulduysa yeni alan kuralları veritabanına gelmez. 2026-12-18 provasında `messages.sender = null` eski doğrulayıcıya takıldı, analiz 500 döndü (gateway logunda `Document failed validation`, kod 121). K10 komutu bunu veri silmeden düzeltir |
| K8 değer farklı | `.env` içindeki `STATUS_STEP_SECONDS` satırını silin ya da `60` yapın, `docker compose up -d complaint-soap` |
| Herhangi bir servis `down` | §2.5'teki yeniden başlatma komutu |

## 4. Olası hoca soruları ve kısa yanıt notları

Kaynaklar parantez içindedir. Yanıtlar kısa tutuldu; ayrıntı [`docs/report/soa-k3.md`](../report/soa-k3.md) içindedir.

### 4.0 Bir bakışta

Sahnede önce bu cümle söylenir, ekran açılır; ayrıntı yalnız sorulursa verilir.

| Soru | Tek cümle | Gösterilecek yer |
|---|---|---|
| Neden SOAP? | Karşı taraf bir kurumu temsil ediyor; kurumlar arasında sözleşmenin tek, resmî ve makinece okunur olması gerekir, WSDL bunu verir. | `http://localhost:8001/complaint?wsdl` |
| Bu servis gerçek mi? | Protokol gerçek, kurum simülasyon: WSDL, zarf ve HTTP gerçek; ihbarı inceleyen kurum yok. | İhbar detayı → Teknik ayrıntı → ham SOAP zarfı |
| `clientReferenceNo` ne? | İhbar edilen mesajın kimliği; aynı ihbar iki kez gönderilse de kurumda tek kayıt açılır. | Ham zarftaki alan, WSDL'deki açıklaması |
| Fault'u göster | Zorunlu alan eksikse `INVALID_REQUEST` kodlu `ComplaintFault` döner. | SoapUI projesi ya da [`05-fault-invalid-request.txt`](../evidence/soap/05-fault-invalid-request.txt) |
| Neden üç protokol? | Seçimi karşı taraf belirledi: tarayıcı için REST, Python servisi için gRPC, kurum için SOAP. | [`protocol-comparison.md`](../protocol-comparison.md) §9 |
| Kurum kapanırsa? | Kullanıcı 502 görür, ihbar kaybolmaz; aynı numarayla yeniden gönderilir. | "Tekrar gönder" düğmesi |
| Aile üyesi mesajımı okur mu? | Hayır, yalnız uyarıyı görür; metin ancak kişi izin verirse paylaşılır. | "Yakınlarımın uyarıları" |

### 4.1 Ayrıntılı yanıtlar

**Neden SOAP?**
SOA isteri SOAP ile iletişim istiyor ([`instructor-answers.md`](../instructor-answers.md), soru 3). Kurum ihbar sistemleri çoğunlukla WSDL ile tanımlı SOAP servisleridir; benzetim bu biçimi taklit eder ([`soa-layers.md`](../soa-layers.md) §6). WSDL operasyonları, alan kısıtlarını ve hata sözleşmesini tek, makinece okunur dosyada verir. İhbar seyrek bir işlem olduğu için SOAP zarfının ek boyutu önemsizdir; ölçümler [`protocol-comparison.md`](../protocol-comparison.md) §3-§4'tedir.

**Neden hepsi REST değil? Hangisi en hızlısı?**
Aynı ihbar isteği REST'te 300, SOAP'ta 669, Protobuf'ta 220 bayttır. Gerçek modelle 100'er çağrıda ortalama: mesaj analizi (REST) 15,2 ms, `ClassifyMessage` (gRPC) 3,0 ms, `GetComplaintStatus` (SOAP) 2,4 ms. Bu bir hız sıralaması **değildir**, uçlar farklı iş yapar: REST ucu beş adımlık analizi yürütür, SOAP ucu tek kayıt okur. Bizde protokolü hız değil karşı taraf belirledi (`protocol-comparison.md` §4, §7, §8).

**SOAP gerçek mi, yoksa sahte mi?**
Gerçek. Gateway istemciyi WSDL dosyasından üretir ve HTTP üzerinden `POST /complaint` çağırır (`gateway/src/clients/complaintSoapClient.js`). Sahte yol yoktur. SoapUI aynı WSDL'yi içe aktarıp servisi çağırır (`services/complaint-soap/soapui/`).

**Simülasyonun sınırı ne?**
Benzetim yalnızca kurumun iç işleyişindedir: ihbarı inceleyen bir insan yok, durum zamanlayıcıyla (60 sn) ya da elle ilerletme betiğiyle ilerler. Sözleşme, zarf, HTTP taşıması, hata modeli ve veritabanı kaydı gerçektir. Kurum gerçek bir kuruma bağlı değildir; kendi koleksiyonu (`institution_complaints`) ve kendi DB kullanıcısı (`complaint_soap_rw`) vardır, gateway'in koleksiyonlarına dokunmaz (`decisions.md` §13.7). Simülasyon ders isterine uygundur: ister yalnız "SOAP ile iletişim" der, dışarıdan hazır servis istemez ([`instructor-answers.md`](../instructor-answers.md), soru 3).

**Gerçek bir kuruma bağlansaydı ne değişirdi?**
Kurum kendi WSDL'ini verirdi. Gateway'de SOAP çağrılarının tek yeri `complaintSoapClient.js`'tir: alan eşlemesi ve uç adresi orada, kurum durum adlarının karşılığı eşitleme işinde değişir. İhbar süreci ve ön yüz aynı kalır. Eklenmesi gerekenler: TLS, kurumun istediği kimlik doğrulama (ör. WS-Security ya da istemci sertifikası) ve gerçek ağ gecikmesine göre zaman aşımı. Bunlar projede yok; servis yalnız yerelde (`127.0.0.1`) yayımlanır (`protocol-comparison.md` §8).

**clientReferenceNo ne işe yarıyor?**
İhbar edilen mesajın kimliğidir ve tekrar anahtarıdır. Aynı değerle ikinci `CreateComplaint` yeni kayıt açmaz, ilk kaydın numarasını döndürür (WSDL `wsdl:documentation`). Gateway yanıt alamadığı ya da `failed` olan bir ihbarı güvenle yeniden gönderebilir. Kural benzersiz indeksle korunur; eşzamanlı 10 istekte tek kayıt kaldığı testle gösterildi (`services/complaint-soap/test/mongo.integration.test.js`).

**WSDL-first ne demek, neden?**
Önce WSDL yazıldı (K3-01), servis ve istemci ondan çalışır. Servis aynı dosyayı `?wsdl` adresinde yayımlar, gateway istemcisi aynı dosyadan üretilir, SoapUI aynı dosyayı içe aktarır. Sözleşme tek yerde durduğu için iki taraf ayrışmaz. `clientReferenceNo` ve `category` desenleri WSDL, servis doğrulaması ve veritabanı doğrulayıcısında aynıdır; bir test WSDL ile servis desenlerinin eşit kaldığını denetler (`docs/soap-examples.md`, §1 notu).

**Fault nasıl görünüyor?**
`ComplaintFault {code, message}`; kodlar `INVALID_REQUEST`, `COMPLAINT_NOT_FOUND` (`soap:Client`) ve `INTERNAL_ERROR` (`soap:Server`). HTTP 500 ile döner (SOAP 1.1). İç ayrıntı yanıta girmez, yalnız loga yazılır (`services/complaint-soap/src/fault.js`). Örnek: [`docs/soap-examples.md`](../soap-examples.md) §3.

**Durum değişikliğini kurum neden itmiyor, gateway neden soruyor?**
SOAP 1.1 istek-yanıttır; kurumun gateway'i çağıracağı bir geri çağırma sözleşmesi yok. Gateway 60 sn'de bir açık ihbarları `GetComplaintStatus` ile sorar ve değişikliği `statusHistory[]` ile bildirime çevirir (`gateway/src/jobs/complaintStatusSync.js`).

**Kurum kapalıysa ya da geç yanıt verirse ne olur?**
Kapalıysa ihbar 502 `COMPLAINT_SERVICE_UNAVAILABLE`, 5 sn içinde yanıt vermezse 504 `COMPLAINT_SERVICE_TIMEOUT` döner (`gateway/src/clients/complaintSoapClient.js`), kayıt `failed` olur ve aynı `clientReferenceNo` ile yeniden denenebilir (`decisions.md` §13.3, §13.5). Eşitleme turu kuruma ulaşamazsa durur ve loglanır; hiçbir ihbarı `failed` yapmaz, sonraki tur yeniden dener.

**Neden ayrı bir notification servisi?**
Bildirimi üç süreç tetikliyor (analiz, aile daveti, ihbar durumu). Alıcı bulma, kanal tercihi, şablon, tekrar koruması ve yeniden deneme tek serviste durur; `notifications` kaydını yalnız o yazar (`soa-layers.md` §6; `decisions.md` §6). E-posta yavaş ve hataya açık olduğu için servis kaydı yazıp hemen 202 döner, e-postayı arkadan gönderir; analiz e-postayı beklemez. Servis 4. Altyapı hizmetleri katmanındadır.

**E-postalar gerçekten gidiyor mu?**
Servis gerçek SMTP konuşur; alıcı sunucu Mailpit'tir, iletileri yakalar ve dışarı göndermez. Demo hesapları gerçek kişilere ait olmadığı için bilinçli seçimdir. Gerçek gönderim için SMTP sunucusu ve serviste kimlik doğrulama desteği gerekir; ikisi de projede yok (`docker-compose.yml`, `services/notification/src/config.js`).

**Yeniden deneme nasıl çalışıyor, kuyruk var mı?**
Ayrı kuyruk yok; durum kaydın üstünde: `status`, `attempts`, `nextAttemptAt`, `lastError`. İlk deneme hemen; başarısızsa +1 dk, sonra +5 dk; 3. başarısız denemede `failed`. 30 sn'lik tur zamanı gelen kaydı alırken `nextAttemptAt`'i 2 dk ileri iterek kilitler; aynı kaydı iki tur birden göndermez (`services/notification/src/delivery.js`). Sınırı: servis e-postayı gönderip sonucu yazamadan çökerse o ileti bir kez daha gidebilir.

**Aynı olay iki kez gelirse?**
`dedupeKey = <eventType>:<olay anahtarı>:<alıcı>:<channel>` benzersiz indekslidir. Kayıt `upsert` + `$setOnInsert` ile yazılır; ikinci olay yeni kayıt açmaz, e-posta yeniden gitmez (`services/notification/src/repository.js`).

**Guardian mesajın metnini görüyor mu?**
Varsayılan olarak hayır. Bildirim kaydı ve e-posta metni hiç taşımaz. Metin yalnızca korunan kişi `shareMessageText` tercihini açarsa `GET /family-alerts` yanıtına eklenir (`decisions.md` §4, §13.3).

**Davet kabulü iki kez yapılırsa?**
Kabul tek atomik güncellemedir: süzgeç token'ın açık olmasını ve kullanıcının üye olmamasını ister, güncelleme `acceptedAt` yazar ve üyeyi ekler. İkinci istek eşleşmez, 409 `FAMILY_INVITE_ALREADY_ACCEPTED` alır (`gateway/src/data/mongoStore.js`, `acceptInvite`). Sorgu [`docs/nosql/k3-input.md`](../nosql/k3-input.md) §1.3'tedir.

**Bu bileşen 6 katmanın hangisinde?**

| Bileşen | Katman |
|---|---|
| İhbar ve aile uyarısı süreçleri, eşitleme işi | 2. İş prosesi |
| ComplaintService, family REST hizmeti | 3. İş hizmeti |
| notification gönderimi | 4. Altyapı hizmetleri |
| complaint-soap ve notification kodu, gateway istemcileri | 5. Bileşen gerçekleme |
| Mailpit, kurum sistemi (`institution_complaints`) | 6. Operasyonel bileşenler |

Kaynak: [`soa-layers.md`](../soa-layers.md) §1-§2, [`decisions.md`](../decisions.md) §13.1.

## 5. Slayt konuşma notları (S2, S3)

SOA sunumunun iki slaydı için, birer dakika. Slayt numaraları Kişi 1'in sunum akışındandır (#66). Ölçü: dakikada 120-130 kelime. Metin okunmaz, anlatılır; süre provada ölçülür.

### S2 · SOAP: kurum ihbar servisi (simülasyon)

**Tek mesaj:** Kurum simülasyon, protokol gerçek.
**Ekranda:** `CreateComplaint` zarfı, WSDL'den iki operasyon, bir `ComplaintFault` örneği ([`soap-examples.md`](../soap-examples.md) §1-§3).

> Kullanıcı şüpheli mesajı tek düğmeyle ihbar edebiliyor. İhbarın gittiği kurum bir simülasyon, onu biz yazdık; ama iletişim gerçek SOAP. Önce sözleşmeyi, yani WSDL dosyasını yazdık. Servis bu dosyayı yayımlıyor, gateway de istemcisini aynı dosyadan üretiyor.
>
> Serviste iki işlem var: ihbar oluşturma ve durum sorgulama. Ekrandaki zarfta bir alanı göstermek istiyorum: `clientReferenceNo`. Bu, ihbar edilen mesajın kimliği. Kurumdan yanıt gelmezse ihbar aynı kimlikle yeniden gönderiliyor; kurum ikinci kayıt açmıyor, ilk ihbar numarasını döndürüyor.
>
> Hatalar da sözleşmenin parçası. Eksik alan gönderirsek düz bir hata metni değil, kodu belli bir `ComplaintFault` geliyor. Durum değişikliğini ise gateway dakikada bir soruyor ve kullanıcıya bildirim gönderiyor. Bu servis, altı katmanın üçüncüsünde, iş hizmeti katmanında.

**Geçiş cümlesi:** "Böylece aynı projede üç protokol kullanmış olduk; şimdi bunları yan yana koyalım."

### S3 · REST, SOAP ve gRPC karşılaştırması

**Tek mesaj:** Protokolü hız değil, karşı taraf belirledi.
**Ekranda:** [`protocol-comparison.md`](../protocol-comparison.md) §9'daki tek slaytlık tablo.

> Üç protokolü de aynı projede, gerçek bir ihtiyaç için kullandık. Tarayıcı REST konuşuyor, çünkü doğal dili HTTP ve JSON. Python'daki model servisine gRPC ile gidiyoruz: iki dil arasında tip güvenli, küçük iletiler. Kuruma ise SOAP ile, çünkü kurumlar arasında resmî bir sözleşme gerekiyor.
>
> Farkı ölçtük. Aynı ihbar isteği JSON'da 300, SOAP zarfında 669, Protobuf'ta 220 bayt. Protobuf değeri yalnız bu karşılaştırma için üretildi.
>
> Süreleri de yüzer çağrıyla, gerçek modelle ölçtük: gRPC sınıflandırma ortalama 3, SOAP durum sorgusu 2,4, bütün analiz 15 milisaniye. Bu bir hız yarışı değil, çünkü uçlar farklı iş yapıyor: analiz beş adımı birden yürütüyor. Ölçüm tek makinede yapıldı. Sonuç: SOAP'ın zarfı büyük, ama ihbar seyrek bir işlem; sözleşmenin kazancı bu yüke değiyor.

**Süre daralırsa:** S2'de üçüncü, S3'te üçüncü paragraf atlanır; tablo ekranda kalır.

**Sayıların kaynağı:** bayt değerleri `protocol-comparison.md` §3, süreler §4.1. Sorulursa kesin değerler: `ClassifyMessage` 2,98 ms, `GetComplaintStatus` 2,41 ms, `POST /messages/analyze` 15,18 ms.
