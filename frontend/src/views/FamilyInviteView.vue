<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.js'
import { useFamilyStore } from '@/stores/family.js'
import { useNotificationsStore } from '@/stores/notifications.js'
import PageHeader from '@/components/PageHeader.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const familyStore = useFamilyStore()
const notificationsStore = useNotificationsStore()

const error = ref(null)
const acceptedGroup = ref(null)
const switchingAccount = ref(false)

const token = computed(() => String(route.params.token || '').trim())

const errorMessage = computed(() => {
  if (!error.value) return ''
  if (error.value.code === 'NOT_FOUND') {
    return 'Davet bağlantısı geçersiz ya da süresi dolmuş. Aile grubu sahibinden yeni bir davet isteyebilirsiniz.'
  }
  return error.value.message
})

async function handleSwitchAccount() {
  switchingAccount.value = true
  const redirectPath = route.fullPath
  try {
    notificationsStore.reset()
    familyStore.reset()
    await authStore.logout()
    await router.push({ path: '/login', query: { redirect: redirectPath } })
  } finally {
    switchingAccount.value = false
  }
}

async function handleAccept() {
  error.value = null
  try {
    const res = await familyStore.acceptInvite(token.value)
    acceptedGroup.value = res
    await router.push('/family')
  } catch (err) {
    error.value = err
  }
}
</script>

<template>
  <div>
    <PageHeader
      title="Aile Grubu Daveti"
      subtitle="Bir yakınınız sizi Dolandırıcılık Kalkanı ailesine koruyucu olarak davet etti."
      back-to="/analyze"
      back-label="Mesaj Kontrolüne Dön"
    />

    <v-card class="fs-surface-card pa-6" style="max-width: 680px">
      <div class="d-flex align-center ga-3 mb-4">
        <div class="fs-tint-box d-inline-grid pa-3" aria-hidden="true">
          <v-icon icon="mdi-account-heart-outline" style="color: var(--navy)" />
        </div>
        <div>
          <div class="fs-mono-label mb-1">Rol: {{ tr.memberRoles.guardian }}</div>
          <h2 class="fs-section-heading mb-0">Koruyucu Katılım Onayı</h2>
        </div>
      </div>

      <p class="text-body-1 mb-4">
        Daveti kabul ettiğinizde, korunan yakınınız yüksek riskli bir mesaj aldığında bildirim
        alırsınız. Korunan kişi isterse mesaj metnini gizli tutabilir; bu durumda yalnızca risk
        uyarısı paylaşılır.
      </p>

      <div
        class="fs-tint-box pa-3 mb-4 d-flex align-start ga-3"
        style="border-left: 3px solid var(--navy)"
      >
        <v-icon icon="mdi-information-outline" style="color: var(--navy)" aria-hidden="true" />
        <span class="text-body-2" style="color: var(--ink-2)">
          {{ tr.disclaimers.guardianInviteNote }}
        </span>
      </div>

      <v-alert v-if="!token" type="warning" variant="tonal" class="mb-4">
        Davet bağlantısı eksik veya geçersiz.
      </v-alert>

      <ErrorBox
        v-if="error"
        :message="errorMessage"
        :request-id="error.requestId"
        :show-retry="false"
      />

      <div v-if="error" class="d-flex flex-wrap ga-2 mb-4">
        <v-btn
          v-if="error.code === 'FAMILY_INVITE_ALREADY_ACCEPTED'"
          to="/family"
          color="primary"
          variant="tonal"
          class="tap-target"
        >
          Ailem Paneline Git
        </v-btn>
        <v-btn
          v-else-if="error.code === 'FAMILY_INVITE_EMAIL_MISMATCH'"
          color="primary"
          variant="tonal"
          class="tap-target"
          :loading="switchingAccount"
          data-testid="invite-switch-account-btn"
          @click="handleSwitchAccount"
        >
          Doğru Hesapla Giriş Yap
        </v-btn>
      </div>

      <v-alert v-if="acceptedGroup" type="success" variant="tonal" class="mb-4">
        <strong>{{ acceptedGroup.groupName }}</strong> grubuna koruyucu olarak katıldınız.
      </v-alert>

      <div class="d-flex flex-wrap ga-3 pt-2">
        <v-btn
          color="primary"
          size="large"
          class="tap-target"
          prepend-icon="mdi-check"
          :disabled="!token || Boolean(acceptedGroup)"
          :loading="familyStore.actionLoading"
          @click="handleAccept"
        >
          Daveti kabul et
        </v-btn>
        <v-btn to="/analyze" variant="outlined" size="large" class="tap-target">
          {{ tr.buttons.cancel }}
        </v-btn>
      </div>
    </v-card>
  </div>
</template>
