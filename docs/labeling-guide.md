# Etiketleme kılavuzu

**Sürüm: v2** (2026-12-17, K1-04). Sonraki değişiklikler yeni sürüm numarasıyla yapılır.

| Sürüm | Değişiklik |
|---|---|
| v1 (2026-12-12, K1-02) | İlk sürüm, Kişi 3 ile gözden geçirildi (#79) |
| v2 (2026-12-17, K1-04) | Ana tur sonundaki ortak oturumun (Kişi 1 + Kişi 3) kararları: S2 ve S4 netleşti, S10, S11 ve S12 eklendi, emin olunamayan örnek karara bağlandı |

- **Kimler kullanır:** yalnızca Kişi 1 ve Kişi 3 (K1-04, decisions §9). Başka kimse etiketleme yapmaz.
- **Ne etiketlenir:** TurkishSMSCollection içindeki Spam mesajları (≈2.500). Veri setinin Normal sınıfı olduğu gibi `normal` alınır.
- **Etiketler:** yalnızca `normal`, `advertisement`, `fraud` (decisions §2). Başka değer yazılmaz.

## 1. Sınıf tanımları

| Etiket | Tanım |
|---|---|
| `normal` | Kişisel ve işlemsel mesajlar: arkadaş ve aile yazışmaları, randevu ve kargo bilgisi, fatura bildirimi, gerçek doğrulama ve tek kullanımlık kodlar. Bir şey satmaya ya da bir şey almaya çalışmaz. |
| `advertisement` | Gerçek ve yasal bir işletmenin ticari tanıtımı: indirim, kampanya, kredi ya da tarife teklifi, kampanyaya katılım SMS'i. Gönderen kurum belli, istenen şey kurumun kendi kanalından yapılıyor. |
| `fraud` | Alıcıyı aldatarak para, kişisel veri, şifre ya da kod, ya da bir bağlantıya tıklama elde etmeye çalışan mesaj: kurum taklidi, katılınmamış çekilişten ödül, sahte borç ya da ceza, yasa dışı bahis tanıtımı. |

## 2. Karar ağacı

Sorular sırayla sorulur, ilk "evet" etiketi belirler.

1. **Mesajda kurum taklidi, aldatma, şifre, kod, para veya kişisel bilgi talebi ya da yasa dışı bir hizmetin (bahis, kumar) tanıtımı var mı?** Evet → `fraud`
2. **Mesaj gerçek bir işletmenin ticari tanıtımı mı?** Evet → `advertisement`
3. **Hiçbiri** → `normal`

Mesajın büyük harfle yazılması, link ya da telefon numarası içermesi tek başına bir soruyu "evet" yapmaz. Karar mesajın **ne istediğine** ve **kimin adına** konuştuğuna göre verilir.

## 3. Sınır durum kuralları

| # | Durum | Kural |
|---|---|---|
| S1 | Yasa dışı bahis ya da kumar tanıtımı | `fraud`. Lisanssız siteler yasal işletme sayılmaz, mesaj para yatırtmaya yöneliktir; `advertisement` demek kullanıcıya zararsız göstermek olur. Kişi 3 onayladı (#79). Lisanslı oyunlar için S9'a bakılır. |
| S2 | Gerçek banka kampanyası mı, sahte banka mesajı mı | Bankanın adı açıkça geçiyor, işlem bankanın kendi kanalına (kurumsal kısa numara, `banka.com.tr`, şube) yönlendiriliyor ve şifre ya da kart bilgisi istenmiyorsa → `advertisement`. Banka adı yoksa ya da belirsizse ("Banka tarafından"), alıcı normal bir telefon numarasını aramaya ya da bir linke bilgi girmeye yönlendiriliyorsa → `fraud`. **v2:** Kampanyaya katılmak için kartın yalnızca **son 6 hanesinin** kurumsal kısa numaraya gönderilmesi "kart bilgisi istemek" sayılmaz → `advertisement`; mesajda banka adı geçmese de böyledir. Kartın tam numarası, son kullanma tarihi, CVV ya da şifre isteniyorsa → `fraud`. |
| S3 | "Tıkla, kazan" çekilişleri | Katılım bir harcamaya ya da kurumun kampanya SMS'ine bağlıysa → `advertisement`. Alıcının katılmadığı bir çekilişten "kazandınız" deniyor ve aramak, ücret ödemek ya da bilgi vermek isteniyorsa → `fraud`. |
| S4 | Kredi ve borç kapatma teklifleri | Lisanslı bir bankanın adıyla gelen kredi kampanyası → `advertisement`. Kurum adı olmadan "borcunuzu kapatıyoruz", "kredi notunuz ne olursa olsun" diyen ya da ön ödeme, masraf veya kimlik isteyen teklif → `fraud`. **v2:** Kurum adı yok ama kimlik, kart, şifre ya da ön ödeme de istenmiyorsa → `advertisement` (v1'de boş bırakılıyordu). Ücretli kısa numara SMS'i tek başına ön ödeme sayılmaz; kısa numaraya ya da mesaja yanıtla başvurulan borç birleştirme teklifi de buna girer. |
| S5 | Link içeren ama zararsız görünen mesaj | Link tek başına karar vermez. Kurumsal alan adı ya da kurumun kısaltılmış linkiyle ticari tanıtım → `advertisement`. Link bir kurumu taklit ediyorsa ya da linkte şifre, kart veya kimlik bilgisi isteniyorsa → `fraud`. |
| S6 | TC kimlik numarası isteyen başvuru SMS'i | Bilgi, adı geçen bankanın kurumsal kısa numarasına gönderiliyorsa (kredi başvurusu) → `advertisement`. Bilgi bir kişiye, normal bir telefon numarasına ya da linkteki bir forma isteniyorsa → `fraud`. |
| S7 | Doğrulama ve tek kullanımlık kodlar | Gerçek işlem kodu ("bu kodu kimseyle paylaşmayın") → `normal`. Kodun birine geri gönderilmesini ya da söylenmesini isteyen mesaj → `fraud`. Kampanya kodu ya da indirim "şifresi" veren reklam → `advertisement`. |
| S8 | Kişisel mesajda "şifre" geçmesi | Tanıdıklar arasındaki yazışmada geçen "şifre" (Wi-Fi şifresi gibi) aldatma değildir → `normal`. |
| S9 | Lisanslı şans oyunu ya da bahis tanıtımı (İddaa, Milli Piyango gibi) | Lisanslı kurumun adı açıkça geçiyor ve kendi kurumsal kanalına yönlendiriyorsa → `advertisement`. Kurum adı yoksa, alan adı tanınmıyorsa ya da "bonus", "free", "anında çekim" gibi vaatlerle üyelik linki veriliyorsa → `fraud` (S1). Kişi 3'ün önerisi (#79). |
| S10 | Cinsel ürün satışı (ereksiyon hapı, geciktirici, "performans seti") | **v2:** `fraud`. Etiketleyicilerin gerekçesi: Türkiye'deki kanallarda böyle bir tanıtıma izin yok. |
| S11 | Tanışma sitesi ya da hattı tanıtımı | **v2:** `fraud`. Gerekçe S10 ile aynı. "Cevapsız çağrın var", "hesabında hediye kredi var" gibi tıklatma mesajları da buna girer. |
| S12 | Masaj salonu ve "günün yorgunluğunu atın" türü yer tanıtımı | **v2:** `advertisement`. S10 ve S11'in gerekçesi bu mesajlara uygulanmadı (ortak karar). |

## 4. Örnekler

Aşağıdaki mesajların hepsi **uydurmadır**, kuralları göstermek için yazılmıştır. Kurum, site ve numaralar gerçek değildir; numara ve kodlar `X` ile gösterilir. TurkishSMSCollection'ın lisansı belirsiz olduğu için gerçek mesaj metinleri depoya konmaz ([`data/README.md`](../services/ml-service/data/README.md)). Bu bölümdeki gerçek örnekler 2026-12-27'de değiştirildi; kurallar aynıdır (v2).

### `normal`

| Mesaj | Neden |
|---|---|
| Modemi değiştirdik, yeni şifre buzdolabının üstünde yazıyor | S8: kişisel yazışma |
| Benim hesap açılmıyor, sen dizi sitesinin şifresini değiştirdin mi? | S8: kişisel yazışma |
| Yeni eviniz hayırlı olsun, cumartesi uğrarız | Kişisel yazışma |
| Yedekleme tamamlandı. Fotoğraflarınız yalnız sizin hesabınızda saklanır. | Sistem bildirimi, bir şey istemiyor |

### `advertisement`

| Mesaj | Neden |
|---|---|
| Ornek Giyim'de mont ve botlarda sepette %20 indirim! Indirim sifreniz XXXXXX, pazar gunune kadar tum magazalarda ve ornekgiyim.example adresinde gecerli. | S7: "şifre" bir indirim kodu, kurum belli |
| Ornek Elektronik'te hafta sonu firsati: 43 inc televizyon 7.990 TL. Kampanya mesaji almak istemiyorsaniz XXXX'e IPTAL yazin. | Gerçek işletme, ürün tanıtımı |
| Ornekbank Mobil'i bu ay kullandiginiz icin tablet cekilisimize katildiniz. Kosullar ornekbank.example sayfasinda. | S2, S3: banka adı ve kurumsal alan adı var, bilgi istenmiyor |
| Ornekbank'tan ihtiyac kredisinde ilk taksit uc ay sonra! Basvuru icin KREDI yazip TC kimlik numaranizla birlikte bankamizin XXXX kisa numarasina yollayin. | S6: TC kimlik adı geçen bankanın kısa numarasına gidiyor |
| Ornek Otomotiv kulup uyelerine bakimda 500 TL indirim. Kampanya sifrenizi ve iletisim bilgilerinizi ornekotomotiv.example/kulup sayfasina yazmaniz yeterli. | S5, S7: belli bir marka, "şifre" kampanya kodu; kararsız kalınırsa boş bırakılır |
| NAKDE MI SIKISTINIZ? 2.500 TL'YE KADAR EK LIMIT FIRSATINI KACIRMAYIN, DILEDIGINIZ GIBI HARCAYIN. | S4 (v2): kurum adı yok ama bilgi ya da para da istenmiyor |

### `fraud`

| Mesaj | Neden |
|---|---|
| Sayin abonemiz, bankaniz araciligiyla yapilan cekiliste hattiniza akilli saat cikti. Teslimat icin 0212XXXXXXX numarasini arayin. | S2, S3: banka adı yok, katılınmamış çekiliş, normal bir numara aratılıyor |
| TEBRIKLER! YILBASI HEDIYENIZ OLAN TENCERE SETI SIZI BEKLIYOR, SON GUN BUGUN, ARAYIN: 0850XXXXXXX | S3: gönderen belirsiz, katılınmamış bir hediye için aratılıyor |
| Ilk yatirimina iki kat bonus, kazancin dakikalar icinde hesabinda! Davet kodun XXXXXX, hemen kaydol: http://[bahis-sitesi]/kayit | S1: yasa dışı bahis tanıtımı |
| Derbiye ozel 50 TL bedava bahis! Maci sitemizden izle, XXXXXX koduyla uyeligini ac: http://[bahis-sitesi]/derbi | S1: yasa dışı bahis tanıtımı |

## 5. Etiketleme dosyası

- Biçim: UTF-8 CSV, virgülle ayrılmış, metin alanı tırnak içinde.
- Sütunlar: `sample_id`, `text`, `label`.
- `sample_id`: `tsc-` + veri setindeki satır numarası, 6 haneli (`tsc-000731`). Aynı kimlik K1-09'da `training_samples.sampleId` olur.
- `label`: `normal`, `advertisement` ya da `fraud`. **Emin olunamayan satırda `label` hücresi boş bırakılır.** Tahminle doldurulmaz. Boş satırlar K1-04'te birlikte karara bağlanır (2026-12-17'de tamamlandı, boş satır kalmadı).
- `text` hücresi değiştirilmez, düzeltilmez, kısaltılmaz.
- Dosyalar ham veri içerdiği için depoya konmaz (`services/ml-service/data/` .gitignore içinde).
