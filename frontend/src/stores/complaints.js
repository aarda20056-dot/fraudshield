import { ref } from 'vue'
import { defineStore } from 'pinia'
import { complaintService } from '@/services/complaintService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

export const useComplaintsStore = defineStore('complaints', () => {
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
    loading.value = true
    error.value = null
    try {
      const res = await complaintService.list({ page: nextPage, limit: limit.value })
      items.value = res.items || []
      page.value = res.page ?? nextPage
      limit.value = res.limit ?? limit.value
      total.value = res.total ?? items.value.length
    } catch (err) {
      error.value = normalizeApiError(err)
    } finally {
      loading.value = false
    }
  }

  async function fetchById(id) {
    detailLoading.value = true
    detailError.value = null
    try {
      current.value = await complaintService.getById(id)
      return current.value
    } catch (err) {
      detailError.value = normalizeApiError(err)
      throw detailError.value
    } finally {
      detailLoading.value = false
    }
  }

  async function createOrRetry(messageId) {
    submitting.value = true
    try {
      const created = await complaintService.create(messageId)
      return created
    } catch (err) {
      throw normalizeApiError(err)
    } finally {
      submitting.value = false
    }
  }

  function reset() {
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
