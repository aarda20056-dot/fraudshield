import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import api from '@/services/api.js'
import { useAuthStore } from '@/stores/auth.js'
import router from '@/router/index.js'

const server = setupServer()

beforeAll(() => {
  api.defaults.adapter = 'fetch'
  server.listen({ onUnhandledRequest: 'error' })
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe('Auth single-flight 401 refresh and router guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    sessionStorage.clear()
  })

  it('uses body refreshToken once across concurrent 401s without credentials cookies', async () => {
    expect(api.defaults.withCredentials).toBe(false)

    localStorage.setItem('fs_access_token', 'expired-access')
    localStorage.setItem('fs_refresh_token', 'old-refresh-token-1234567890abcdef')

    let refreshCalls = 0
    let seenBody = null

    server.use(
      http.get('*/api/v1/messages', ({ request }) => {
        if (request.headers.get('authorization') === 'Bearer fresh-access') {
          return HttpResponse.json({ items: [], page: 1, limit: 10, total: 0 })
        }
        return HttpResponse.json({ code: 'TOKEN_EXPIRED', message: 'expired' }, { status: 401 })
      }),
      http.get('*/api/v1/complaints', ({ request }) => {
        if (request.headers.get('authorization') === 'Bearer fresh-access') {
          return HttpResponse.json({ items: [], page: 1, limit: 10, total: 0 })
        }
        return HttpResponse.json({ code: 'TOKEN_EXPIRED', message: 'expired' }, { status: 401 })
      }),
      http.post('*/api/v1/auth/refresh', async ({ request }) => {
        refreshCalls += 1
        seenBody = await request.json()
        return HttpResponse.json({
          accessToken: 'fresh-access',
          refreshToken: 'fresh-refresh-token-abcdef',
          tokenType: 'Bearer',
          expiresIn: 900,
        })
      })
    )

    const authStore = useAuthStore()
    authStore.user = { id: 'u1', email: 'u1@example.com', fullName: 'Test', role: 'user' }

    const [msgRes, cmpRes] = await Promise.all([api.get('/messages'), api.get('/complaints')])
    expect(msgRes.status).toBe(200)
    expect(cmpRes.status).toBe(200)
    expect(refreshCalls).toBe(1)
    expect(seenBody).toEqual({ refreshToken: 'old-refresh-token-1234567890abcdef' })
    expect(localStorage.getItem('fs_access_token')).toBe('fresh-access')
    expect(localStorage.getItem('fs_refresh_token')).toBe('fresh-refresh-token-abcdef')
  })

  it('redirects unauthenticated users to /login and blocks non-admins from /admin/stats', async () => {
    await router.push('/analyze')
    await router.isReady()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/analyze')

    server.use(
      http.get('*/api/v1/users/me', () =>
        HttpResponse.json({
          id: 'u1',
          email: 'ayse@example.com',
          fullName: 'Ayşe',
          role: 'user',
          preferences: { notifications: { email: true, inApp: true }, shareMessageText: false },
        })
      )
    )

    const authStore = useAuthStore()
    authStore.setTokens('valid-user-token', 'valid-refresh')
    await authStore.fetchMe()

    await router.push('/admin/stats')
    expect(router.currentRoute.value.path).toBe('/403')

    authStore.user = { ...authStore.user, role: 'admin' }
    await router.push('/admin/stats')
    expect(router.currentRoute.value.path).toBe('/admin/stats')
  })

  it('clears tokens and session when refresh token fails with 401', async () => {
    const authStore = useAuthStore()
    authStore.setTokens('expired-access', 'expired-refresh-token-1234567890')
    authStore.user = { id: 'u1', email: 'u1@example.com', fullName: 'Test', role: 'user' }

    server.use(
      http.get('*/api/v1/messages', () =>
        HttpResponse.json({ code: 'TOKEN_EXPIRED', message: 'expired' }, { status: 401 })
      ),
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json(
          { code: 'INVALID_REFRESH_TOKEN', message: 'invalid refresh' },
          { status: 401 }
        )
      )
    )

    await expect(api.get('/messages')).rejects.toBeDefined()
    expect(localStorage.getItem('fs_access_token')).toBeNull()
    expect(localStorage.getItem('fs_refresh_token')).toBeNull()
    expect(authStore.user).toBeNull()
    expect(authStore.isAuthenticated).toBe(false)
    expect(authStore.sessionExpired).toBe(true)

    // Giriş ekranına geçiş sayfayı yeniden yükler; bilgi yeni depoda da durur
    setActivePinia(createPinia())
    expect(useAuthStore().sessionExpired).toBe(true)
  })

  it('forgets the expired session after a new login and never sets it on logout', async () => {
    sessionStorage.setItem('fs_session_expired', '1')
    const authStore = useAuthStore()
    server.use(
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json({
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          user: { id: 'u1', email: 'u1@example.com', fullName: 'Test', role: 'user' },
        })
      ),
      http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })),
      http.get('*/api/v1/notifications', () =>
        HttpResponse.json({ code: 'UNAUTHORIZED', message: 'no token' }, { status: 401 })
      )
    )

    await authStore.login({ email: 'u1@example.com', password: 'secret-pass' })
    expect(authStore.sessionExpired).toBe(false)
    expect(sessionStorage.getItem('fs_session_expired')).toBeNull()

    await authStore.logout()
    await expect(api.get('/notifications')).rejects.toBeDefined()
    expect(authStore.sessionExpired).toBe(false)
  })
})
