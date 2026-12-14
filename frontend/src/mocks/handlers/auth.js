import { http, HttpResponse } from 'msw'
import { mockState, getCurrentMockUser, nextObjectId } from '../state.js'
import { makeMockAccessToken } from '../fixtures/users.js'
import { errorJson, maybeApplyScenario, recordRefreshedAccessToken } from './scenarios.js'

let authSeq = 20

export const authHandlers = [
  http.post('*/api/v1/auth/register', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    const email = (body.email || '').trim().toLowerCase()
    if (!email || !body.password || !body.fullName) {
      return errorJson(400, 'VALIDATION_ERROR', 'Eksik veya geçersiz kayıt bilgisi.')
    }
    if (mockState.users.some((u) => u.email.toLowerCase() === email)) {
      return errorJson(409, 'EMAIL_ALREADY_REGISTERED', 'Bu e-posta adresi zaten kayıtlı.')
    }

    const newUser = {
      id: nextObjectId(authSeq++),
      email,
      fullName: body.fullName.trim(),
      role: 'user',
      preferences: {
        notifications: { email: true, inApp: true },
        shareMessageText: false,
      },
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    }
    mockState.users.push(newUser)
    return HttpResponse.json(newUser, { status: 201 })
  }),

  http.post('*/api/v1/auth/login', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    const email = (body.email || '').trim().toLowerCase()
    const password = body.password || ''

    const user = mockState.users.find((u) => u.email.toLowerCase() === email)
    if (!user || password.length < 6 || password === 'yanlis') {
      return errorJson(401, 'INVALID_CREDENTIALS', 'E-posta ya da şifre hatalı.')
    }

    user.lastLoginAt = new Date().toISOString()
    mockState.currentUserId = user.id

    return HttpResponse.json({
      accessToken: makeMockAccessToken(user),
      refreshToken: `mock-refresh-${user.id}-${Date.now()}`,
      tokenType: 'Bearer',
      expiresIn: 900,
      user,
    })
  }),

  http.post('*/api/v1/auth/refresh', async ({ request }) => {
    const body = await request.json().catch(() => ({}))
    const token = body.refreshToken || ''
    if (!token || token === 'expired' || token === 'invalid') {
      return errorJson(401, 'INVALID_REFRESH_TOKEN', 'Oturum yenileme belirteci geçersiz.')
    }

    const user = getCurrentMockUser(request)
    const accessToken = makeMockAccessToken(user)
    recordRefreshedAccessToken(accessToken)
    return HttpResponse.json({
      accessToken,
      refreshToken: `mock-refresh-${user.id}-${Date.now()}`,
      tokenType: 'Bearer',
      expiresIn: 900,
    })
  }),

  http.post('*/api/v1/auth/logout', async ({ request }) => {
    await request.json().catch(() => ({}))
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('*/api/v1/users/me', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    return HttpResponse.json(getCurrentMockUser(request))
  }),

  http.patch('*/api/v1/users/me', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const body = await request.json()
    const user = getCurrentMockUser(request)
    if (!body.fullName || body.fullName.trim().length < 2) {
      return errorJson(400, 'VALIDATION_ERROR', 'Ad soyad en az 2 karakter olmalıdır.')
    }
    user.fullName = body.fullName.trim()
    return HttpResponse.json(user)
  }),

  http.get('*/api/v1/users/me/devices', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const page = Math.max(1, Number(url.searchParams.get('page') || 1))
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 20)))
    const start = (page - 1) * limit
    return HttpResponse.json({
      items: mockState.devices.slice(start, start + limit),
      page,
      limit,
      total: mockState.devices.length,
    })
  }),
]
