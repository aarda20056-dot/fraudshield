import { ref } from 'vue'
import { defineStore } from 'pinia'
import { adminService } from '@/services/adminService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

export const DEFAULT_THRESHOLDS = {
  'risk.mediumThreshold': 40,
  'risk.highThreshold': 70,
}

export const useAdminStore = defineStore('admin', () => {
  const guard = createRequestGuard()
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
    const gen = guard.capture()
    feedbackLoading.value = true
    feedbackError.value = null
    try {
      const res = await adminService.listFeedback({
        status: 'pending',
        page: nextPage,
        limit: feedbackLimit.value,
      })
      if (!guard.isCurrent(gen)) return
      feedbackItems.value = res.items || []
      feedbackPage.value = res.page ?? nextPage
      feedbackLimit.value = res.limit ?? feedbackLimit.value
      feedbackTotal.value = res.total ?? feedbackItems.value.length
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      feedbackError.value = normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        feedbackLoading.value = false
      }
    }
  }

  async function reviewFeedback(id, status) {
    const gen = guard.capture()
    reviewingId.value = id
    try {
      const updated = await adminService.reviewFeedback(id, status)
      if (!guard.isCurrent(gen)) return null
      feedbackItems.value = feedbackItems.value.filter((item) => item.id !== id)
      feedbackTotal.value = Math.max(0, feedbackTotal.value - 1)
      return updated
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        reviewingId.value = ''
      }
    }
  }

  async function fetchSettings() {
    const gen = guard.capture()
    settingsLoading.value = true
    settingsError.value = null
    try {
      const data = await adminService.getSettings()
      if (!guard.isCurrent(gen)) return null
      settings.value = {
        'risk.mediumThreshold':
          data?.['risk.mediumThreshold'] ?? DEFAULT_THRESHOLDS['risk.mediumThreshold'],
        'risk.highThreshold':
          data?.['risk.highThreshold'] ?? DEFAULT_THRESHOLDS['risk.highThreshold'],
      }
      return settings.value
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      settingsError.value = normalizeApiError(err)
      return null
    } finally {
      if (guard.isCurrent(gen)) {
        settingsLoading.value = false
      }
    }
  }

  async function updateSettings(payload) {
    const gen = guard.capture()
    settingsSaving.value = true
    settingsError.value = null
    try {
      const data = await adminService.updateSettings(payload)
      if (!guard.isCurrent(gen)) return null
      settings.value = {
        'risk.mediumThreshold': data?.['risk.mediumThreshold'] ?? payload['risk.mediumThreshold'],
        'risk.highThreshold': data?.['risk.highThreshold'] ?? payload['risk.highThreshold'],
      }
      return settings.value
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      settingsError.value = normalizeApiError(err)
      throw settingsError.value
    } finally {
      if (guard.isCurrent(gen)) {
        settingsSaving.value = false
      }
    }
  }

  function reset() {
    guard.invalidate()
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
