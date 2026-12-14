import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { setupServer } from 'msw/node'
import api from '@/services/api.js'
import { useAuthStore } from '@/stores/auth.js'
import { authHandlers } from '@/mocks/handlers/auth.js'
import { messageHandlers } from '@/mocks/handlers/messages.js'

const originalAdapter = api.defaults.adapter

function makeAxiosResponse(config, status, data) {
  return {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  }
}

function makeAxiosError(
  config,
  status,
  data,
  message = `Request failed with status code ${status}`
) {
  const err = new Error(message)
  err.config = config
  err.isAxiosError = true
  if (status !== null) {
    err.response = makeAxiosResponse(config, status, data)
  }
  return err
}

function setupStoreWithTokens(access = 'expired-access', refresh = 'valid-refresh') {
  localStorage.clear()
  localStorage.setItem('fs_access_token', access)
  localStorage.setItem('fs_refresh_token', refresh)
  setActivePinia(createPinia())
  return useAuthStore()
}

describe('auth interceptor and hydrate resilience', () => {
  afterEach(() => {
    api.defaults.adapter = originalAdapter
    localStorage.clear()
  })

  it('hydrate preserves tokens when /users/me 401 triggers 503 on /auth/refresh', async () => {
    const store = setupStoreWithTokens('old-access', 'keep-refresh')
    const calls = []

    api.defaults.adapter = async (config) => {
      calls.push(config.url)
      if (config.url.includes('/users/me')) {
        throw makeAxiosError(config, 401, { code: 'TOKEN_EXPIRED' })
      }
      if (config.url.includes('/auth/refresh')) {
        throw makeAxiosError(config, 503, { code: 'SERVICE_UNAVAILABLE', message: 'Bakım' })
      }
      throw new Error(`Unexpected url: ${config.url}`)
    }

    await store.hydrate()
    expect(calls).toEqual(['/users/me', '/auth/refresh'])
    expect(store.accessToken).toBe('old-access')
    expect(store.refreshToken).toBe('keep-refresh')
    expect(localStorage.getItem('fs_refresh_token')).toBe('keep-refresh')
    expect(store.hydrateError?.status).toBe(503)
  })

  it('hydrate preserves tokens when /users/me 401 triggers network error on /auth/refresh', async () => {
    const store = setupStoreWithTokens('old-access', 'keep-refresh')

    api.defaults.adapter = async (config) => {
      if (config.url.includes('/users/me')) {
        throw makeAxiosError(config, 401, { code: 'TOKEN_EXPIRED' })
      }
      if (config.url.includes('/auth/refresh')) {
        throw makeAxiosError(config, null, null, 'Network Error')
      }
      throw new Error(`Unexpected url: ${config.url}`)
    }

    await store.hydrate()
    expect(store.accessToken).toBe('old-access')
    expect(store.refreshToken).toBe('keep-refresh')
    expect(store.hydrateError).toBeTruthy()
  })

  it('hydrate clears tokens when /auth/refresh returns 401 INVALID_REFRESH_TOKEN', async () => {
    const store = setupStoreWithTokens('old-access', 'revoked-refresh')

    api.defaults.adapter = async (config) => {
      if (config.url.includes('/users/me')) {
        throw makeAxiosError(config, 401, { code: 'TOKEN_EXPIRED' })
      }
      if (config.url.includes('/auth/refresh')) {
        throw makeAxiosError(config, 401, { code: 'INVALID_REFRESH_TOKEN' })
      }
      throw new Error(`Unexpected url: ${config.url}`)
    }

    await store.hydrate()
    expect(store.accessToken).toBe('')
    expect(store.refreshToken).toBe('')
    expect(localStorage.getItem('fs_access_token')).toBeNull()
    expect(localStorage.getItem('fs_refresh_token')).toBeNull()
    expect(store.user).toBeNull()
  })

  it('hydrate preserves tokens without calling /auth/refresh on transient /users/me 503', async () => {
    const store = setupStoreWithTokens('valid-access', 'keep-refresh')
    const calls = []

    api.defaults.adapter = async (config) => {
      calls.push(config.url)
      throw makeAxiosError(config, 503, { code: 'SERVICE_UNAVAILABLE' })
    }

    await store.hydrate()
    expect(calls).toEqual(['/users/me'])
    expect(store.accessToken).toBe('valid-access')
    expect(store.refreshToken).toBe('keep-refresh')
    expect(store.hydrateError?.status).toBe(503)
  })

  it('late 401 carrying old token retries with rotated token without second /auth/refresh', async () => {
    const store = setupStoreWithTokens('stale-access', 'keep-refresh')
    let refreshCount = 0
    const authHeadersSeen = []

    api.defaults.adapter = async (config) => {
      if (config.url.includes('/auth/refresh')) {
        refreshCount += 1
        return makeAxiosResponse(config, 200, { accessToken: 'unexpected', refreshToken: 'r' })
      }
      const authHeader = config.headers?.Authorization || config.headers?.authorization || ''
      authHeadersSeen.push(authHeader)
      if (authHeader === 'Bearer stale-access') {
        store.setTokens('new-access', 'keep-refresh')
        throw makeAxiosError(config, 401, { code: 'TOKEN_EXPIRED' })
      }
      return makeAxiosResponse(config, 200, { ok: true })
    }

    const res = await api.get('/messages')
    expect(res.status).toBe(200)
    expect(refreshCount).toBe(0)
    expect(authHeadersSeen).toEqual(['Bearer stale-access', 'Bearer new-access'])
    expect(store.accessToken).toBe('new-access')
  })
})

describe('MSW token_expired single-use refresh flow (#51 / #52)', () => {
  const mswServer = setupServer(...authHandlers, ...messageHandlers)

  beforeAll(() => {
    mswServer.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(() => {
    api.defaults.adapter = 'fetch'
    localStorage.clear()
  })

  afterEach(() => {
    api.defaults.adapter = originalAdapter
    localStorage.clear()
    mswServer.resetHandlers()
  })

  afterAll(() => mswServer.close())

  it('retries 401 TOKEN_EXPIRED with single POST /auth/refresh ({ refreshToken }) and succeeds', async () => {
    const store = setupStoreWithTokens('initial-expired-access', 'valid-mock-refresh')
    expect(api.defaults.withCredentials).toBe(false)

    localStorage.setItem('x-mock-scenario', 'token_expired')
    const res = await api.get('/messages', { params: { page: 1, limit: 5 } })

    expect(res.status).toBe(200)
    expect(Array.isArray(res.data.items)).toBe(true)
    expect(store.accessToken).not.toBe('initial-expired-access')
    expect(store.refreshToken).toContain('mock-refresh-')
    expect(localStorage.getItem('x-mock-scenario')).toBeNull()
  })
})
