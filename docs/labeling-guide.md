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

Örnekler TurkishSMSCollection'dan alınmıştır (Karasoy ve Ballı, 2021). Telefon numaraları ve kodlar `X` ile maskelenmiştir. Parantez içindeki sayı veri setindeki satır numarasıdır.

### `normal`

| Mesaj | Neden |
|---|---|
| Wifi ın şifresini soracaktım? (4430) | S8: kişisel yazışma |
| Bi denermisin sende şifre ekranı geliypr mu (836) | S8: kişisel yazışma |
| Hayırlı olsun güle güle kullan (1967) | Kişisel yazışma |
| Bu sohbete gönderdiğiniz mesajlar ve yaptığınız aramalar artık uçtan uca şifreleme ile korunmaktadır. (1078) | Sistem bildirimi, bir şey istemiyor |

### `advertisement`

| Mesaj | Neden |
|---|---|
| Boyner ve www.boyner.com.tr de Adidas, Mavi, Nike ve bircok aktif spor markasinda size ozel %15 indirim! Sifre XXXXXXXXX, son gun 21.03. Detay Boyner'de (1004) | S7: "şifre" bir indirim kodu, kurum belli |
| Vatan'da 18-19-20 Aralik'ta iPhone 6s 16 GB 2899 TL. Stoklarla limitlidir. SMS iptal icin MESAJ RET yaz 4933'e gonder. (4372) | Gerçek işletme, ürün tanıtımı |
| Internet veya Cep Subesi'ne giris yaptiniz, 25 Apple TV ve iPhone 6S icin cekilise katilmaya hak kazandiniz. Detaylar garanti.com.tr'de. (2196) | S2, S3: banka adı ve kurumsal alan adı var, bilgi istenmiyor |
| 1,29%'dan baslayan faiz oranlari ile dosya masrafsiz Yeni Yil Kredisi Odeabank'ta! Hemen basvurmak icin NAKIT bosluk TC kimlik numaranizi 8444'e gonderin. (53) | S6: TC kimlik adı geçen bankanın kısa numarasına gidiyor |
| FIAT'tan Paro uyelerine yeni yilin en tarz firsati! [...] 2000TL INDIRIMDEN yararlanmak icin http://urlmi.com/XXXXXX tiklayip kampanya sifrenizle bilgilerinizi birakmaniz yeterli. (1656) | S5, S7: gerçek marka, "şifre" kampanya kodu; kararsız kalınırsa boş bırakılır |
| ACIL VE KISA SURELI NAKIT IHTIYACLARINIZ ICIN SIZE OZEL 1.000 TL AVANS HESAP LIMITINIZI DE KREDINIZ ILE BIRLIKTE ONAYLATIP KULLANABILIRSINIZ. (320) | S4 (v2): kurum adı yok ama bilgi ya da para da istenmiyor |

### `fraud`

| Mesaj | Neden |
|---|---|
| 5XXXXXXXXX No lu Telefon üzerinden Internet bankaciligi ve cep subesine giris yapmaniz sonucu Banka tarafindan S6 cep telefonu kazandiniz. Bilgi icin. 0212XXXXXXX (229) | S2, S3: banka adı yok, katılınmamış çekiliş, normal bir numara aratılıyor |
| SEVGiLiLER GUNUNE OZEL YEPYENi YEMEK TAKIM KAZANDINIZ HEMEN ARAYIN TEL: 0850XXXXXXX (3630) | S3: gönderen belirsiz, "kazandınız, hemen arayın" |
| Yuksek oranlar, tam 400TL ilk uye, aninda cekim! 10TL FREE icin linkten uye olurken kod: XXXXXX gir! http://[bahis-sitesi]/Register-3 (4677) | S1: yasa dışı bahis tanıtımı |
| 10TL FREE bonus, canli mac izle, 15dk cekim ve 365TL ilk uye icin link'ten kod: XXXXXX ile uye ol, http://[bahis-sitesi]/u/1 (68) | S1: yasa dışı bahis tanıtımı |

## 5. Etiketleme dosyası

- Biçim: UTF-8 CSV, virgülle ayrılmış, metin alanı tırnak içinde.
- Sütunlar: `sample_id`, `text`, `label`.
- `sample_id`: `tsc-` + veri setindeki satır numarası, 6 haneli (`tsc-000731`). Aynı kimlik K1-09'da `training_samples.sampleId` olur.
- `label`: `normal`, `advertisement` ya da `fraud`. **Emin olunamayan satırda `label` hücresi boş bırakılır.** Tahminle doldurulmaz. Boş satırlar K1-04'te birlikte karara bağlanır (2026-12-17'de tamamlandı, boş satır kalmadı).
- `text` hücresi değiştirilmez, düzeltilmez, kısaltılmaz.
- Dosyalar ham veri içerdiği için depoya konmaz (`services/ml-service/data/` .gitignore içinde).
