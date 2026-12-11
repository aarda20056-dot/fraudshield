import api from './api.js'

export const familyService = {
  createGroup(name) {
    return api.post('/family-groups', { name }).then((r) => r.data)
  },
  getMine() {
    return api.get('/family-groups/mine').then((r) => r.data)
  },
  inviteMember(groupId, email) {
    return api.post(`/family-groups/${groupId}/invites`, { email }).then((r) => r.data)
  },
  acceptInvite(token) {
    return api.post(`/family-invites/${token}/accept`).then((r) => r.data)
  },
  removeMember(groupId, userId) {
    return api.delete(`/family-groups/${groupId}/members/${userId}`).then((r) => r.data)
  },
  listAlerts(params) {
    return api.get('/family-alerts', { params }).then((r) => r.data)
  },
}
