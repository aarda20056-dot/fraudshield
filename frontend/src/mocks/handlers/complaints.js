import { http, HttpResponse } from 'msw'
import { mockState, nextObjectId } from '../state.js'
import { errorJson, getMockScenario, maybeApplyScenario, paginate } from './scenarios.js'

let cmpSeq = 500

function toComplaintSummary(complaint) {
  const summary = { ...complaint }
  delete summary.rawSoapEnvelope
  return summary
}

function generateComplaintNo() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return `CMP-2026-${code}`
}

function buildSoapEnvelopes(msg, complaintNo, now) {
  const reqXml = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>${msg.id}</clientReferenceNo>
      <reportedNumber>${msg.sender}</reportedNumber>
      <messageText>${msg.text}</messageText>
      <category>${msg.triggers?.[0]?.category || 'other'}</category>
      <reporterId>${mockState.currentUserId}</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>`
  const resXml = complaintNo
    ? `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>${complaintNo}</complaintNo>
      <status>RECEIVED</status>
      <receivedAt>${now}</receivedAt>
    </CreateComplaintResponse>
  </soap:Body>
</soap:Envelope>`
    : null
  return { request: reqXml, response: resXml }
}

export const complaintHandlers = [
  http.post('*/api/v1/complaints', async ({ request }) => {
    const scenario = getMockScenario(request)
    if (scenario && scenario !== '502') {
      const scenarioRes = await maybeApplyScenario(request)
      if (scenarioRes) return scenarioRes
    }

    const body = await request.json()
    const msg = mockState.messages.find((m) => m.id === body.messageId)
    if (!msg) {
      return errorJson(404, 'NOT_FOUND', 'Mesaj kaydı bulunamadı.')
    }
    if (!msg.sender) {
      return errorJson(400, 'MESSAGE_HAS_NO_SENDER', 'Mesajın gönderen alanı boş.', {
        messageId: msg.id,
      })
    }

    const existing = mockState.complaints.find((c) => c.messageId === msg.id)
    if (existing && existing.status !== 'failed') {
      return errorJson(409, 'COMPLAINT_ALREADY_EXISTS', 'Bu mesaj zaten ihbar edildi.', {
        complaintId: existing.id,
        status: existing.status,
      })
    }

    const now = new Date().toISOString()

    if (scenario === '502') {
      const failedRecord = existing || {
        id: nextObjectId(cmpSeq++),
        messageId: msg.id,
        complaintNo: null,
        reportedNumber: msg.sender,
        category: msg.triggers?.[0]?.category || 'other',
        status: 'failed',
        statusHistory: [{ status: 'pending', at: now, note: null }],
        rawSoapEnvelope: buildSoapEnvelopes(msg, null, now),
        createdAt: now,
        updatedAt: now,
      }
      failedRecord.status = 'failed'
      failedRecord.updatedAt = now
      failedRecord.statusHistory.push({
        status: 'failed',
        at: now,
        note: 'complaint-soap unreachable',
      })
      if (!existing) {
        mockState.complaints.unshift(failedRecord)
      }
      return errorJson(
        502,
        'COMPLAINT_SERVICE_UNAVAILABLE',
        'Kurum ihbar servisine şu an ulaşılamıyor.',
        { complaintId: failedRecord.id }
      )
    }

    const complaintNo = generateComplaintNo()
    if (existing) {
      existing.complaintNo = complaintNo
      existing.status = 'received'
      existing.updatedAt = now
      existing.rawSoapEnvelope = buildSoapEnvelopes(msg, complaintNo, now)
      existing.statusHistory.push({
        status: 'received',
        at: now,
        note: 'CreateComplaint OK (retry)',
      })
      return HttpResponse.json(toComplaintSummary(existing), { status: 201 })
    }

    const created = {
      id: nextObjectId(cmpSeq++),
      messageId: msg.id,
      complaintNo,
      reportedNumber: msg.sender,
      category: msg.triggers?.[0]?.category || 'other',
      status: 'received',
      statusHistory: [
        { status: 'pending', at: now, note: null },
        { status: 'received', at: now, note: 'CreateComplaint OK' },
      ],
      rawSoapEnvelope: buildSoapEnvelopes(msg, complaintNo, now),
      createdAt: now,
      updatedAt: now,
    }
    mockState.complaints.unshift(created)
    return HttpResponse.json(toComplaintSummary(created), { status: 201 })
  }),

  http.get('*/api/v1/complaints', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const result = paginate(mockState.complaints, url)
    return HttpResponse.json({
      ...result,
      items: result.items.map(toComplaintSummary),
    })
  }),

  http.get('*/api/v1/complaints/:id', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const complaint = mockState.complaints.find((c) => c.id === params.id)
    if (!complaint) {
      return errorJson(404, 'NOT_FOUND', 'İhbar kaydı bulunamadı.')
    }
    return HttpResponse.json(complaint)
  }),
]
