import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth.js'
import { notificationService } from '@/services/notificationService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

const POLL_INTERVAL_MS = 30000

export const useNotificationsStore = defineStore('notifications', () => {
  const authStore = useAuthStore()
  const guard = createRequestGuard()

  const items = ref([])
  const bellItems = ref([])
  const page = ref(1)
  const limit = ref(20)
  const total = ref(0)
  const loading = ref(false)
  const error = ref(null)
  const markingId = ref(null)
  const markingAll = ref(false)

  let pollTimer = null
  let listeningVisibility = false

  const unreadCount = computed(() => bellItems.value.filter((item) => item.readAt === null).length)

  async function fetchList(nextPage = page.value, { silent = false } = {}) {
    const gen = guard.capture()
    if (!silent) {
      loading.value = true
    }
    error.value = null
    try {
      const res = await notificationService.list({
        page: nextPage,
        limit: limit.value,
      })
      if (!guard.isCurrent(gen)) return
      items.value = res.items || []
      page.value = res.page ?? nextPage
      limit.value = res.limit ?? limit.value
      total.value = res.total ?? items.value.length
      if (page.value === 1) {
        bellItems.value = items.value
      }
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      error.value = normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen) && !silent) {
        loading.value = false
      }
    }
  }

  async function pollBell() {
    const gen = guard.capture()
    try {
      const res = await notificationService.list({
        page: 1,
        limit: limit.value,
      })
      if (!guard.isCurrent(gen)) return
      bellItems.value = res.items || []
      if (page.value === 1 && items.value.length > 0) {
        items.value = res.items || []
        total.value = res.total ?? items.value.length
      }
    } catch {
      // Background bell poll failure is silent so active screen stays responsive
    }
  }

  function applyReadTimestamp(list, id, readAt) {
    const target = list.find((item) => item.id === id)
    if (target) {
      target.readAt = readAt
    }
  }

  async function markRead(id) {
    const gen = guard.capture()
    markingId.value = id
    try {
      const updated = await notificationService.markRead(id)
      if (!guard.isCurrent(gen)) return null
      const readAt = updated?.readAt || new Date().toISOString()
      applyReadTimestamp(items.value, id, readAt)
      applyReadTimestamp(bellItems.value, id, readAt)
      return updated
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        markingId.value = null
      }
    }
  }

  async function markAllRead() {
    const gen = guard.capture()
    markingAll.value = true
    try {
      const res = await notificationService.markAllRead()
      if (!guard.isCurrent(gen)) return null
      const now = new Date().toISOString()
      for (const list of [items.value, bellItems.value]) {
        for (const item of list) {
          if (item.readAt === null) {
            item.readAt = now
          }
        }
      }
      await Promise.all([fetchList(page.value, { silent: true }), pollBell()])
      return res
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        markingAll.value = false
      }
    }
  }

  function pollOnce() {
    if (!authStore.isAuthenticated) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void pollBell()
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
    guard.invalidate()
    stopPolling()
    items.value = []
    bellItems.value = []
    page.value = 1
    total.value = 0
    loading.value = false
    error.value = null
    markingId.value = null
    markingAll.value = false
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
