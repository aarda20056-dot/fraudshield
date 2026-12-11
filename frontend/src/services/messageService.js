import api from './api.js'

export const messageService = {
  analyze(payload) {
    return api.post('/messages/analyze', payload).then((r) => r.data)
  },
  list(params, signal) {
    return api.get('/messages', { params, signal }).then((r) => r.data)
  },
  getById(id) {
    return api.get(`/messages/${id}`).then((r) => r.data)
  },
  submitFeedback(id, payload) {
    return api.post(`/messages/${id}/feedback`, payload).then((r) => r.data)
  },
}
