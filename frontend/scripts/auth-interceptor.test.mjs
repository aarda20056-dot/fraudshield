import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src')

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetUrl = pathToFileURL(path.join(srcDir, specifier.slice(2))).href
      return nextResolve(targetUrl, context)
    }
    return nextResolve(specifier, context)
  },
})

function createMemoryStorage() {
  const data = new Map()
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, val) => {
      data.set(key, String(val))
    },
    removeItem: (key) => {
      data.delete(key)
    },
    clear: () => {
      data.clear()
    },
  }
}

globalThis.localStorage = createMemoryStorage()

const { createPinia, setActivePinia } = await import('pinia')
const { default: api } = await import('../src/services/api.js')
const { useAuthStore } = await import('../src/stores/auth.js')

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
  globalThis.localStorage.clear()
  globalThis.localStorage.setItem('fs_access_token', access)
  globalThis.localStorage.setItem('fs_refresh_token', refresh)
  setActivePinia(createPinia())
  return useAuthStore()
}

test('hydrate preserves tokens when /users/me 401 triggers 503 on /auth/refresh', async () => {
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

  try {
    await store.hydrate()
    assert.deepEqual(calls, ['/users/me', '/auth/refresh'])
    assert.equal(store.accessToken, 'old-access')
    assert.equal(store.refreshToken, 'keep-refresh')
    assert.equal(globalThis.localStorage.getItem('fs_refresh_token'), 'keep-refresh')
    assert.ok(store.hydrateError)
    assert.equal(store.hydrateError.status, 503)
  } finally {
    api.defaults.adapter = originalAdapter
  }
})

test('hydrate preserves tokens when /users/me 401 triggers network error on /auth/refresh', async () => {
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

  try {
    await store.hydrate()
    assert.equal(store.accessToken, 'old-access')
    assert.equal(store.refreshToken, 'keep-refresh')
    assert.ok(store.hydrateError)
  } finally {
    api.defaults.adapter = originalAdapter
  }
})

test('hydrate clears tokens when /auth/refresh returns 401 INVALID_REFRESH_TOKEN', async () => {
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

  try {
    await store.hydrate()
    assert.equal(store.accessToken, '')
    assert.equal(store.refreshToken, '')
    assert.equal(globalThis.localStorage.getItem('fs_access_token'), null)
    assert.equal(globalThis.localStorage.getItem('fs_refresh_token'), null)
    assert.equal(store.user, null)
  } finally {
    api.defaults.adapter = originalAdapter
  }
})

test('hydrate preserves tokens without calling /auth/refresh on transient /users/me 503', async () => {
  const store = setupStoreWithTokens('valid-access', 'keep-refresh')
  const calls = []

  api.defaults.adapter = async (config) => {
    calls.push(config.url)
    throw makeAxiosError(config, 503, { code: 'SERVICE_UNAVAILABLE' })
  }

  try {
    await store.hydrate()
    assert.deepEqual(calls, ['/users/me'])
    assert.equal(store.accessToken, 'valid-access')
    assert.equal(store.refreshToken, 'keep-refresh')
    assert.ok(store.hydrateError)
    assert.equal(store.hydrateError.status, 503)
  } finally {
    api.defaults.adapter = originalAdapter
  }
})

test('late 401 carrying old token retries with rotated token without second /auth/refresh', async () => {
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

  try {
    const res = await api.get('/messages')
    assert.equal(res.status, 200)
    assert.equal(refreshCount, 0)
    assert.deepEqual(authHeadersSeen, ['Bearer stale-access', 'Bearer new-access'])
    assert.equal(store.accessToken, 'new-access')
  } finally {
    api.defaults.adapter = originalAdapter
  }
})
