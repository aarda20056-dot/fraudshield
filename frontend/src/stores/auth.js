import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { authService } from '@/services/authService.js'
import { configureApiAuth } from '@/services/api.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

const ACCESS_KEY = 'fs_access_token'
const REFRESH_KEY = 'fs_refresh_token'
// Giriş ekranına tam sayfa geçişten sonra da okunabilsin diye sekmede tutulur
const EXPIRED_KEY = 'fs_session_expired'

function createRandomSuffix() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().slice(0, 8)
  }
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0].toString(16)
}

async function performRegister(payload) {
  try {
    return await authService.register(payload)
  } catch (err) {
    throw normalizeApiError(err)
  }
}

export const useAuthStore = defineStore('auth', () => {
  const accessToken = ref(localStorage.getItem(ACCESS_KEY) || '')
  const refreshToken = ref(localStorage.getItem(REFRESH_KEY) || '')
  const user = ref(null)
  const initialized = ref(false)
  const hydrateError = ref(null)
  const sessionExpired = ref(sessionStorage.getItem(EXPIRED_KEY) === '1')
  let hydratePromise = null
  const sessionGuard = createRequestGuard()

  const isAuthenticated = computed(() => Boolean(accessToken.value && user.value))
  const isAdmin = computed(() => user.value?.role === 'admin')

  function setTokens(newAccess, newRefresh) {
    accessToken.value = newAccess || ''
    refreshToken.value = newRefresh || ''
    if (accessToken.value) {
      localStorage.setItem(ACCESS_KEY, accessToken.value)
    } else {
      localStorage.removeItem(ACCESS_KEY)
    }
    if (refreshToken.value) {
      localStorage.setItem(REFRESH_KEY, refreshToken.value)
    } else {
      localStorage.removeItem(REFRESH_KEY)
    }
  }

  function setSessionExpired(expired) {
    sessionExpired.value = expired
    if (expired) {
      sessionStorage.setItem(EXPIRED_KEY, '1')
    } else {
      sessionStorage.removeItem(EXPIRED_KEY)
    }
  }

  function clearSession() {
    sessionGuard.invalidate()
    hydratePromise = null
    setTokens('', '')
    user.value = null
    hydrateError.value = null
  }

  async function fetchMe() {
    const gen = sessionGuard.capture()
    const me = await authService.getMe()
    if (!sessionGuard.isCurrent(gen)) return null
    user.value = me
    return me
  }

  async function refresh() {
    const gen = sessionGuard.capture()
    if (!refreshToken.value) {
      throw new Error('NO_REFRESH_TOKEN')
    }
    const res = await authService.refresh(refreshToken.value)
    if (!sessionGuard.isCurrent(gen)) return null
    setTokens(res.accessToken, res.refreshToken || refreshToken.value)
    return res.accessToken
  }

  async function recoverFromUnauthorized(gen) {
    if (!refreshToken.value) {
      if (sessionGuard.isCurrent(gen)) {
        clearSession()
      }
      return
    }
    try {
      const nextToken = await refresh()
      if (!sessionGuard.isCurrent(gen) || !nextToken) return
      await fetchMe()
    } catch (refreshErr) {
      if (!sessionGuard.isCurrent(gen)) return
      if (refreshErr?.response?.status === 401 || refreshErr?.message === 'NO_REFRESH_TOKEN') {
        clearSession()
      } else {
        hydrateError.value = normalizeApiError(refreshErr)
      }
    }
  }

  async function hydrate() {
    if (initialized.value) return
    if (hydratePromise) return hydratePromise

    const gen = sessionGuard.capture()
    hydrateError.value = null
    hydratePromise = (async () => {
      if (accessToken.value) {
        try {
          await fetchMe()
        } catch (err) {
          if (!sessionGuard.isCurrent(gen)) return
          const status = err?.response?.status
          const url = err?.config?.url || ''
          if (status === 401) {
            if (err?.config?._retry || url.includes('/auth/refresh')) {
              clearSession()
            } else {
              await recoverFromUnauthorized(gen)
            }
          } else if (err?.message === 'NO_REFRESH_TOKEN') {
            clearSession()
          } else {
            hydrateError.value = normalizeApiError(err)
          }
        }
      }
      if (sessionGuard.isCurrent(gen)) {
        initialized.value = true
      }
      hydratePromise = null
    })()

    return hydratePromise
  }

  async function login({ email, password }) {
    sessionGuard.invalidate()
    const gen = sessionGuard.capture()
    hydrateError.value = null
    try {
      const deviceId = localStorage.getItem('fs_device_id') || `web-${createRandomSuffix()}`
      localStorage.setItem('fs_device_id', deviceId)

      const res = await authService.login({ email, password, deviceId })
      if (!sessionGuard.isCurrent(gen)) return null
      setTokens(res.accessToken, res.refreshToken)
      user.value = res.user
      initialized.value = true
      setSessionExpired(false)
      return res.user
    } catch (err) {
      throw normalizeApiError(err)
    }
  }

  function register({ email, password, fullName }) {
    return performRegister({ email, password, fullName })
  }

  async function logout() {
    const tokenToRevoke = refreshToken.value
    clearSession()
    if (tokenToRevoke) {
      try {
        await authService.logout(tokenToRevoke)
      } catch {
        // Session is already cleared locally
      }
    }
  }

  configureApiAuth({
    getAccessToken: () => accessToken.value,
    refreshTokens: refresh,
    onAuthFailure: () => {
      // Çıkıştan sonra dönen 401'de belirteç kalmamıştır; o durum "süresi doldu" sayılmaz
      if (accessToken.value || refreshToken.value) setSessionExpired(true)
      clearSession()
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        const redirect = encodeURIComponent(window.location.pathname + window.location.search)
        window.location.assign(`/login?redirect=${redirect}`)
      }
    },
  })

  return {
    accessToken,
    refreshToken,
    user,
    initialized,
    hydrateError,
    sessionExpired,
    isAuthenticated,
    isAdmin,
    setTokens,
    clearSession,
    hydrate,
    fetchMe,
    refresh,
    login,
    register,
    logout,
  }
})
