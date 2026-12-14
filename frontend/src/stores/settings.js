import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth.js'
import { authService } from '@/services/authService.js'
import { notificationService } from '@/services/notificationService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

const LARGE_TEXT_KEY = 'fs_large_text'

export function applyLargeTextClass(enabled) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('large-text', Boolean(enabled))
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const authStore = useAuthStore()
  const guard = createRequestGuard()

  const profileLoading = ref(false)
  const profileSaving = ref(false)
  const profileError = ref(null)

  const preferences = ref({
    email: true,
    inApp: true,
    shareMessageText: false,
  })
  const preferencesLoaded = ref(false)
  const preferencesLoading = ref(false)
  const preferencesSaving = ref(false)
  const preferencesError = ref(null)
  const preferencesSaveError = ref(null)

  const devices = ref([])
  const devicesPage = ref(1)
  const devicesLimit = ref(10)
  const devicesTotal = ref(0)
  const devicesLoading = ref(false)
  const devicesError = ref(null)

  const largeText = ref(
    typeof window !== 'undefined' && localStorage.getItem(LARGE_TEXT_KEY) === 'true'
  )

  async function fetchProfile() {
    const gen = guard.capture()
    profileLoading.value = true
    profileError.value = null
    try {
      const me = await authService.getMe()
      if (!guard.isCurrent(gen)) return null
      authStore.user = me
      return me
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      profileError.value = normalizeApiError(err)
      return null
    } finally {
      if (guard.isCurrent(gen)) {
        profileLoading.value = false
      }
    }
  }

  async function saveProfile(fullName) {
    const gen = guard.capture()
    profileSaving.value = true
    profileError.value = null
    try {
      const updated = await authService.updateMe({ fullName: fullName.trim() })
      if (!guard.isCurrent(gen)) return null
      authStore.user = updated
      return updated
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      profileError.value = normalizeApiError(err)
      throw profileError.value
    } finally {
      if (guard.isCurrent(gen)) {
        profileSaving.value = false
      }
    }
  }

  async function fetchPreferences() {
    const gen = guard.capture()
    preferencesLoading.value = true
    preferencesError.value = null
    try {
      const res = await notificationService.getPreferences()
      if (!guard.isCurrent(gen)) return null
      preferences.value = {
        email: Boolean(res?.email),
        inApp: Boolean(res?.inApp),
        shareMessageText: Boolean(res?.shareMessageText),
      }
      preferencesLoaded.value = true
      preferencesSaveError.value = null
      return preferences.value
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      preferencesError.value = normalizeApiError(err)
      return null
    } finally {
      if (guard.isCurrent(gen)) {
        preferencesLoading.value = false
      }
    }
  }

  async function savePreferences(nextPrefs) {
    const gen = guard.capture()
    if (!preferencesLoaded.value) {
      throw new Error('PREFERENCES_NOT_LOADED')
    }
    preferencesSaving.value = true
    preferencesSaveError.value = null
    const payload = {
      email: Boolean(nextPrefs.email),
      inApp: Boolean(nextPrefs.inApp),
      shareMessageText: Boolean(nextPrefs.shareMessageText),
    }
    try {
      const updated = await notificationService.updatePreferences(payload)
      if (!guard.isCurrent(gen)) return null
      preferences.value = {
        email: Boolean(updated?.email ?? payload.email),
        inApp: Boolean(updated?.inApp ?? payload.inApp),
        shareMessageText: Boolean(updated?.shareMessageText ?? payload.shareMessageText),
      }
      if (authStore.user?.preferences) {
        authStore.user.preferences.notifications = {
          email: preferences.value.email,
          inApp: preferences.value.inApp,
        }
        authStore.user.preferences.shareMessageText = preferences.value.shareMessageText
      }
      return preferences.value
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      preferencesSaveError.value = normalizeApiError(err)
      throw preferencesSaveError.value
    } finally {
      if (guard.isCurrent(gen)) {
        preferencesSaving.value = false
      }
    }
  }

  async function fetchDevices(nextPage = devicesPage.value) {
    const gen = guard.capture()
    devicesLoading.value = true
    devicesError.value = null
    try {
      const res = await authService.listDevices({
        page: nextPage,
        limit: devicesLimit.value,
      })
      if (!guard.isCurrent(gen)) return
      devices.value = res.items || []
      devicesPage.value = res.page ?? nextPage
      devicesLimit.value = res.limit ?? devicesLimit.value
      devicesTotal.value = res.total ?? devices.value.length
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      devicesError.value = normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        devicesLoading.value = false
      }
    }
  }

  function setLargeText(enabled) {
    const val = Boolean(enabled)
    largeText.value = val
    if (typeof window !== 'undefined') {
      localStorage.setItem(LARGE_TEXT_KEY, String(val))
    }
    applyLargeTextClass(val)
  }

  function reset() {
    guard.invalidate()
    profileLoading.value = false
    profileSaving.value = false
    profileError.value = null
    preferences.value = {
      email: true,
      inApp: true,
      shareMessageText: false,
    }
    preferencesLoaded.value = false
    preferencesLoading.value = false
    preferencesSaving.value = false
    preferencesError.value = null
    preferencesSaveError.value = null
    devices.value = []
    devicesPage.value = 1
    devicesTotal.value = 0
    devicesLoading.value = false
    devicesError.value = null
  }

  return {
    profileLoading,
    profileSaving,
    profileError,
    preferences,
    preferencesLoaded,
    preferencesLoading,
    preferencesSaving,
    preferencesError,
    preferencesSaveError,
    devices,
    devicesPage,
    devicesLimit,
    devicesTotal,
    devicesLoading,
    devicesError,
    largeText,
    fetchProfile,
    saveProfile,
    fetchPreferences,
    savePreferences,
    fetchDevices,
    setLargeText,
    reset,
  }
})
