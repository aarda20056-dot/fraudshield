import { describe, expect, it } from 'vitest'
import { normalizeApiError } from '@/services/errorMessages.js'
import tr from '@/locales/tr.js'

describe('normalizeApiError', () => {
  it('maps 503 ML_UNAVAILABLE, 502 COMPLAINT_SERVICE_UNAVAILABLE, 409 and requestId to Turkish', () => {
    const mlErr = normalizeApiError({
      response: {
        status: 503,
        data: { code: 'ML_UNAVAILABLE', message: 'raw', requestId: 'req-503' },
      },
    })
    expect(mlErr.message).toBe(tr.errors.ML_UNAVAILABLE)
    expect(mlErr.requestId).toBe('req-503')

    const cmpErr = normalizeApiError({
      response: {
        status: 502,
        headers: { 'x-request-id': 'req-hdr-502' },
        data: { code: 'COMPLAINT_SERVICE_UNAVAILABLE', message: 'raw' },
      },
    })
    expect(cmpErr.message).toBe(tr.errors.COMPLAINT_SERVICE_UNAVAILABLE)
    expect(cmpErr.requestId).toBe('req-hdr-502')

    const conflictErr = normalizeApiError({
      response: {
        status: 409,
        data: { code: 'COMPLAINT_ALREADY_EXISTS' },
      },
    })
    expect(conflictErr.message).toBe(tr.errors.COMPLAINT_ALREADY_EXISTS)
  })

  it('handles network errors and axios timeouts without exposing stack traces', () => {
    const timeoutErr = normalizeApiError({
      code: 'ECONNABORTED',
      message: 'timeout of 15000ms exceeded',
    })
    expect(timeoutErr.code).toBe('TIMEOUT')
    expect(timeoutErr.message).toBe(tr.errors.TIMEOUT)

    const netErr = normalizeApiError({ message: 'Network Error' })
    expect(netErr.code).toBe('NETWORK_ERROR')
    expect(netErr.message).toBe(tr.errors.NETWORK_ERROR)
  })
})
