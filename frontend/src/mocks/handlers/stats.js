import { http, HttpResponse } from 'msw'
import {
  mockStatsSummary,
  mockStatsWeeklyByCategory,
  mockStatsTopReportedNumbers,
  mockStatsMaliciousDomains,
} from '../fixtures/stats.js'
import { maybeApplyScenario } from './scenarios.js'

export const statsHandlers = [
  http.get('*/api/v1/stats/summary', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const weeks = Number(url.searchParams.get('weeks') || 8)
    return HttpResponse.json({ ...mockStatsSummary, weeks })
  }),

  http.get('*/api/v1/stats/weekly-by-category', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    return HttpResponse.json(mockStatsWeeklyByCategory)
  }),

  http.get('*/api/v1/stats/top-reported-numbers', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const weeks = Number(url.searchParams.get('weeks') || 8)
    const limit = Number(url.searchParams.get('limit') || 10)
    return HttpResponse.json({
      ...mockStatsTopReportedNumbers,
      weeks,
      limit,
      items: mockStatsTopReportedNumbers.items.slice(0, limit),
    })
  }),

  http.get('*/api/v1/stats/malicious-domains', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const weeks = Number(url.searchParams.get('weeks') || 8)
    const limit = Number(url.searchParams.get('limit') || 10)
    return HttpResponse.json({
      ...mockStatsMaliciousDomains,
      weeks,
      limit,
      items: mockStatsMaliciousDomains.items.slice(0, limit),
    })
  }),
]
