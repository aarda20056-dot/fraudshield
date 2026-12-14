import { ref } from 'vue'
import { defineStore } from 'pinia'
import { adminService } from '@/services/adminService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

export const DEFAULT_THRESHOLDS = {
  'risk.mediumThreshold': 40,
  'risk.highThreshold': 70,
}

export const useAdminStore = defineStore('admin', () => {
  const feedbackItems = ref([])
  const feedbackPage = ref(1)
  const feedbackLimit = ref(10)
  const feedbackTotal = ref(0)
  const feedbackLoading = ref(false)
  const feedbackError = ref(null)
  const reviewingId = ref('')

  const settings = ref({ ...DEFAULT_THRESHOLDS })
  const settingsLoading = ref(false)
  const settingsSaving = ref(false)
  const settingsError = ref(null)

  async function fetchPendingFeedback(nextPage = feedbackPage.value) {
    feedbackLoading.value = true
    feedbackError.value = null
    try {
      const res = await adminService.listFeedback({
        status: 'pending',
        page: nextPage,
        limit: feedbackLimit.value,
      })
      feedbackItems.value = res.items || []
      feedbackPage.value = res.page ?? nextPage
      feedbackLimit.value = res.limit ?? feedbackLimit.value
      feedbackTotal.value = res.total ?? feedbackItems.value.length
    } catch (err) {
      feedbackError.value = normalizeApiError(err)
    } finally {
      feedbackLoading.value = false
    }
  }

  async function reviewFeedback(id, status) {
    reviewingId.value = id
    try {
      const updated = await adminService.reviewFeedback(id, status)
      feedbackItems.value = feedbackItems.value.filter((item) => item.id !== id)
      feedbackTotal.value = Math.max(0, feedbackTotal.value - 1)
      return updated
    } catch (err) {
      throw normalizeApiError(err)
    } finally {
      reviewingId.value = ''
    }
  }

  async function fetchSettings() {
    settingsLoading.value = true
    settingsError.value = null
    try {
      const data = await adminService.getSettings()
      settings.value = {
        'risk.mediumThreshold':
          data?.['risk.mediumThreshold'] ?? DEFAULT_THRESHOLDS['risk.mediumThreshold'],
        'risk.highThreshold':
          data?.['risk.highThreshold'] ?? DEFAULT_THRESHOLDS['risk.highThreshold'],
      }
      return settings.value
    } catch (err) {
      settingsError.value = normalizeApiError(err)
      return null
    } finally {
      settingsLoading.value = false
    }
  }

  async function updateSettings(payload) {
    settingsSaving.value = true
    settingsError.value = null
    try {
      const data = await adminService.updateSettings(payload)
      settings.value = {
        'risk.mediumThreshold': data?.['risk.mediumThreshold'] ?? payload['risk.mediumThreshold'],
        'risk.highThreshold': data?.['risk.highThreshold'] ?? payload['risk.highThreshold'],
      }
      return settings.value
    } catch (err) {
      settingsError.value = normalizeApiError(err)
      throw settingsError.value
    } finally {
      settingsSaving.value = false
    }
  }

  function reset() {
    feedbackItems.value = []
    feedbackPage.value = 1
    feedbackTotal.value = 0
    feedbackLoading.value = false
    feedbackError.value = null
    reviewingId.value = ''
    settings.value = { ...DEFAULT_THRESHOLDS }
    settingsLoading.value = false
    settingsSaving.value = false
    settingsError.value = null
  }

  return {
    feedbackItems,
    feedbackPage,
    feedbackLimit,
    feedbackTotal,
    feedbackLoading,
    feedbackError,
    reviewingId,
    settings,
    settingsLoading,
    settingsSaving,
    settingsError,
    fetchPendingFeedback,
    reviewFeedback,
    fetchSettings,
    updateSettings,
    reset,
  }
})
