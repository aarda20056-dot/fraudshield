import api from './api.js'

export const complaintService = {
  create(messageId) {
    return api.post('/complaints', { messageId }).then((r) => r.data)
  },
  list(params) {
    return api.get('/complaints', { params }).then((r) => r.data)
  },
  getById(id) {
    return api.get(`/complaints/${id}`).then((r) => r.data)
  },
}
