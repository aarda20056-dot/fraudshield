import { http, HttpResponse, delay } from 'msw'
import { mockState, nextObjectId } from '../state.js'
import { toMessageListItem } from '../fixtures/messages.js'
import { errorJson, maybeApplyScenario, paginate } from './scenarios.js'

let msgSeq = 300
let fbSeq = 400

function computeRiskLevel(score) {
  const med = mockState.adminSettings['risk.mediumThreshold'] ?? 40
  const high = mockState.adminSettings['risk.highThreshold'] ?? 70
  if (score >= high) return 'high'
  if (score >= med) return 'medium'
  return 'low'
}

function findMatchingTerm(text, candidates) {
  const lower = text.toLocaleLowerCase('tr-TR')
  for (const cand of candidates) {
    const idx = lower.indexOf(cand.toLocaleLowerCase('tr-TR'))
    if (idx !== -1) {
      return text.slice(idx, idx + cand.length)
    }
  }
  return null
}

function analyzeTextMock(text, sender, channel) {
  const urls = text.match(/https?:\/\/[^\s]+/gi) || []
  const links = urls.map((url) => {
    const isMalicious =
      url.includes('guvenli-giris') ||
      url.includes('kargo-takip') ||
      url.includes('testsafebrowsing') ||
      url.includes('.test') ||
      url.includes('.example')
    return {
      url,
      verdict: isMalicious ? 'malicious' : 'clean',
      source: isMalicious ? 'safe_browsing' : 'cache',
    }
  })

  const triggers = []
  const credMatch = findMatchingTerm(text, ['şifrenizi', 'şifre', 'onay kodu', 'kimlik'])
  if (credMatch) {
    triggers.push({ term: credMatch, category: 'credential-request', weight: 0.9 })
  }
  const instMatch = findMatchingTerm(text, ['savcılık', 'savcı', 'e-devlet', 'icra', 'mahkeme'])
  if (instMatch) {
    triggers.push({ term: instMatch, category: 'institution-impersonation', weight: 0.85 })
  }
  const urgMatch = findMatchingTerm(text, ['acil', 'hemen', 'bloke', 'askıya'])
  if (urgMatch) {
    triggers.push({ term: urgMatch, category: 'urgency', weight: 0.65 })
  }
  const moneyMatch = findMatchingTerm(text, ['iban', 'ücret', 'ödeme', 'kargo'])
  if (moneyMatch) {
    triggers.push({ term: moneyMatch, category: 'money-transfer', weight: 0.7 })
  }
  const adMatch = findMatchingTerm(text, ['indirim', 'kampanya', 'fırsat'])
  if (adMatch && triggers.length === 0) {
    triggers.push({ term: adMatch, category: 'prize-reward', weight: 0.35 })
  }

  let label = 'normal'
  let riskScore = 8
  if (triggers.some((t) => t.weight >= 0.6) || links.some((l) => l.verdict === 'malicious')) {
    label = 'fraud'
    riskScore = Math.min(98, 58 + triggers.length * 14)
  } else if (adMatch) {
    label = 'advertisement'
    riskScore = 28
  }

  const highThreshold = mockState.adminSettings['risk.highThreshold'] ?? 70
  if (links.some((l) => l.verdict === 'malicious')) {
    riskScore = Math.max(riskScore, highThreshold)
  }

  const riskLevel = computeRiskLevel(riskScore)
  const familyNotified = riskLevel === 'high'

  const recommendations =
    label === 'fraud'
      ? [
          'Bağlantıya tıklamayın ve şifre/IBAN bilgilerinizi paylaşmayın.',
          'İlgili kurumu kendi bildiğiniz resmi numaradan arayın.',
          ...(sender ? ['Mesajı kuruma ihbar edebilirsiniz.'] : []),
        ]
      : label === 'advertisement'
        ? ['Ticari tanıtım mesajıdır; istemiyorsanız göndereni engelleyebilirsiniz.']
        : ['Mesajda dolandırıcılık belirtisi bulunmadı.']

  const steps = [
    { name: 'classify', durationMs: 42 },
    ...(links.length > 0 ? [{ name: 'link_check', durationMs: 145 }] : []),
    { name: 'reported_number', durationMs: 3 },
    { name: 'persist', durationMs: 9 },
    ...(familyNotified ? [{ name: 'notify', durationMs: 24 }] : []),
  ]

  return {
    id: nextObjectId(msgSeq++),
    text,
    sender: sender || null,
    channel: channel || 'sms',
    label,
    riskScore,
    riskLevel,
    modelVersion: 'v1.0',
    triggers,
    links,
    recommendations,
    familyNotified,
    steps,
    createdAt: new Date().toISOString(),
  }
}

