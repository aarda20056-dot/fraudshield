// Tanıtım sayfasındaki "Deneyin" modülünün örnek sonuçları. Metinler ve puanlar
// src/mocks/fixtures/messages.js içindeki demo mesajlarıyla aynıdır; sayfa gateway'e istek atmaz.
// steps: çalışan adımlar ve süreleri (ms). Listede olmayan adım o mesaj için "gerekmedi" görünür.
export const TRY_SAMPLES = [
  {
    key: 'banka',
    title: 'Banka şifresi',
    text: 'Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi doğrulamak için http://guvenli-giris.example/dogrula adresine girip şifrenizi giriniz. Acil!',
    sender: '+905550000123',
    channel: 'sms',
    label: 'fraud',
    riskScore: 92,
    riskLevel: 'high',
    triggers: [
      { term: 'şifrenizi', category: 'credential-request' },
      { term: 'Acil', category: 'urgency' },
    ],
    links: [
      {
        url: 'http://guvenli-giris.example/dogrula',
        verdict: 'malicious',
        source: 'safe_browsing',
      },
    ],
    recommendations: [
      'Bağlantıya tıklamayın ve şifrenizi kimseyle paylaşmayın.',
      'Bankanızı kartınızın arkasındaki resmi numaradan arayın.',
      'Mesajı ihbar edebilirsiniz.',
    ],
    familyNotified: true,
    steps: { classify: 41, link_check: 212, reported_number: 3, persist: 9, notify: 27 },
  },
  {
    key: 'kargo',
    title: 'Kargo ücreti',
    text: 'Kargonuz adres yetersizliği nedeniyle teslim edilemedi. 48 TL gümrük ücretini ödemek için http://kargo-takip.test/odeme linkine tıklayın.',
    sender: 'kargo@hizli-teslimat.test',
    channel: 'email',
    label: 'fraud',
    riskScore: 88,
    riskLevel: 'high',
    triggers: [
      { term: 'ücretini ödemek', category: 'money-transfer' },
      { term: 'tıklayın', category: 'suspicious-link' },
    ],
    links: [{ url: 'http://kargo-takip.test/odeme', verdict: 'malicious', source: 'blacklist' }],
    recommendations: [
      'Sahte kargo bağlantısına kart bilgilerinizi girmeyin.',
      'Kargo firmanızın resmi uygulamasından takip numaranızı kontrol edin.',
      'Mesajı ihbar edebilirsiniz.',
    ],
    familyNotified: true,
    steps: { classify: 39, link_check: 14, reported_number: 4, persist: 8, notify: 24 },
  },
  {
    key: 'cekilis',
    title: 'Çekiliş ödülü',
    text: 'Tebrikler! Çekilişimizden 25.000 TL ödül kazandınız. Hemen teslim almak için onay kodunuzu ve IBAN bilginizi paylaşın.',
    sender: '+905550000999',
    channel: 'sms',
    label: 'fraud',
    riskScore: 84,
    riskLevel: 'high',
    triggers: [
      { term: 'ödül kazandınız', category: 'prize-reward' },
      { term: 'IBAN', category: 'money-transfer' },
    ],
    links: [],
    recommendations: [
      'Katılmadığınız çekiliş mesajlarına güvenmeyin ve IBAN paylaşmayın.',
      'Mesajı ihbar edebilirsiniz.',
    ],
    familyNotified: true,
    steps: { classify: 38, reported_number: 3, persist: 8, notify: 19 },
  },
  {
    key: 'aile',
    title: 'Aile mesajı',
    text: 'Yarın akşam saat 19:00 da çay içmeye bekliyoruz, gelirken ekmek almayı unutma.',
    sender: '+905550000789',
    channel: 'whatsapp',
    label: 'normal',
    riskScore: 6,
    riskLevel: 'low',
    triggers: [],
    links: [],
    recommendations: ['Mesajda dolandırıcılık belirtisi bulunmadı.'],
    familyNotified: false,
    steps: { classify: 35, reported_number: 2, persist: 8 },
  },
]

/** Giriş sayfasındaki örnek: üç risk rengi de görünsün diye yüksek, düşük, orta sırasıyla döner. */
export const SHOWCASE_SAMPLES = [
  TRY_SAMPLES[0],
  TRY_SAMPLES[3],
  {
    key: 'icra',
    text: 'Sayın vatandaş, adınıza açılmış icra dosyası bulunmaktadır. Savcılık takibinden kaçınmak için hemen avukatlık büromuzu arayın.',
    sender: '+905550000888',
    channel: 'sms',
    riskScore: 64,
    riskLevel: 'medium',
    triggers: [
      { term: 'Savcılık', category: 'institution-impersonation' },
      { term: 'hemen', category: 'urgency' },
    ],
  },
]
