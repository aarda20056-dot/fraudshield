import { http, HttpResponse } from 'msw'
import { mockState, getCurrentMockUser } from '../state.js'
import { errorJson, maybeApplyScenario, paginate } from './scenarios.js'

export const adminHandlers = [
  http.get('*/api/v1/admin/feedback', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const status = url.searchParams.get('status')
    const filtered = status
      ? mockState.adminFeedback.filter((f) => f.status === status)
      : mockState.adminFeedback
    return HttpResponse.json(paginate(filtered, url))
  }),

  http.patch('*/api/v1/admin/feedback/:id', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const item = mockState.adminFeedback.find((f) => f.id === params.id)
    if (!item) {
      return errorJson(404, 'NOT_FOUND', 'Geri bildirim kaydı bulunamadı.')
    }
    if (item.status !== 'pending') {
      return errorJson(409, 'FEEDBACK_ALREADY_REVIEWED', 'Bu geri bildirim zaten incelendi.', {
        feedbackId: item.id,
        status: item.status,
      })
    }

    const body = await request.json()
    if (!['approved', 'rejected'].includes(body.status)) {
      return errorJson(400, 'VALIDATION_ERROR', 'Geçersiz durum değeri.')
    }

    const admin = getCurrentMockUser(request)
    item.status = body.status
    item.reviewedBy = admin.id
    item.reviewedAt = new Date().toISOString()
    return HttpResponse.json(item)
  }),

  http.get('*/api/v1/admin/settings', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    return HttpResponse.json(mockState.adminSettings)
  }),

  http.put('*/api/v1/admin/settings', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    const med = body['risk.mediumThreshold']
    const high = body['risk.highThreshold']
    if (
      !Number.isInteger(med) ||
      !Number.isInteger(high) ||
      med <= 0 ||
      med >= high ||
      high > 100
    ) {
      return errorJson(
        400,
        'VALIDATION_ERROR',
        'Eşikler 0 < mediumThreshold < highThreshold <= 100 kuralına uymalıdır.'
      )
    }
    mockState.adminSettings['risk.mediumThreshold'] = med
    mockState.adminSettings['risk.highThreshold'] = high
    return HttpResponse.json(mockState.adminSettings)
  }),
]
