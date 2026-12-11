import { http, HttpResponse } from 'msw'

export const healthHandlers = [
  http.get('*/health', () => {
    return HttpResponse.json({
      status: 'ok',
      modes: {
        modelBackend: 'real',
        safeBrowsingMode: 'live',
      },
      modelVersion: 'v1.0',
      services: {
        mongo: 'up',
        mlService: 'up',
        linkCheck: 'up',
        notification: 'up',
        complaintSoap: 'up',
      },
    })
  }),
]
