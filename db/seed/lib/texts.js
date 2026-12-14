// Mesaj metni üreticileri. Kişi, numara, alan adı ve firma adları kurgusaldır (data-model.md §7):
// e-postalar example.com, alan adları .example/.test, IP'ler 203.0.113.0/24 (RFC 5737 belge aralığı).
// Dolandırıcılık metinleri Kişi 1'in kalıplarına (scam_patterns.json) uyacak biçimde yazıldı;
// hangi kalıba uyduklarını seed ml-service kuralıyla kendisi bulur (lib/patterns.js).
'use strict';

const BANKS = ['ORNEKBANK', 'GUVENBANK', 'KUMBARABANK', 'MAVIBANK'];
const SHOPS = ['MARKETIM', 'MODAEVI', 'TEKNOSEPET', 'KITAPLIK', 'EVDEKOR', 'SPORCU'];
const CLEAN_DOMAINS = [
  'magazam.example', 'ornekbank.example', 'okulum.example', 'belediye-duyuru.example',
  'kargom.example', 'eczane.test', 'kutuphane.test', 'sinema-bileti.example',
];
// Kara listede olmayan ama zararlı olabilecek alan adları (Safe Browsing ya da bilinmiyor).
const UNLISTED_BAD_DOMAINS = [
  'odeme-onay.test', 'paket-bekliyor.test', 'musteri-destek.test', 'bonus-hediye.test', 'giris-yap.test',
];

const money = (f) => `${f.number.int({ min: 5, max: 95 })},${f.number.int({ min: 10, max: 99 })} TL`;
const dayMonth = (f) => `${f.number.int({ min: 1, max: 28 })}.${String(f.number.int({ min: 1, max: 12 })).padStart(2, '0')}`;
const firstName = (f) => f.person.firstName();

// Her şablon { text, link? } döndürür. link: { kind: 'blacklist' | 'unlisted' | 'ip' | 'clean', url }
// metindeki {url} yerine geçer.
const FRAUD = [
  (f) => 'Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi doğrulamak için {url} adresine girip şifrenizi giriniz. Acil!',
  (f) => `${f.helpers.arrayElement(BANKS)}: Kart bilgilerinizi 24 saat içinde güncellemezseniz kartınız kullanıma kapatılacaktır. {url}`,
  (f) => `Gönderiniz adres eksikliği nedeniyle depoda bekliyor. Teslimat ücreti ${money(f)} ödemek için: {url}`,
  (f) => 'Tebrikler! Yılbaşı çekilişimizde iPhone kazandınız. Hediyenizi almak için tıklayın: {url}',
  (f) => `Hakkınızda icra işlemi başlatılmıştır. Borcunuzu kapatmak için 0850 000 ${f.number.int({ min: 10, max: 99 })} ${f.number.int({ min: 10, max: 99 })} numarasını arayınız, aksi halde haciz uygulanacaktır.`,
  (f) => `${f.helpers.arrayElement(['Anne', 'Baba', 'Abla', 'Abi'])} telefonum bozuldu bu numaradan yazıyorum. Acil para lazım, IBAN numarama hemen gönder lütfen, ${f.number.int({ min: 2, max: 9 })}.500 TL.`,
  (f) => `${f.helpers.arrayElement(BANKS)} müşteri hizmetleri: hesabınızdaki şüpheli işlemi iptal etmek için size gelen doğrulama kodunu paylaşın.`,
  (f) => 'Vergi dairesi: geçen yıla ait vergi iadeniz hazır. Kimlik bilgilerinizi doğrulayın: {url}',
  (f) => `Aracınız ${f.number.int({ min: 2, max: 5 })} gün içinde teslim edilsin diye kapora yatırın. Ön ödeme gelmezse rezervasyon iptal edilir.`,
  (f) => 'Kredi başvurunuz onaylandı! Dosya masrafı ödemesi için havale yapınız, ardından kredi hesabınıza geçer.',
  (f) => `Hesap hareketlerinizi görüntülemek için {url} adresini kullanın. ${f.helpers.arrayElement(BANKS)}`,
  (f) => 'Merhaba, ilanınızı gördüm, ürünü almak istiyorum. Kuryem gelip alacak, ödemeyi şu linkten onaylayın: {url}',
  (f) => 'Banka tarafından hesabınıza bloke konulmuştur. Kaldırmak için müşteri temsilcimizi arayın.',
  (f) => `Tebrik ederiz, ${f.helpers.arrayElement(['tatil', 'otomobil', 'cep telefonu'])} kazandınız! Hemen arayın, ödülünüz için kargo ücreti yeterli.`,
];
// Hangi şablon hangi bağlantıyı ister (FRAUD ile aynı sıra).
const FRAUD_LINKS = ['bad', 'bad', 'bad', 'bad', null, null, null, 'bad', null, null, 'ip', 'bad', null, null];

