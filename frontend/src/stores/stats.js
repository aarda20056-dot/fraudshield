import { reactive, ref } from 'vue'
import { defineStore } from 'pinia'
import { statsService } from '@/services/statsService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

function createBucket() {
  return reactive({
    data: null,
    loading: false,
    error: null,
  })
}

export const useStatsStore = defineStore('stats', () => {
  const weeks = ref(8)
  const limit = ref(10)

  const summary = createBucket()
  const weeklyByCategory = createBucket()
  const topReportedNumbers = createBucket()
  const maliciousDomains = createBucket()

  async function runBucket(bucket, fetcher) {
    bucket.loading = true
    bucket.error = null
    try {
      bucket.data = await fetcher()
    } catch (err) {
      bucket.error = normalizeApiError(err)
    } finally {
      bucket.loading = false
    }
  }

  function fetchSummary() {
    return runBucket(summary, () => statsService.getSummary({ weeks: weeks.value }))
  }

  function fetchWeeklyByCategory() {
    return runBucket(weeklyByCategory, () =>
      statsService.getWeeklyByCategory({ weeks: weeks.value })
    )
  }

  function fetchTopReportedNumbers() {
    return runBucket(topReportedNumbers, () =>
      statsService.getTopReportedNumbers({ weeks: weeks.value, limit: limit.value })
    )
  }

  function fetchMaliciousDomains() {
    return runBucket(maliciousDomains, () =>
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
  }
})
