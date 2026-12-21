<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/auth.js'
import { useFamilyStore } from '@/stores/family.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import RiskIndicator from '@/components/RiskIndicator.vue'
import tr from '@/locales/tr.js'

const authStore = useAuthStore()
const familyStore = useFamilyStore()

const groupName = ref('')
const createError = ref(null)
const inviteEmails = reactive({})
const inviteErrors = reactive({})
const actionError = ref(null)
const actionSuccess = ref('')

const confirmTarget = ref(null)
const confirmDialogOpen = computed({
  get: () => Boolean(confirmTarget.value),
  set: (val) => {
    if (!val) confirmTarget.value = null
  },
})

const alertsTotalPages = computed(() =>
  Math.max(1, Math.ceil(familyStore.alertsTotal / familyStore.alertsLimit))
)

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

function inviteStatusText(invite) {
  if (!invite.expiresAt) return 'Davet gönderildi'
  return new Date(invite.expiresAt) > new Date() ? 'Davet gönderildi' : 'Süresi doldu'
}

function inviteStatusColor(invite) {
  if (!invite.expiresAt) return 'info'
  return new Date(invite.expiresAt) > new Date() ? 'info' : 'warning'
}

async function loadPage() {
  actionError.value = null
  await familyStore.fetchMyGroups()
  if (familyStore.isGuardian) {
    await familyStore.fetchAlerts(1)
  }
}

async function handleCreateGroup() {
  createError.value = null
  actionSuccess.value = ''
  const trimmed = groupName.value.trim()
  if (trimmed.length < 2) {
    createError.value = { message: 'Grup adı en az 2 karakter olmalıdır.', requestId: '' }
    return
  }
  try {
    await familyStore.createGroup(trimmed)
    groupName.value = ''
    actionSuccess.value = 'Aile grubunuz oluşturuldu.'
  } catch (err) {
    createError.value = err
  }
}

async function handleInvite(group) {
  inviteErrors[group.id] = null
  actionSuccess.value = ''
  const rawEmail = (inviteEmails[group.id] || '').trim()
  const email = rawEmail.toLowerCase()
  if (!email?.includes('@')) {
    inviteErrors[group.id] = { message: 'Geçerli bir e-posta adresi girin.', requestId: '' }
    return
  }
  if (email === authStore.user?.email?.toLowerCase()) {
    inviteErrors[group.id] = {
      message: 'Kendi e-posta adresinizi davet edemezsiniz.',
      requestId: '',
    }
    return
  }
  try {
    await familyStore.inviteMember(group.id, email)
    inviteEmails[group.id] = ''
    actionSuccess.value = `${email} adresine koruyucu daveti gönderildi.`
  } catch (err) {
    inviteErrors[group.id] = err
  }
}

function askRemoveMember(group, member, isSelfLeave = false) {
  confirmTarget.value = {
    groupId: group.id,
    groupName: group.name,
    userId: member.userId,
    fullName: member.fullName,
    isSelfLeave,
  }
}

async function confirmRemove() {
  if (!confirmTarget.value) return
  const target = confirmTarget.value
  actionError.value = null
  actionSuccess.value = ''
  try {
    await familyStore.removeMember(target.groupId, target.userId)
    actionSuccess.value = target.isSelfLeave
      ? `${target.groupName} grubundan ayrıldınız.`
      : `${target.fullName} gruptan çıkarıldı.`
    confirmTarget.value = null
    if (familyStore.isGuardian) {
      await familyStore.fetchAlerts(1)
    }
  } catch (err) {
    actionError.value = err
    confirmTarget.value = null
  }
}

