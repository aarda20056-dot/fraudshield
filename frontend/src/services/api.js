import axios from 'axios'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
  withCredentials: false,
  headers: {
    'Content-Type': 'application/json',
  },
})

export function getApiRootUrl() {
  return apiBaseUrl.replace(/\/api\/v1\/?$/, '')
}

let tokenAccessors = {
  getAccessToken: () => localStorage.getItem('fs_access_token'),
  refreshTokens: null,
  onAuthFailure: null,
}

export function configureApiAuth(accessors) {
  tokenAccessors = { ...tokenAccessors, ...accessors }
}

api.interceptors.request.use((config) => {
  const token = tokenAccessors.getAccessToken?.()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let activeRefreshPromise = null

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config
    const status = error?.response?.status
    const url = originalRequest?.url || ''

    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/refresh')
    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint &&
      typeof tokenAccessors.refreshTokens === 'function'
    ) {
      originalRequest._retry = true
      try {
        if (!activeRefreshPromise) {
          activeRefreshPromise = tokenAccessors.refreshTokens().finally(() => {
            activeRefreshPromise = null
          })
        }
        const newAccessToken = await activeRefreshPromise
        if (newAccessToken) {
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
          return api(originalRequest)
        }
      } catch (refreshError) {
        tokenAccessors.onAuthFailure?.()
        return Promise.reject(refreshError)
      }
      tokenAccessors.onAuthFailure?.()
    }

    return Promise.reject(error)
  }
)

export default api
