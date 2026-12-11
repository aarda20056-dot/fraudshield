const baseMessages = [
  {
    id: '6650a0000000000000000051',
    text: 'Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi doğrulamak için http://guvenli-giris.example/dogrula adresine girip şifrenizi giriniz. Acil!',
    sender: '+905550000123',
    channel: 'sms',
    label: 'fraud',
    riskScore: 92,
    riskLevel: 'high',
    modelVersion: 'v1.0',
    triggers: [
      { term: 'şifrenizi', category: 'credential-request', weight: 0.9 },
      { term: 'Acil', category: 'urgency', weight: 0.6 },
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
    steps: [
      { name: 'classify', durationMs: 41 },
      { name: 'link_check', durationMs: 212 },
      { name: 'reported_number', durationMs: 3 },
      { name: 'persist', durationMs: 9 },
      { name: 'notify', durationMs: 27 },
    ],
    createdAt: '2026-12-09T09:15:00Z',
  },
  {
    id: '6650a0000000000000000052',
    text: 'Bu hafta sonu tüm ürünlerde %40 indirim! Katalog için mağazamıza bekleriz.',
    sender: '+905550000456',
    channel: 'whatsapp',
    label: 'advertisement',
    riskScore: 35,
    riskLevel: 'low',
    modelVersion: 'v1.0',
    triggers: [],
    links: [],
    recommendations: [
      'Bu mesaj ticari tanıtım gibi görünüyor; istemiyorsanız engelleyebilirsiniz.',
    ],
    familyNotified: false,
    steps: [
      { name: 'classify', durationMs: 36 },
      { name: 'reported_number', durationMs: 2 },
      { name: 'persist', durationMs: 8 },
    ],
    createdAt: '2026-12-08T14:02:00Z',
  },
  {
    id: '6650a0000000000000000053',
    text: 'Kargonuz adres yetersizliği nedeniyle teslim edilemedi. 48 TL gümrük ücretini ödemek için http://kargo-takip.test/odeme linkine tıklayın.',
    sender: 'kargo@hizli-teslimat.test',
    channel: 'email',
    label: 'fraud',
    riskScore: 88,
    riskLevel: 'high',
    modelVersion: 'v1.0',
    triggers: [
      { term: 'ücretini ödemek', category: 'money-transfer', weight: 0.85 },
      { term: 'tıklayın', category: 'suspicious-link', weight: 0.7 },
    ],
    links: [
      {
        url: 'http://kargo-takip.test/odeme',
        verdict: 'malicious',
        source: 'blacklist',
      },
    ],
    recommendations: [
      'Sahte kargo bağlantısına kart bilgilerinizi girmeyin.',
      'Kargo firmanızın resmi uygulamasından takip numaranızı kontrol edin.',
      'Mesajı ihbar edebilirsiniz.',
    ],
    familyNotified: true,
    steps: [
      { name: 'classify', durationMs: 39 },
      { name: 'link_check', durationMs: 14 },
      { name: 'reported_number', durationMs: 4 },
      { name: 'persist', durationMs: 8 },
      { name: 'notify', durationMs: 24 },
    ],
    createdAt: '2026-12-08T09:30:00Z',
  },
  {
    id: '6650a0000000000000000054',
    text: 'Yarın akşam saat 19:00 da çay içmeye bekliyoruz, gelirken ekmek almayı unutma.',
    sender: '+905550000789',
    channel: 'whatsapp',
    label: 'normal',
    riskScore: 6,
    riskLevel: 'low',
    modelVersion: 'v1.0',
    triggers: [],
    links: [],
    recommendations: ['Mesajda dolandırıcılık belirtisi bulunmadı.'],
    familyNotified: false,
    steps: [
      { name: 'classify', durationMs: 35 },
      { name: 'reported_number', durationMs: 2 },
      { name: 'persist', durationMs: 8 },
    ],
    createdAt: '2026-12-07T18:02:00Z',
  },
  {
    id: '6650a0000000000000000055',
    text: 'Tebrikler! Çekilişimizden 25.000 TL ödül kazandınız. Hemen teslim almak için onay kodunuzu ve IBAN bilginizi paylaşın.',
    sender: '+905550000999',
    channel: 'sms',
    label: 'fraud',
    riskScore: 84,
    riskLevel: 'high',
    modelVersion: 'v1.0',
    triggers: [
      { term: 'ödül kazandınız', category: 'prize-reward', weight: 0.8 },
      { term: 'IBAN', category: 'money-transfer', weight: 0.75 },
    ],
    links: [],
    recommendations: [
      'Katılmadığınız çekiliş mesajlarına güvenmeyin ve IBAN paylaşmayın.',
      'Mesajı ihbar edebilirsiniz.',
    ],
    familyNotified: true,
    steps: [
      { name: 'classify', durationMs: 38 },
      { name: 'reported_number', durationMs: 3 },
      { name: 'persist', durationMs: 8 },
      { name: 'notify', durationMs: 19 },
    ],
    createdAt: '2026-12-07T10:40:00Z',
  },
  {
    id: '6650a0000000000000000056',
    text: 'Sayın vatandaş, adınıza açılmış icra dosyası bulunmaktadır. Savcılık takibinden kaçınmak için hemen avukatlık büromuzu arayın.',
    sender: '+905550000888',
    channel: 'sms',
    label: 'fraud',
    riskScore: 64,
    riskLevel: 'medium',
    modelVersion: 'v1.0',
    triggers: [
      { term: 'Savcılık', category: 'institution-impersonation', weight: 0.82 },
      { term: 'hemen', category: 'urgency', weight: 0.55 },
    ],
    links: [],
    recommendations: [
      'Resmi tebligatlar SMS ile gönderilmez; e-Devlet UYAP portalından kontrol edin.',
      'Bilinmeyen numaralara ödeme yapmayın.',
    ],
    familyNotified: false,
    steps: [
      { name: 'classify', durationMs: 40 },
      { name: 'reported_number', durationMs: 4 },
      { name: 'persist', durationMs: 7 },
    ],
    createdAt: '2026-12-06T16:15:00Z',
  },
]

const extraTemplates = [
  {
    text: 'HGS geçiş ihlali borcunuzu bugün ödemezseniz yasal işlem başlatılacaktır. Detay: http://hgs-odeme.test/borc',
    sender: '+905550001001',
    channel: 'sms',
    label: 'fraud',
    riskScore: 78,
    riskLevel: 'high',
    triggers: [{ term: 'yasal işlem', category: 'institution-impersonation', weight: 0.72 }],
    links: [{ url: 'http://hgs-odeme.test/borc', verdict: 'malicious', source: 'cache' }],
  },
  {
    text: 'Marketimizde tüm peynir çeşitlerinde %30 indirim Cuma gününe kadar geçerlidir.',
    sender: 'MARKET',
    channel: 'sms',
    label: 'advertisement',
    riskScore: 42,
    riskLevel: 'medium',
    triggers: [{ term: 'indirim', category: 'prize-reward', weight: 0.3 }],
    links: [],
  },
  {
    text: 'Randevunuz 10.12.2026 Perşembe saat 10:30 olarak onaylanmıştır. Sağlıklı günler dileriz.',
    sender: 'HASTANE',
    channel: 'sms',
    label: 'normal',
    riskScore: 8,
    riskLevel: 'low',
    triggers: [],
    links: [],
  },
  {
    text: 'e-Devlet vergi iadesi hakkınız onaylandı! Kart numaranızı http://iade-basvuru.example/form adresine girin.',
    sender: 'bilgi@vergi-iade.example',
    channel: 'email',
    label: 'fraud',
    riskScore: 91,
    riskLevel: 'high',
    triggers: [{ term: 'e-Devlet', category: 'institution-impersonation', weight: 0.85 }],
    links: [
      { url: 'http://iade-basvuru.example/form', verdict: 'malicious', source: 'safe_browsing' },
    ],
  },
  {
    text: 'Elektrik faturanızın son ödeme tarihi yaklaşıyor. Mobil şubeden kolayca ödeyebilirsiniz.',
    sender: 'ENERJI',
    channel: 'whatsapp',
    label: 'normal',
    riskScore: 15,
    riskLevel: 'low',
    triggers: [],
    links: [],
  },
  {
    text: 'Banka kartınızın aidat iadesini almak için gelen 6 haneli SMS şifresini müşteri temsilcimize iletin.',
    sender: '+905550001006',
    channel: 'sms',
    label: 'fraud',
    riskScore: 67,
    riskLevel: 'medium',
    triggers: [{ term: 'SMS şifresini', category: 'credential-request', weight: 0.88 }],
    links: [],
  },
]

function getTemplateRecommendations(label) {
  if (label === 'fraud') {
    return ['Bağlantıya tıklamayın ve kişisel bilgilerinizi paylaşmayın.']
  }
  if (label === 'advertisement') {
    return ['Tanıtım mesajıdır; istemiyorsanız engelleyebilirsiniz.']
  }
  return ['Mesajda dolandırıcılık belirtisi bulunmadı.']
}

const generatedMessages = Array.from({ length: 28 }, (_, idx) => {
  const tpl = extraTemplates[idx % extraTemplates.length]
  const num = 57 + idx
  const hexId = `6650a000000000000000${num.toString(16).padStart(4, '0')}`
  const day = Math.max(1, 5 - Math.floor(idx / 6))
  const hour = (18 - (idx % 12)).toString().padStart(2, '0')
  return {
    id: hexId,
    text: `${tpl.text} (Kayıt #${idx + 7})`,
    sender: tpl.sender,
    channel: tpl.channel,
    label: tpl.label,
    riskScore: tpl.riskScore,
    riskLevel: tpl.riskLevel,
    modelVersion: 'v1.0',
    triggers: tpl.triggers,
    links: tpl.links,
    recommendations: getTemplateRecommendations(tpl.label),
    familyNotified: tpl.riskLevel === 'high',
    steps: [
      { name: 'classify', durationMs: 32 + (idx % 15) },
      ...(tpl.links.length > 0 ? [{ name: 'link_check', durationMs: 18 + (idx % 30) }] : []),
      { name: 'reported_number', durationMs: 3 },
      { name: 'persist', durationMs: 7 },
      ...(tpl.riskLevel === 'high' ? [{ name: 'notify', durationMs: 21 }] : []),
    ],
    createdAt: `2026-12-${day.toString().padStart(2, '0')}T${hour}:15:00Z`,
  }
})

export const initialMessages = [...baseMessages, ...generatedMessages]

export function toMessageListItem(msg) {
  const preview = msg.text.length > 105 ? `${msg.text.slice(0, 105)}…` : msg.text
  return {
    id: msg.id,
    channel: msg.channel,
    sender: msg.sender,
    textPreview: preview,
    label: msg.label,
    riskScore: msg.riskScore,
    riskLevel: msg.riskLevel,
    createdAt: msg.createdAt,
  }
}
