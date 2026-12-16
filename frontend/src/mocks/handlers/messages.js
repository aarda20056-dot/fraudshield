import { http, HttpResponse, delay } from 'msw'
import { mockState, getCurrentMockUser, nextObjectId } from '../state.js'
import { toMessageListItem } from '../fixtures/messages.js'
import { errorJson, maybeApplyScenario, paginate } from './scenarios.js'

let msgSeq = 300
let fbSeq = 400
let msgNotifSeq = 900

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

const TRIGGER_RULES = [
  {
    terms: ['şifrenizi', 'şifre', 'onay kodu', 'kimlik'],
    category: 'credential-request',
    weight: 0.9,
  },
  {
    terms: ['savcılık', 'savcı', 'e-devlet', 'icra', 'mahkeme'],
    category: 'institution-impersonation',
    weight: 0.85,
  },
  {
    terms: ['acil', 'hemen', 'bloke', 'askıya'],
    category: 'urgency',
    weight: 0.65,
  },
  {
    terms: ['iban', 'ücret', 'ödeme', 'kargo'],
    category: 'money-transfer',
    weight: 0.7,
  },
]

function collectMockTriggers(text) {
  const triggers = []
  for (const rule of TRIGGER_RULES) {
    const match = findMatchingTerm(text, rule.terms)
    if (match) {
      triggers.push({ term: match, category: rule.category, weight: rule.weight })
    }
  }
  const adMatch = findMatchingTerm(text, ['indirim', 'kampanya', 'fırsat'])
  if (adMatch && triggers.length === 0) {
    triggers.push({ term: adMatch, category: 'prize-reward', weight: 0.35 })
  }
  return { triggers, adMatch }
}

function buildRecommendations(label, sender) {
  if (label === 'fraud') {
    const items = [
      'Bağlantıya tıklamayın ve şifre/IBAN bilgilerinizi paylaşmayın.',
      'İlgili kurumu kendi bildiğiniz resmi numaradan arayın.',
    ]
    if (sender) items.push('Mesajı kuruma ihbar edebilirsiniz.')
    return items
  }
  if (label === 'advertisement') {
    return ['Ticari tanıtım mesajıdır; istemiyorsanız göndereni engelleyebilirsiniz.']
  }
  return ['Mesajda dolandırıcılık belirtisi bulunmadı.']
}

function extractMockLinks(text) {
  const urls = text.match(/https?:\/\/\S+/gi) || []
  const maliciousMarkers = ['guvenli-giris', 'kargo-takip', 'testsafebrowsing', '.test', '.example']
  return urls.map((url) => {
    const isMalicious = maliciousMarkers.some((marker) => url.includes(marker))
    return {
      url,
      verdict: isMalicious ? 'malicious' : 'clean',
      source: isMalicious ? 'safe_browsing' : 'cache',
    }
  })
}

function analyzeTextMock(text, sender, channel) {
  const links = extractMockLinks(text)
  const { triggers, adMatch } = collectMockTriggers(text)
  const hasMaliciousLink = links.some((l) => l.verdict === 'malicious')

  let label = 'normal'
  let riskScore = 8
  const hasHighTrigger = triggers.some((t) => t.weight >= 0.85)
  if (hasMaliciousLink || hasHighTrigger || triggers.length >= 2) {
    label = 'fraud'
    riskScore = Math.min(98, 68 + triggers.length * 10)
  } else if (triggers.length === 1) {
    label = 'fraud'
    riskScore = 54
  } else if (adMatch) {
    label = 'advertisement'
    riskScore = 28
  }

  const highThreshold = mockState.adminSettings['risk.highThreshold'] ?? 70
  if (hasMaliciousLink) {
    riskScore = Math.max(riskScore, highThreshold)
  }

  const riskLevel = computeRiskLevel(riskScore)
  const familyNotified = riskLevel === 'high'
  const recommendations = buildRecommendations(label, sender)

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

function getGuardianUsersForProtected(protectedUserId) {
  const guardianIds = new Set()
  for (const group of mockState.familyGroups) {
    const isProtected = group.members.some(
      (m) => m.userId === protectedUserId && m.role === 'protected'
    )
    if (!isProtected) continue
    for (const m of group.members) {
      if (m.role === 'guardian' && m.userId !== protectedUserId) {
        guardianIds.add(m.userId)
      }
    }
  }
  return Array.from(guardianIds)
    .map((id) => mockState.users.find((u) => u.id === id))
    .filter(Boolean)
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

    const user = getCurrentMockUser(request)
    const guardians = getGuardianUsersForProtected(user.id)
    const eligibleGuardians = guardians.filter(
      (g) =>
        g.preferences?.notifications?.inApp !== false ||
        g.preferences?.notifications?.email !== false
    )

    const analyzed = analyzeTextMock(text, body.sender, body.channel)
    if (analyzed.familyNotified && eligibleGuardians.length === 0) {
      analyzed.familyNotified = false
      analyzed.steps = analyzed.steps.filter((s) => s.name !== 'notify')
    }

    mockState.messages.unshift(analyzed)

    if (analyzed.riskLevel === 'high' && guardians.length > 0) {
      mockState.familyAlerts.unshift({
        messageId: analyzed.id,
        protectedUser: {
          userId: user.id,
          fullName: user.fullName,
        },
        riskScore: analyzed.riskScore,
        riskLevel: analyzed.riskLevel,
        label: analyzed.label,
        messageText: null,
        createdAt: analyzed.createdAt,
      })
    }

    if (analyzed.familyNotified) {
      for (const guardian of eligibleGuardians) {
        if (guardian.preferences?.notifications?.inApp === false) continue
        mockState.notifications.unshift({
          id: nextObjectId(msgNotifSeq++),
          userId: guardian.id,
          eventType: 'HIGH_RISK_DETECTED',
          title: `${user.fullName} şüpheli bir mesaj aldı`,
          body: `Risk puanı ${analyzed.riskScore}/100. Kendisini arayın; mesajdaki bağlantılara tıklamamasını söyleyin.`,
          payload: {
            messageId: analyzed.id,
            riskScore: analyzed.riskScore,
            riskLevel: analyzed.riskLevel,
            label: analyzed.label,
          },
          readAt: null,
          createdAt: analyzed.createdAt,
        })
      }
    }

    const analysisResult = { ...analyzed }
    delete analysisResult.text
    delete analysisResult.sender
    delete analysisResult.channel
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
