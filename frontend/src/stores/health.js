import { computed, ref } from 'vue'
import axios from 'axios'
import { defineStore } from 'pinia'
import { getApiRootUrl } from '@/services/api.js'

const POLL_INTERVAL_MS = 60000
const VISIBILITY_COOLDOWN_MS = 10000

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
  let requestSeq = 0
  let lastCheckedMs = 0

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
    if (status.value === 'ok') {
      return modes.value.modelBackend === 'real' && modes.value.safeBrowsingMode === 'live'
        ? 'live'
        : 'partialUnknown'
    }
    return 'unknown'
  })

  async function fetchHealth() {
    if (loading.value) return
    const seq = ++requestSeq
    loading.value = true
    try {
      const rootUrl = getApiRootUrl()
      const { data } = await axios.get(`${rootUrl}/health`, { timeout: 5000 })
      if (seq !== requestSeq) return
      status.value = data?.status || 'unknown'
      modes.value = {
        modelBackend: data?.modes?.modelBackend || 'unknown',
        safeBrowsingMode: data?.modes?.safeBrowsingMode || 'unknown',
      }
      modelVersion.value = data?.modelVersion || ''
      services.value = { ...DEFAULT_SERVICES, ...data?.services }
      unreachable.value = false
      lastCheckedMs = Date.now()
      lastCheckedAt.value = new Date(lastCheckedMs).toISOString()
    } catch {
      if (seq !== requestSeq) return
      unreachable.value = true
      status.value = 'unknown'
      modes.value = { ...DEFAULT_MODES }
      modelVersion.value = ''
      services.value = { ...DEFAULT_SERVICES }
      lastCheckedMs = Date.now()
    } finally {
      if (seq === requestSeq) {
        loading.value = false
      }
    }
  }

  function pollOnce() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void fetchHealth()
  }

  function handleVisibilityChange() {
    if (
      document.visibilityState === 'visible' &&
      pollTimer !== null &&
      Date.now() - lastCheckedMs >= VISIBILITY_COOLDOWN_MS
    ) {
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
