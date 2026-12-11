import tr from '@/locales/tr.js'

const HTTP_FALLBACKS = {
  400: tr.errors.VALIDATION_ERROR,
  401: tr.errors.UNAUTHORIZED,
  403: tr.errors.FORBIDDEN,
  404: tr.errors.NOT_FOUND,
  409: tr.errors.COMPLAINT_ALREADY_EXISTS,
  429: tr.errors.RATE_LIMITED,
  500: tr.errors.INTERNAL_ERROR,
  502: tr.errors.COMPLAINT_SERVICE_UNAVAILABLE,
  503: tr.errors.SERVICE_UNAVAILABLE,
  504: tr.errors.TIMEOUT,
}

export function normalizeApiError(error) {
  if (!error?.response) {
    const isTimeout = error?.code === 'ECONNABORTED' || error?.message?.includes('timeout')
    return {
      status: 0,
      code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout ? tr.errors.TIMEOUT : tr.errors.NETWORK_ERROR,
      details: null,
      requestId: null,
    }
  }

  const { status, data } = error.response
  const code = data?.code || 'UNKNOWN'
  const mappedMessage =
    tr.errors[code] || data?.message || HTTP_FALLBACKS[status] || tr.errors.UNKNOWN

  return {
    status,
    code,
    message: mappedMessage,
    details: data?.details ?? null,
    requestId: data?.requestId || error.response.headers?.['x-request-id'] || null,
  }
}
