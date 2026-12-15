import { reactive, ref } from 'vue'
import { defineStore } from 'pinia'
import { statsService } from '@/services/statsService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

function createBucket() {
  return reactive({
    data: null,
    loading: false,
    error: null,
  })
}

function resetBucket(bucket) {
  bucket.data = null
  bucket.loading = false
  bucket.error = null
}

async function runBucket(guard, bucket, fetcher) {
  const gen = guard.capture()
  bucket.loading = true
  bucket.error = null
  try {
    const res = await fetcher()
    if (!guard.isCurrent(gen)) return
    bucket.data = res
  } catch (err) {
    if (!guard.isCurrent(gen)) return
    bucket.error = normalizeApiError(err)
  } finally {
    if (guard.isCurrent(gen)) {
      bucket.loading = false
    }
  }
}

export const useStatsStore = defineStore('stats', () => {
  const guard = createRequestGuard()
  const weeks = ref(8)
  const limit = ref(10)

  const summary = createBucket()
  const weeklyByCategory = createBucket()
  const topReportedNumbers = createBucket()
  const maliciousDomains = createBucket()

  function fetchSummary() {
    return runBucket(guard, summary, () => statsService.getSummary({ weeks: weeks.value }))
  }

  function fetchWeeklyByCategory() {
    return runBucket(guard, weeklyByCategory, () =>
      statsService.getWeeklyByCategory({ weeks: weeks.value })
    )
  }

  function fetchTopReportedNumbers() {
    return runBucket(guard, topReportedNumbers, () =>
      statsService.getTopReportedNumbers({ weeks: weeks.value, limit: limit.value })
    )
  }

  function fetchMaliciousDomains() {
    return runBucket(guard, maliciousDomains, () =>
      statsService.getMaliciousDomains({ weeks: weeks.value, limit: limit.value })
    )
  }

  async function fetchAll() {
    await Promise.allSettled([
      fetchSummary(),
      fetchWeeklyByCategory(),
      fetchTopReportedNumbers(),
      fetchMaliciousDomains(),
    ])
  }

  function reset() {
    guard.invalidate()
    weeks.value = 8
    limit.value = 10
    resetBucket(summary)
    resetBucket(weeklyByCategory)
    resetBucket(topReportedNumbers)
    resetBucket(maliciousDomains)
  }

  return {
    weeks,
    limit,
    summary,
    weeklyByCategory,
    topReportedNumbers,
    maliciousDomains,
    fetchSummary,
    fetchWeeklyByCategory,
    fetchTopReportedNumbers,
    fetchMaliciousDomains,
    fetchAll,
    reset,
  }
})
