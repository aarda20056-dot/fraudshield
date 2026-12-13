import { http, HttpResponse } from 'msw'
import { mockState } from '../state.js'
import { errorJson, maybeApplyScenario, paginate } from './scenarios.js'

function toEducationSummary(item) {
  const summary = { ...item }
  delete summary.body
  delete summary.updatedAt
  return summary
}

export const educationHandlers = [
  http.get('*/api/v1/education-contents', async ({ request }) => {
    const scenarioRes = await maybeApplyScenario(request, { allowEmptyList: true })
    if (scenarioRes) return scenarioRes

    const url = new URL(request.url)
    const category = url.searchParams.get('category')
    const filtered = category
      ? mockState.educationContents.filter((e) => e.categorySlug === category)
      : mockState.educationContents
    const result = paginate(filtered, url)
    return HttpResponse.json({
      ...result,
      items: result.items.map(toEducationSummary),
    })
  }),

  http.get('*/api/v1/education-contents/:slug', async ({ request, params }) => {
    const scenarioRes = await maybeApplyScenario(request)
    if (scenarioRes) return scenarioRes

    const item = mockState.educationContents.find((e) => e.slug === params.slug)
    if (!item) {
      return errorJson(404, 'NOT_FOUND', 'Eğitim içeriği bulunamadı.')
    }
    return HttpResponse.json(item)
  }),
]
