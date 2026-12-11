import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth.js'
import { notificationService } from '@/services/notificationService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

const POLL_INTERVAL_MS = 30000

export const useNotificationsStore = defineStore('notifications', () => {
  const authStore = useAuthStore()

  const items = ref([])
  const page = ref(1)
  const limit = ref(20)
  const total = ref(0)
  const loading = ref(false)
  const error = ref(null)
  const markingId = ref(null)
  const markingAll = ref(false)

  let pollTimer = null
  let listeningVisibility = false

  const unreadCount = computed(() => items.value.filter((item) => item.readAt === null).length)

  async function fetchList(nextPage = page.value, { silent = false } = {}) {
    if (!silent) {
      loading.value = true
    }
    error.value = null
    try {
      const res = await notificationService.list({
        page: nextPage,
        limit: limit.value,
      })
      items.value = res.items || []
      page.value = res.page ?? nextPage
      limit.value = res.limit ?? limit.value
      total.value = res.total ?? items.value.length
    } catch (err) {
      error.value = normalizeApiError(err)
    } finally {
      if (!silent) {
        loading.value = false
      }
    }
  }

  async function markRead(id) {
    markingId.value = id
    try {
      const updated = await notificationService.markRead(id)
      const target = items.value.find((item) => item.id === id)
      if (target) {
        target.readAt = updated?.readAt || new Date().toISOString()
      }
      return updated
    } catch (err) {
      throw normalizeApiError(err)
    } finally {
      markingId.value = null
    }
  }

  async function markAllRead() {
    markingAll.value = true
    try {
      const res = await notificationService.markAllRead()
      const now = new Date().toISOString()
      for (const item of items.value) {
        if (item.readAt === null) {
          item.readAt = now
        }
      }
      await fetchList(page.value, { silent: true })
      return res
    } catch (err) {
      throw normalizeApiError(err)
    } finally {
      markingAll.value = false
    }
  }

  function pollOnce() {
    if (!authStore.isAuthenticated) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void fetchList(page.value, { silent: true })
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'visible' && pollTimer !== null) {
      pollOnce()
    }
  }

  function startPolling() {
    if (pollTimer !== null) return
    if (typeof document !== 'undefined') {
      if (document.visibilityState !== 'hidden') {
        pollOnce()
      }
      if (!listeningVisibility) {
        document.addEventListener('visibilitychange', handleVisibilityChange)
        listeningVisibility = true
      }
    } else {
      pollOnce()
    }
    pollTimer = setInterval(pollOnce, POLL_INTERVAL_MS)
  }

  function stopPolling() {
    if (pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (typeof document !== 'undefined' && listeningVisibility) {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      listeningVisibility = false
    }
  }

  function reset() {
    stopPolling()
    items.value = []
    page.value = 1
    total.value = 0
    error.value = null
  }

  return {
    items,
    page,
    limit,
    total,
    loading,
    error,
    markingId,
    markingAll,
    unreadCount,
    fetchList,
    markRead,
    markAllRead,
    startPolling,
    stopPolling,
    reset,
  }
})
