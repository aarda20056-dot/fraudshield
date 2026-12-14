import { ref } from 'vue'
import { defineStore } from 'pinia'
import { messageService } from '@/services/messageService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

export const useHistoryStore = defineStore('history', () => {
  const items = ref([])
  const page = ref(1)
  const limit = ref(10)
  const total = ref(0)
  const filters = ref({
    label: '',
    riskLevel: '',
    from: '',
    to: '',
    q: '',
  })
  const loading = ref(false)
  const error = ref(null)

  const current = ref(null)
  const detailLoading = ref(false)
  const detailError = ref(null)
  const feedbackLoading = ref(false)
  const feedbackSubmitted = ref(false)
  const feedbackError = ref(null)

  let activeController = null

  async function fetchList(overrides = {}) {
    if (activeController) {
      activeController.abort()
    }
    const controller = new AbortController()
    activeController = controller

    loading.value = true
    error.value = null
    try {
      const params = {
        page: overrides.page ?? page.value,
        limit: overrides.limit ?? limit.value,
      }
      const f = overrides.filters ?? filters.value
      if (f.label) params.label = f.label
      if (f.riskLevel) params.riskLevel = f.riskLevel
      if (f.from) params.from = f.from
      if (f.to) params.to = f.to
      if (f.q?.trim()) params.q = f.q.trim()

      const res = await messageService.list(params, controller.signal)
      if (activeController !== controller) return
      items.value = res.items || []
      page.value = res.page ?? params.page
      limit.value = res.limit ?? params.limit
      total.value = res.total ?? items.value.length
    } catch (err) {
      if (
        activeController !== controller ||
        err?.name === 'CanceledError' ||
        err?.code === 'ERR_CANCELED'
      ) {
        return
      }
      error.value = normalizeApiError(err)
    } finally {
      if (activeController === controller) {
        loading.value = false
        activeController = null
      }
    }
  }

  async function fetchDetail(id) {
    detailLoading.value = true
    detailError.value = null
    feedbackSubmitted.value = false
    feedbackError.value = null
    current.value = null
    try {
      current.value = await messageService.getById(id)
      return current.value
    } catch (err) {
      detailError.value = normalizeApiError(err)
      throw detailError.value
    } finally {
      detailLoading.value = false
    }
  }

  async function submitDetailFeedback(messageId, payload) {
    feedbackLoading.value = true
    feedbackError.value = null
    try {
      const res = await messageService.submitFeedback(messageId, payload)
      feedbackSubmitted.value = true
      return res
    } catch (err) {
      feedbackError.value = normalizeApiError(err)
      throw feedbackError.value
    } finally {
      feedbackLoading.value = false
    }
  }

  function reset() {
    if (activeController) {
      activeController.abort()
      activeController = null
    }
    items.value = []
    page.value = 1
    total.value = 0
    filters.value = {
      label: '',
      riskLevel: '',
      from: '',
      to: '',
      q: '',
    }
    loading.value = false
    error.value = null
    current.value = null
    detailLoading.value = false
    detailError.value = null
    feedbackLoading.value = false
    feedbackSubmitted.value = false
    feedbackError.value = null
  }

  return {
    items,
    page,
    limit,
    total,
    filters,
    loading,
    error,
    current,
    detailLoading,
    detailError,
    feedbackLoading,
    feedbackSubmitted,
    feedbackError,
    fetchList,
    fetchDetail,
    submitDetailFeedback,
    reset,
  }
})