export const messageHandlers = [
  http.post('*/api/v1/messages/analyze', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    const text = (body.text || '').trim()
    if (!text) {
      return errorJson(400, 'VALIDATION_ERROR', 'Mesaj metni boş olamaz.')
    }
    if (!['sms', 'whatsapp', 'email'].includes(body.channel)) {
      return errorJson(400, 'VALIDATION_ERROR', 'Geçersiz kanal değeri.')
    }

    await delay(800)

    const analyzed = analyzeTextMock(text, body.sender, body.channel)
    mockState.messages.unshift(analyzed)

    const { text: _omitted, sender: _s, channel: _c, ...analysisResult } = analyzed
    return HttpResponse.json(analysisResult)
  }),

  http.get('*/api/v1/messages', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const label = url.searchParams.get('label')
    const riskLevel = url.searchParams.get('riskLevel')
    const from = url.searchParams.get('from')
    const to = url.searchParams.get('to')
    const q = (url.searchParams.get('q') || '').trim().toLocaleLowerCase('tr-TR')

    let filtered = mockState.messages.slice()
    if (label) {
      filtered = filtered.filter((m) => m.label === label)
    }
    if (riskLevel) {
      filtered = filtered.filter((m) => m.riskLevel === riskLevel)
    }
    if (from) {
      const fromTs = new Date(`${from}T00:00:00`).getTime()
      if (!Number.isNaN(fromTs)) {
        filtered = filtered.filter((m) => new Date(m.createdAt).getTime() >= fromTs)
      }
    }
    if (to) {
      const toTs = new Date(`${to}T23:59:59.999`).getTime()
      if (!Number.isNaN(toTs)) {
        filtered = filtered.filter((m) => new Date(m.createdAt).getTime() <= toTs)
      }
    }
    if (q) {
      filtered = filtered.filter(
        (m) =>
          m.text.toLocaleLowerCase('tr-TR').includes(q) ||
          (m.sender || '').toLocaleLowerCase('tr-TR').includes(q)
      )
    }

    const result = paginate(filtered, url)
    return HttpResponse.json({
      ...result,
      items: result.items.map(toMessageListItem),
    })
  }),

  http.get('*/api/v1/messages/:id', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const msg = mockState.messages.find((m) => m.id === params.id)
    if (!msg) {
      return errorJson(404, 'NOT_FOUND', 'Mesaj kaydı bulunamadı.')
    }
    return HttpResponse.json(msg)
  }),

  http.post('*/api/v1/messages/:id/feedback', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const msg = mockState.messages.find((m) => m.id === params.id)
    if (!msg) {
      return errorJson(404, 'NOT_FOUND', 'Mesaj kaydı bulunamadı.')
    }

    const body = await request.json()
    const now = new Date().toISOString()
    const existing = mockState.adminFeedback.find((f) => f.messageId === msg.id)
    if (existing && existing.status !== 'pending') {
      return errorJson(409, 'FEEDBACK_ALREADY_REVIEWED', 'Bu geri bildirim zaten incelendi.', {
        feedbackId: existing.id,
        status: existing.status,
      })
    }

    const feedback = {
      id: existing ? existing.id : nextObjectId(fbSeq++),
      messageId: msg.id,
      isCorrect: Boolean(body.isCorrect),
      suggestedLabel: body.suggestedLabel || msg.label,
      note: body.note || null,
      status: 'pending',
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    }

    if (!existing) {
      mockState.adminFeedback.unshift({
        ...feedback,
        messageText: msg.text,
        modelLabel: msg.label,
        reviewedBy: null,
        reviewedAt: null,
      })
    }

    return HttpResponse.json(feedback, { status: 201 })
  }),
]
