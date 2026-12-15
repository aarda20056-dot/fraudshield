import { ref } from 'vue'
import { defineStore } from 'pinia'
import { complaintService } from '@/services/complaintService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

export const useComplaintsStore = defineStore('complaints', () => {
  const guard = createRequestGuard()
  const items = ref([])
  const page = ref(1)
  const limit = ref(10)
  const total = ref(0)
  const loading = ref(false)
  const error = ref(null)

  const current = ref(null)
  const detailLoading = ref(false)
  const detailError = ref(null)
  const submitting = ref(false)

  async function fetchList(nextPage = page.value) {
    const gen = guard.capture()
    loading.value = true
    error.value = null
    try {
      const res = await complaintService.list({ page: nextPage, limit: limit.value })
      if (!guard.isCurrent(gen)) return
      items.value = res.items || []
      page.value = res.page ?? nextPage
      limit.value = res.limit ?? limit.value
      total.value = res.total ?? items.value.length
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      error.value = normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        loading.value = false
      }
    }
  }

  async function fetchById(id) {
    const gen = guard.capture()
    detailLoading.value = true
    detailError.value = null
    try {
      const detail = await complaintService.getById(id)
      if (!guard.isCurrent(gen)) return null
      current.value = detail
      return detail
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      detailError.value = normalizeApiError(err)
      throw detailError.value
    } finally {
      if (guard.isCurrent(gen)) {
        detailLoading.value = false
      }
    }
  }

  async function createOrRetry(messageId) {
    const gen = guard.capture()
    submitting.value = true
    try {
      const created = await complaintService.create(messageId)
      if (!guard.isCurrent(gen)) return null
      return created
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        submitting.value = false
      }
    }
  }

  function reset() {
    guard.invalidate()
    items.value = []
    page.value = 1
    total.value = 0
    loading.value = false
    error.value = null
    current.value = null
    detailLoading.value = false
    detailError.value = null
    submitting.value = false
  }

  return {
    items,
    page,
    limit,
    total,
    loading,
    error,
    current,
    detailLoading,
    detailError,
    submitting,
    fetchList,
    fetchById,
    createOrRetry,
    reset,
  }
})
