import { HttpResponse, delay } from 'msw'

export function createRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  const buf = new Uint32Array(2)
  crypto.getRandomValues(buf)
  return `req-${Date.now()}-${buf[0].toString(16)}${buf[1].toString(16)}`
}

export function errorJson(status, code, message, details = null) {
  return HttpResponse.json(
    {
      code,
      message,
      details,
      requestId: createRequestId(),
    },
    { status }
  )
}

let lastRefreshedToken = ''

export function recordRefreshedAccessToken(token) {
  lastRefreshedToken = token || ''
}

export function getMockScenario(request) {
  const headerScenario = request.headers.get('x-mock-scenario')
  if (headerScenario) return headerScenario.trim().toLowerCase()
  if (typeof window !== 'undefined' && window.localStorage) {
    return (window.localStorage.getItem('x-mock-scenario') || '').trim().toLowerCase()
  }
  return ''
}

export async function maybeApplyScenario(
  request,
  {
    allowEmptyList = false,
    unavailable502Code = 'COMPLAINT_SERVICE_UNAVAILABLE',
    unavailable502Message = 'Kurum ihbar servisine şu an ulaşılamıyor.',
    unavailable502Details = { complaintId: null },
  } = {}
) {
  const scenario = getMockScenario(request)
  if (!scenario) return null

  if (scenario === 'slow') {
    await delay(5000)
    return null
  }
  if (scenario === '429') {
    return errorJson(429, 'RATE_LIMITED', 'Çok fazla istek gönderdiniz. Lütfen biraz bekleyin.', {
      retryAfterSeconds: 30,
    })
  }
  if (scenario === '502') {
    return errorJson(502, unavailable502Code, unavailable502Message, unavailable502Details)
  }
  if (scenario === '503') {
    return errorJson(
      503,
      'ML_UNAVAILABLE',
      'Sınıflandırma servisine şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.'
    )
  }
  if (scenario === '504') {
    return errorJson(504, 'ML_TIMEOUT', 'Servis zaman aşımına uğradı. Lütfen tekrar deneyin.')
  }
  if (scenario === 'token_expired') {
    const authHeader = request.headers.get('authorization') || ''
    if (lastRefreshedToken && authHeader === `Bearer ${lastRefreshedToken}`) {
      return null
    }
    if (
      !request.headers.get('x-mock-scenario') &&
      typeof window !== 'undefined' &&
      window.localStorage
    ) {
      window.localStorage.removeItem('x-mock-scenario')
    }
    return errorJson(401, 'TOKEN_EXPIRED', 'Erişim belirtecinin süresi dolmuş.')
  }
  if (allowEmptyList && scenario === 'empty') {
    return HttpResponse.json({ items: [], page: 1, limit: 20, total: 0 })
  }
  return null
}

export function paginate(items, url) {
  const page = Math.max(1, Number(url.searchParams.get('page') || 1))
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 20)))
  const start = (page - 1) * limit
  return {
    items: items.slice(start, start + limit),
    page,
    limit,
    total: items.length,
  }
}
