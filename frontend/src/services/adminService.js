import api from './api.js'

export const adminService = {
  listFeedback(params) {
    return api.get('/admin/feedback', { params }).then((r) => r.data)
  },
  reviewFeedback(id, status) {
    return api.patch(`/admin/feedback/${id}`, { status }).then((r) => r.data)
  },
  getSettings() {
    return api.get('/admin/settings').then((r) => r.data)
  },
  updateSettings(payload) {
    return api.put('/admin/settings', payload).then((r) => r.data)
  },
}