const EMAIL_FRAUD = [
  (f) => 'Sayın kullanıcı, e-posta kutunuzun kotası doldu. Hesap bilgilerinizi güncelleyin, aksi takdirde hesabınız kapatılacaktır: {url}',
  (f) => 'Gümrük bedeli ödenmediği için paketiniz iade edilecek. Ödeme için: {url}',
  (f) => `Değerli müşterimiz, ${money(f)} tutarındaki iadeniz için kart numaranızı aşağıdaki formdan gönderin: {url}`,
];

const ADS = [
  (f) => `${f.helpers.arrayElement(SHOPS)}: Hafta sonuna özel tüm ürünlerde %${f.number.int({ min: 10, max: 60 })} indirim! Kampanya ${dayMonth(f)} tarihine kadar. SMS iptal için RET yaz 4545'e gönder.`,
  (f) => `${f.helpers.arrayElement(SHOPS)} kartlılara ${f.number.int({ min: 3, max: 12 })} taksit fırsatı! Mağazamızda ve {url} adresinde. Mersis: 0${f.string.numeric(15)}`,
  (f) => `Yeni sezon ürünlerinde kargo bedava! Size özel kupon kodu: ${f.string.alphanumeric({ length: 6, casing: 'upper' })}. Çıkmak için RET yaz 3434'e gönder.`,
  (f) => `${f.helpers.arrayElement(SHOPS)}: Sepetinizde unuttuğunuz ürünler %${f.number.int({ min: 5, max: 30 })} indirimle sizi bekliyor. {url}`,
  (f) => `Doğum gününüz kutlu olsun! ${f.helpers.arrayElement(SHOPS)} ailesi olarak bu ay alışverişlerinizde kampanya fırsatı sunuyoruz.`,
];
const AD_LINKS = [null, 'clean', null, 'clean', null];

const NORMAL = [
  (f) => `Merhaba ${firstName(f)}, akşam 7'de buluşuyoruz değil mi?`,
  (f) => `Randevunuz ${dayMonth(f)} tarihinde saat ${f.number.int({ min: 9, max: 17 })}:00 olarak oluşturulmuştur. Aile Sağlığı Merkezi`,
  (f) => `Siparişiniz kargoya verildi. Takip numarası: ${f.string.numeric(12)}. Takip için {url}`,
  (f) => `Elektrik faturanız ${money(f)}, son ödeme tarihi ${dayMonth(f)}.`,
  (f) => 'Acil değil ama müsait olunca arar mısın?',
  (f) => `${firstName(f)} hocanın dersi yarın yok, duyuru: {url}`,
  (f) => 'Eve gelirken ekmek alır mısın?',
  (f) => `Kitabınızın iade süresi ${dayMonth(f)} tarihinde doluyor. Kütüphane`,
  (f) => `Bilet rezervasyonunuz onaylandı. Salon ${f.number.int({ min: 1, max: 8 })}, koltuk ${f.helpers.arrayElement(['C', 'D', 'E'])}${f.number.int({ min: 1, max: 20 })}.`,
  (f) => 'Toplantı yarın 10:00\'a alındı, gündem ekte.',
];
const NORMAL_LINKS = [null, null, 'clean', null, null, 'clean', null, null, null, null];

/** @returns {{text: string, linkKind: 'bad'|'ip'|'clean'|null}} */
function messageText(f, label, channel) {
  if (label === 'fraud') {
    if (channel === 'email' && f.datatype.boolean({ probability: 0.5 })) {
      return { text: f.helpers.arrayElement(EMAIL_FRAUD)(f), linkKind: 'bad' };
    }
    const i = f.number.int({ min: 0, max: FRAUD.length - 1 });
    return { text: FRAUD[i](f), linkKind: FRAUD_LINKS[i] };
  }
  if (label === 'advertisement') {
    const i = f.number.int({ min: 0, max: ADS.length - 1 });
    return { text: ADS[i](f), linkKind: AD_LINKS[i] };
  }
  const i = f.number.int({ min: 0, max: NORMAL.length - 1 });
  return { text: NORMAL[i](f), linkKind: NORMAL_LINKS[i] };
}

/** Bir alan adının eTLD+1 karşılığı (.example ve .test tek etiketli üst alan). */
const registrableDomain = (host) => host.split('.').slice(-2).join('.');

module.exports = {
  BANKS, SHOPS, CLEAN_DOMAINS, UNLISTED_BAD_DOMAINS, messageText, registrableDomain,
};
