import { ref } from 'vue'
import { defineStore } from 'pinia'
import { educationService } from '@/services/educationService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

export const useEducationStore = defineStore('education', () => {
  const items = ref([])
  const page = ref(1)
  const limit = ref(20)
  const total = ref(0)
  const loading = ref(false)
  const error = ref(null)

  const current = ref(null)
  const detailLoading = ref(false)
  const detailError = ref(null)
  const notFound = ref(false)

  async function fetchList(params = {}) {
    loading.value = true
    error.value = null
    try {
      const res = await educationService.list({
        page: params.page ?? 1,
        limit: params.limit ?? limit.value,
        ...(params.category ? { category: params.category } : {}),
      })
      items.value = res.items || []
      page.value = res.page ?? 1
      limit.value = res.limit ?? limit.value
      total.value = res.total ?? items.value.length
    } catch (err) {
      error.value = normalizeApiError(err)
    } finally {
      loading.value = false
    }
  }

  async function fetchBySlug(slug) {
    detailLoading.value = true
    detailError.value = null
    notFound.value = false
    current.value = null
    try {
      current.value = await educationService.getBySlug(slug)
      return current.value
    } catch (err) {
      const normalized = normalizeApiError(err)
      if (normalized.status === 404) {
        notFound.value = true
      } else {
        detailError.value = normalized
      }
      return null
    } finally {
      detailLoading.value = false
    }
  }

  function findSlugByCategory(categorySlug) {
    if (!categorySlug) return null
    const match = items.value.find((item) => item.categorySlug === categorySlug)
    return match?.slug || null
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
    notFound,
    fetchList,
    fetchBySlug,
    findSlugByCategory,
  }
})
