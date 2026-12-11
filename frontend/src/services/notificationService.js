import api from './api.js'

export const notificationService = {
  list(params) {
    return api.get('/notifications', { params }).then((r) => r.data)
  },
  markRead(id) {
    return api.patch(`/notifications/${id}/read`).then((r) => r.data)
  },
  markAllRead() {
    return api.post('/notifications/read-all').then((r) => r.data)
  },
  getPreferences() {
    return api.get('/users/me/notification-preferences').then((r) => r.data)
  },
  updatePreferences(payload) {
    return api.put('/users/me/notification-preferences', payload).then((r) => r.data)
  },
}
