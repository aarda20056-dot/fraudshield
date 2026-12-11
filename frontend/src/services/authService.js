import api from './api.js'

export const authService = {
  register(payload) {
    return api.post('/auth/register', payload).then((r) => r.data)
  },
  login(payload) {
    return api.post('/auth/login', payload).then((r) => r.data)
  },
  refresh(refreshToken) {
    return api.post('/auth/refresh', { refreshToken }).then((r) => r.data)
  },
  logout(refreshToken) {
    return api.post('/auth/logout', { refreshToken }).then((r) => r.data)
  },
  getMe() {
    return api.get('/users/me').then((r) => r.data)
  },
  updateMe(payload) {
    return api.patch('/users/me', payload).then((r) => r.data)
  },
  listDevices(params) {
    return api.get('/users/me/devices', { params }).then((r) => r.data)
  },
}
