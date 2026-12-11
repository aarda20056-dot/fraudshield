import api from './api.js'

export const educationService = {
  list(params) {
    return api.get('/education-contents', { params }).then((r) => r.data)
  },
  getBySlug(slug) {
    return api.get(`/education-contents/${slug}`).then((r) => r.data)
  },
}
