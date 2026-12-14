import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth.js'
import { familyService } from '@/services/familyService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

export const useFamilyStore = defineStore('family', () => {
  const authStore = useAuthStore()
  const guard = createRequestGuard()

  const groups = ref([])
  const alerts = ref([])
  const alertsPage = ref(1)
  const alertsLimit = ref(10)
  const alertsTotal = ref(0)

  const loading = ref(false)
  const error = ref(null)
  const alertsLoading = ref(false)
  const alertsError = ref(null)
  const actionLoading = ref(false)

  function getMyMemberRole(group) {
    const userId = authStore.user?.id
    const member = group.members?.find((m) => m.userId === userId)
    return member?.role || group.myRole || null
  }

  const protectedGroups = computed(() =>
    groups.value.filter((group) => getMyMemberRole(group) === 'protected')
  )
  const guardianGroups = computed(() =>
    groups.value.filter((group) => getMyMemberRole(group) === 'guardian')
  )
  const isProtected = computed(() => protectedGroups.value.length > 0)
  const isGuardian = computed(() => guardianGroups.value.length > 0)

  async function fetchMyGroups() {
    const gen = guard.capture()
    loading.value = true
    error.value = null
    try {
      const res = await familyService.getMine()
      if (!guard.isCurrent(gen)) return []
      groups.value = res.items || []
      return groups.value
    } catch (err) {
      if (!guard.isCurrent(gen)) return []
      error.value = normalizeApiError(err)
      return []
    } finally {
      if (guard.isCurrent(gen)) {
        loading.value = false
      }
    }
  }

  async function createGroup(name) {
    const gen = guard.capture()
    actionLoading.value = true
    try {
      const created = await familyService.createGroup(name)
      if (!guard.isCurrent(gen)) return null
      await fetchMyGroups()
      return created
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        actionLoading.value = false
      }
    }
  }

  async function inviteMember(groupId, email) {
    const gen = guard.capture()
    actionLoading.value = true
    try {
      const invite = await familyService.inviteMember(groupId, email)
      if (!guard.isCurrent(gen)) return null
      await fetchMyGroups()
      return invite
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        actionLoading.value = false
      }
    }
  }

  async function acceptInvite(token) {
    const gen = guard.capture()
    actionLoading.value = true
    try {
      const result = await familyService.acceptInvite(token)
      if (!guard.isCurrent(gen)) return null
      return result
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        actionLoading.value = false
      }
    }
  }

  async function removeMember(groupId, userId) {
    const gen = guard.capture()
    actionLoading.value = true
    try {
      await familyService.removeMember(groupId, userId)
      if (!guard.isCurrent(gen)) return
      await fetchMyGroups()
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      throw normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        actionLoading.value = false
      }
    }
  }

  async function fetchAlerts(nextPage = alertsPage.value) {
    const gen = guard.capture()
    alertsLoading.value = true
    alertsError.value = null
    try {
      const res = await familyService.listAlerts({
        page: nextPage,
        limit: alertsLimit.value,
      })
      if (!guard.isCurrent(gen)) return
      alerts.value = res.items || []
      alertsPage.value = res.page ?? nextPage
      alertsLimit.value = res.limit ?? alertsLimit.value
      alertsTotal.value = res.total ?? alerts.value.length
    } catch (err) {
      if (!guard.isCurrent(gen)) return
      alertsError.value = normalizeApiError(err)
    } finally {
      if (guard.isCurrent(gen)) {
        alertsLoading.value = false
      }
    }
  }

  function reset() {
    guard.invalidate()
    groups.value = []
    alerts.value = []
    alertsPage.value = 1
    alertsTotal.value = 0
    loading.value = false
    error.value = null
    alertsLoading.value = false
    alertsError.value = null
    actionLoading.value = false
  }

  return {
    groups,
    alerts,
    alertsPage,
    alertsLimit,
    alertsTotal,
    loading,
    error,
    alertsLoading,
    alertsError,
    actionLoading,
    protectedGroups,
    guardianGroups,
    isProtected,
    isGuardian,
    fetchMyGroups,
    createGroup,
    inviteMember,
    acceptInvite,
    removeMember,
    fetchAlerts,
    reset,
  }
})
