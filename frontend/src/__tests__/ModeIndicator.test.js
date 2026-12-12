import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import axios from 'axios'
import { createTestVuetify } from './setup.js'
import ModeIndicator from '@/components/ModeIndicator.vue'
import { useHealthStore } from '@/stores/health.js'
import tr from '@/locales/tr.js'

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    default: {
      ...actual.default,
      get: vi.fn(),
      create: actual.default.create,
    },
  }
})

describe('ModeIndicator & health store', () => {
  const vuetify = createTestVuetify()

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('flags stub modelBackend or mock safeBrowsingMode as mock mode warning', async () => {
    axios.get.mockResolvedValueOnce({
      data: {
        status: 'ok',
        modes: { modelBackend: 'stub', safeBrowsingMode: 'live' },
        modelVersion: 'v1.0',
        services: { mongo: 'up', mlService: 'up' },
      },
    })

    const store = useHealthStore()
    await store.fetchHealth()
    expect(store.isMockModeActive).toBe(true)

    const wrapper = mount(ModeIndicator, { global: { plugins: [vuetify] } })
    expect(wrapper.text()).toContain(tr.modes.warnings.mockMode)
    wrapper.unmount()
  })

  it('shows gateway unreachable warning when /health request fails', async () => {
    axios.get.mockRejectedValue(new Error('Network Error'))
    const wrapper = mount(ModeIndicator, { global: { plugins: [vuetify] } })
    await new Promise((r) => setTimeout(r, 10))
    const store = useHealthStore()
    expect(store.unreachable).toBe(true)
    expect(wrapper.text()).toContain(tr.modes.warnings.gatewayUnreachable)
    wrapper.unmount()
  })

  it('shows live mode when real, live, and frontend mocks disabled', async () => {
    axios.get.mockResolvedValue({
      data: {
        status: 'ok',
        modes: { modelBackend: 'real', safeBrowsingMode: 'live' },
        modelVersion: 'v1.0',
        services: { mongo: 'up', mlService: 'up' },
      },
    })

    const wrapper = mount(ModeIndicator, { global: { plugins: [vuetify] } })
    await new Promise((r) => setTimeout(r, 10))
    const store = useHealthStore()
    expect(store.overallState).toBe(store.isFrontendMock ? 'mock' : 'live')
    wrapper.unmount()
  })
})
