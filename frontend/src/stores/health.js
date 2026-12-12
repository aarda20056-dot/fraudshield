import { computed, ref } from 'vue'
import axios from 'axios'
import { defineStore } from 'pinia'
import { getApiRootUrl } from '@/services/api.js'

const POLL_INTERVAL_MS = 60000

const DEFAULT_MODES = {
  modelBackend: 'unknown',
  safeBrowsingMode: 'unknown',
}

const DEFAULT_SERVICES = {
  mongo: null,
  mlService: null,
  linkCheck: null,
  notification: null,
  complaintSoap: null,
}

export const useHealthStore = defineStore('health', () => {
  const isFrontendMock = import.meta.env.VITE_USE_MOCKS === 'true'

  const status = ref('unknown')
  const modes = ref({ ...DEFAULT_MODES })
  const modelVersion = ref('')
  const services = ref({ ...DEFAULT_SERVICES })
  const unreachable = ref(false)
  const loading = ref(false)
  const lastCheckedAt = ref(null)

  let pollTimer = null
  let listeningVisibility = false

  const isMockModeActive = computed(
    () =>
      isFrontendMock ||
      modes.value.modelBackend === 'stub' ||
      modes.value.safeBrowsingMode === 'mock'
  )

  const overallState = computed(() => {
    if (unreachable.value) return 'unreachable'
    if (isMockModeActive.value) return 'mock'
    if (status.value === 'degraded') return 'degraded'
    if (status.value === 'ok') return 'live'
    return 'unknown'
  })

  async function fetchHealth() {
    loading.value = true
    try {
      const rootUrl = getApiRootUrl()
      const { data } = await axios.get(`${rootUrl}/health`, { timeout: 5000 })
      status.value = data?.status || 'unknown'
      modes.value = {
        modelBackend: data?.modes?.modelBackend || 'unknown',
        safeBrowsingMode: data?.modes?.safeBrowsingMode || 'unknown',
      }
      modelVersion.value = data?.modelVersion || ''
      services.value = {
        ...DEFAULT_SERVICES,
        ...(data?.services || {}),
      }
      unreachable.value = false
      lastCheckedAt.value = new Date().toISOString()
    } catch {
      unreachable.value = true
      status.value = 'unknown'
    } finally {
      loading.value = false
    }
  }

  function pollOnce() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void fetchHealth()
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'visible' && pollTimer !== null) {
      pollOnce()
    }
  }

  function startPolling() {
    if (pollTimer !== null) return
    pollOnce()
    if (typeof document !== 'undefined' && !listeningVisibility) {
      document.addEventListener('visibilitychange', handleVisibilityChange)
      listeningVisibility = true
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

  return {
    isFrontendMock,
    status,
    modes,
    modelVersion,
    services,
    unreachable,
    loading,
    lastCheckedAt,
    isMockModeActive,
    overallState,
    fetchHealth,
    startPolling,
    stopPolling,
  }
})
