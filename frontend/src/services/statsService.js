import api from './api.js'

export const statsService = {
  getSummary(params) {
    return api.get('/stats/summary', { params }).then((r) => r.data)
  },
  getWeeklyByCategory(params) {
    return api.get('/stats/weekly-by-category', { params }).then((r) => r.data)
  },
  getTopReportedNumbers(params) {
    return api.get('/stats/top-reported-numbers', { params }).then((r) => r.data)
  },
  getMaliciousDomains(params) {
    return api.get('/stats/malicious-domains', { params }).then((r) => r.data)
  },
}