onMounted(() => {
  void loadPage()
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.family"
      subtitle="Yakınlarınızla güvenli bir aile grubu kurun ve yüksek riskli mesaj uyarılarını yönetin."
    />

    <v-alert
      v-if="actionSuccess"
      type="success"
      variant="tonal"
      border="start"
      closable
      class="mb-4"
      @click:close="actionSuccess = ''"
    >
      {{ actionSuccess }}
    </v-alert>

    <ErrorBox
      v-if="actionError"
      :message="actionError.message"
      :request-id="actionError.requestId"
      :show-retry="false"
    />

    <v-progress-linear v-if="familyStore.loading" indeterminate color="primary" class="mb-4" />

    <ErrorBox
      v-if="familyStore.error"
      :message="familyStore.error.message"
      :request-id="familyStore.error.requestId"
      @retry="loadPage"
    />

    <template v-else-if="!familyStore.loading && familyStore.groups.length === 0">
      <EmptyState
        icon="mdi-account-group-outline"
        title="Henüz bir aile grubunuz yok"
        description="Kendiniz için bir aile grubu oluşturabilir ve güvendiğiniz yakınlarınızı koruyucu olarak davet edebilirsiniz."
        class="mb-6"
      />

      <v-card class="fs-surface-card pa-5">
        <div class="fs-mono-label mb-1">Aile Grubu</div>
        <h2 class="fs-section-heading mb-3">Aile Grubu Kur</h2>
        <ErrorBox
          v-if="createError"
          :message="createError.message"
          :request-id="createError.requestId"
          :show-retry="false"
        />
        <v-form @submit.prevent="handleCreateGroup">
          <div class="d-flex flex-column flex-sm-row align-stretch align-sm-center ga-3">
            <v-text-field
              v-model="groupName"
              label="Grup Adı"
              placeholder="Örn. Demir Ailesi"
              hide-details="auto"
              class="flex-grow-1"
            />
            <v-btn
              type="submit"
              color="primary"
              class="tap-target"
              prepend-icon="mdi-account-multiple-plus"
              :loading="familyStore.actionLoading"
            >
              Grubu Oluştur
            </v-btn>
          </div>
        </v-form>
      </v-card>
    </template>

    <template v-else>
      <section v-if="familyStore.isProtected" class="mb-6" aria-label="Korunan grup yönetimi">
        <v-card
          v-for="group in familyStore.protectedGroups"
          :key="group.id"
          class="fs-surface-card pa-5 mb-4"
        >
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-4">
            <div>
              <div class="fs-mono-label mb-1">Korunan Grup</div>
              <h2 class="fs-section-heading">{{ group.name }}</h2>
              <div class="font-mono text-body-2 fs-muted">
                Kuruluş: {{ formatDate(group.createdAt) }}
              </div>
            </div>
            <v-chip color="primary" variant="tonal" rounded="sm" class="font-weight-bold">
              {{ tr.memberRoles.protected }}
            </v-chip>
          </div>

          <h3 class="fs-mono-label mb-2">Grup Üyeleri</h3>
          <v-list class="fs-tint-box pa-1 mb-5">
            <v-list-item v-for="member in group.members" :key="member.userId" class="py-3">
              <template #title>
                <span class="font-weight-medium">{{ member.fullName }}</span>
              </template>
              <template #subtitle>
                <span>
                  {{ tr.memberRoles[member.role] || member.role }} • Katılım:
                  {{ formatDate(member.joinedAt) }}
                </span>
              </template>
              <template #append>
                <v-btn
                  v-if="member.userId !== group.ownerId"
                  color="error"
                  variant="outlined"
                  class="tap-target"
                  prepend-icon="mdi-account-remove-outline"
                  @click="askRemoveMember(group, member, false)"
                >
                  Çıkar
                </v-btn>
                <v-chip v-else size="small" color="secondary" variant="tonal">Kurucu</v-chip>
              </template>
            </v-list-item>
          </v-list>

          <div v-if="group.pendingInvites?.length" class="mb-5">
            <h3 class="fs-mono-label mb-2">Bekleyen Davetler</h3>
            <v-list class="fs-tint-box pa-1">
              <v-list-item
                v-for="invite in group.pendingInvites"
                :key="`${invite.email}-${invite.expiresAt}`"
                class="py-3"
              >
                <template #title>
                  <span class="font-weight-medium">{{ invite.email }}</span>
                </template>
                <template #subtitle>
                  <span>
                    {{ tr.memberRoles[invite.role] || tr.memberRoles.guardian }} • Son geçerlilik:
                    {{ formatDate(invite.expiresAt) }}
                  </span>
                </template>
                <template #append>
                  <v-chip :color="inviteStatusColor(invite)" variant="tonal" size="small">
                    {{ inviteStatusText(invite) }}
                  </v-chip>
                </template>
              </v-list-item>
            </v-list>
          </div>

          <h3 class="fs-mono-label mb-2">Koruyucu Davet Et</h3>
          <div
            class="fs-tint-box pa-3 mb-3 d-flex align-start ga-3"
            style="border-left: 3px solid var(--navy)"
          >
            <v-icon icon="mdi-information-outline" style="color: var(--navy)" aria-hidden="true" />
            <span class="text-body-2" style="color: var(--ink-2)">
              {{ tr.disclaimers.guardianInviteNote }}
            </span>
          </div>
          <ErrorBox
            v-if="inviteErrors[group.id]"
            :message="inviteErrors[group.id].message"
            :request-id="inviteErrors[group.id].requestId"
            :show-retry="false"
          />
          <v-form @submit.prevent="handleInvite(group)">
            <div class="d-flex flex-column flex-sm-row align-stretch align-sm-center ga-3">
              <v-text-field
                v-model="inviteEmails[group.id]"
                type="email"
                label="Yakınınızın E-posta Adresi"
                placeholder="yakin@example.com"
                hide-details="auto"
                class="flex-grow-1"
              />
              <v-btn
                type="submit"
                color="primary"
                class="tap-target"
                prepend-icon="mdi-email-plus-outline"
                :loading="familyStore.actionLoading"
              >
                Davet Gönder
              </v-btn>
            </div>
          </v-form>
        </v-card>
      </section>

      <section v-if="familyStore.isGuardian" class="mb-6" aria-label="Yakınlarımın uyarıları">
        <v-card class="fs-surface-card pa-5 mb-4">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-4">
            <div>
              <div class="fs-mono-label mb-1">Koruyucu Görünümü</div>
              <h2 class="fs-section-heading">Yakınlarımın Uyarıları</h2>
              <p class="text-body-2 fs-muted mb-0">
                Koruduğunuz yakınlarınız yüksek riskli bir mesajla karşılaştığında burada
                listelenir.
              </p>
            </div>
            <v-chip color="secondary" variant="tonal" rounded="sm" class="font-weight-bold">
              {{ tr.memberRoles.guardian }}
            </v-chip>
          </div>

          <v-skeleton-loader
            v-if="familyStore.alertsLoading"
            type="list-item-two-line@2"
            class="mb-4"
          />

          <ErrorBox
            v-else-if="familyStore.alertsError"
            :message="familyStore.alertsError.message"
            :request-id="familyStore.alertsError.requestId"
            @retry="familyStore.fetchAlerts(familyStore.alertsPage)"
          />

          <EmptyState
            v-else-if="!familyStore.alertsLoading && familyStore.alerts.length === 0"
            icon="mdi-shield-check-outline"
            title="Henüz aile uyarısı yok"
            description="Koruduğunuz yakınlarınız yüksek riskli bir mesajla karşılaştığında burada uyarı göreceksiniz."
          />

          <div v-else class="d-flex flex-column ga-3">
            <v-card
              v-for="alert in familyStore.alerts"
              :key="alert.messageId"
              class="fs-surface-card pa-4"
            >
              <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
                <div>
                  <div class="text-subtitle-1 font-weight-bold">
                    {{ alert.protectedUser?.fullName || 'Korunan Üye' }}
                  </div>
                  <div class="font-mono text-body-2 fs-muted">
                    {{ formatDate(alert.createdAt) }}
                  </div>
                </div>
                <div class="d-flex flex-wrap align-center ga-2">
                  <RiskIndicator
                    :risk-level="alert.riskLevel"
                    :risk-score="alert.riskScore"
                    compact
                  />
                  <v-chip color="error" variant="tonal" rounded="sm" size="small">
                    {{ tr.labels[alert.label] || alert.label }}
                  </v-chip>
                </div>
              </div>

              <div class="fs-tint-box pa-3 text-body-1" style="color: var(--ink)">
                <template v-if="alert.messageText">
                  {{ alert.messageText }}
                </template>
                <span v-else class="d-inline-flex align-center ga-2 fs-muted">
                  <v-icon icon="mdi-lock-outline" size="18" aria-hidden="true" />
                  <span>Mesaj metni paylaşılmadı</span>
                </span>
              </div>
            </v-card>

            <div v-if="alertsTotalPages > 1" class="d-flex justify-center mt-2">
              <v-pagination
                :model-value="familyStore.alertsPage"
                :length="alertsTotalPages"
                :total-visible="5"
                @update:model-value="familyStore.fetchAlerts"
              />
            </div>
          </div>
        </v-card>

        <v-card class="fs-surface-card pa-5">
          <h2 class="fs-section-heading mb-3">Koruyucu Olduğum Gruplar</h2>
          <v-list class="fs-tint-box pa-1">
            <v-list-item v-for="group in familyStore.guardianGroups" :key="group.id" class="py-3">
              <template #title>
                <span class="font-weight-medium">{{ group.name }}</span>
              </template>
              <template #subtitle>
                <span> {{ tr.memberRoles.guardian }} • {{ group.members?.length || 0 }} üye </span>
              </template>
              <template #append>
                <v-btn
                  v-if="authStore.user"
                  color="error"
                  variant="outlined"
                  class="tap-target"
                  prepend-icon="mdi-exit-to-app"
                  @click="
                    askRemoveMember(
                      group,
                      { userId: authStore.user.id, fullName: authStore.user.fullName },
                      true
                    )
                  "
                >
                  Gruptan ayrıl
                </v-btn>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </section>

      <v-card v-if="!familyStore.isProtected" class="fs-surface-card pa-5">
        <div class="fs-mono-label mb-1">Yeni Grup</div>
        <h2 class="fs-section-heading mb-2">Kendi Aile Grubunuzu Kurun</h2>
        <p class="text-body-2 text-secondary mb-3">
          Başka bir grupta koruyucu olsanız bile, kendiniz için de bir korunan grup kurup
          yakınlarınızı davet edebilirsiniz.
        </p>
        <ErrorBox
          v-if="createError"
          :message="createError.message"
          :request-id="createError.requestId"
          :show-retry="false"
        />
        <v-form @submit.prevent="handleCreateGroup">
          <div class="d-flex flex-column flex-sm-row align-stretch align-sm-center ga-3">
            <v-text-field
              v-model="groupName"
              label="Grup Adı"
              placeholder="Örn. Ailem"
              hide-details="auto"
              class="flex-grow-1"
            />
            <v-btn
              type="submit"
              color="primary"
              class="tap-target"
              prepend-icon="mdi-account-multiple-plus"
              :loading="familyStore.actionLoading"
            >
              Grubu Oluştur
            </v-btn>
          </div>
        </v-form>
      </v-card>
    </template>

    <ConfirmDialog
      v-model="confirmDialogOpen"
      :title="confirmTarget?.isSelfLeave ? 'Gruptan ayrıl' : 'Üyeyi gruptan çıkar'"
      :confirm-text="confirmTarget?.isSelfLeave ? 'Gruptan ayrıl' : 'Çıkar'"
      confirm-color="error"
      :loading="familyStore.actionLoading"
      @confirm="confirmRemove"
    >
      <template v-if="confirmTarget?.isSelfLeave">
        <strong>{{ confirmTarget.groupName }}</strong> grubundaki koruyucu rolünüzden ayrılmak
        istediğinize emin misiniz? Artık bu gruba ait yüksek risk uyarılarını göremezsiniz.
      </template>
      <template v-else-if="confirmTarget">
        <strong>{{ confirmTarget.fullName }}</strong> kişisini
        <strong>{{ confirmTarget.groupName }}</strong> grubundan çıkarmak istediğinize emin misiniz?
      </template>
    </ConfirmDialog>
  </div>
</template>
