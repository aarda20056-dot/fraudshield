<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth.js'
import { useSettingsStore } from '@/stores/settings.js'
import { useAppTheme } from '@/composables/useAppTheme.js'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import tr from '@/locales/tr.js'

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const { isLight, setTheme } = useAppTheme()

const fullName = ref('')
const profileSaved = ref(false)
const profileFieldError = ref('')

const prefsForm = reactive({
  email: true,
  inApp: true,
})
const prefsSaved = ref(false)
const shareConfirmOpen = ref(false)
const shareSwitchKey = ref(0)
const lastSaveSource = ref('')
const lastSavePayload = ref(null)
let confirmingShare = false

const devicesTotalPages = computed(() =>
  Math.max(1, Math.ceil(settingsStore.devicesTotal / settingsStore.devicesLimit))
)

watch(
  () => authStore.user?.fullName,
  (val) => {
    if (typeof val === 'string' && !fullName.value) {
      fullName.value = val
    }
  },
  { immediate: true }
)

watch(
  () => settingsStore.preferences,
  (val) => {
    prefsForm.email = val.email
    prefsForm.inApp = val.inApp
    shareSwitchKey.value += 1
  },
  { immediate: true, deep: true }
)

watch(shareConfirmOpen, (open) => {
  if (!open && !confirmingShare) {
    shareSwitchKey.value += 1
  }
  if (!open) {
    confirmingShare = false
  }
})

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

async function handleSaveProfile() {
  if (settingsStore.profileSaving) return
  profileSaved.value = false
  profileFieldError.value = ''
  const trimmed = fullName.value.trim()
  if (trimmed.length < 2) {
    profileFieldError.value = 'Ad soyad en az 2 karakter olmalıdır.'
    return
  }
  try {
    const updated = await settingsStore.saveProfile(trimmed)
    fullName.value = updated?.fullName || trimmed
    profileSaved.value = true
  } catch (err) {
    const firstDetail = Array.isArray(err?.details) ? err.details[0]?.message : null
    if (firstDetail) {
      profileFieldError.value = firstDetail
    }
  }
}

async function persistPreferences(
  nextShare = settingsStore.preferences.shareMessageText,
  source = 'notifications'
) {
  if (!settingsStore.preferencesLoaded) return
  prefsSaved.value = false
  const payload = {
    email: prefsForm.email,
    inApp: prefsForm.inApp,
    shareMessageText: nextShare,
  }
  lastSaveSource.value = source
  lastSavePayload.value = payload
  try {
    await settingsStore.savePreferences(payload)
    prefsSaved.value = true
  } catch {
    prefsForm.email = settingsStore.preferences.email
    prefsForm.inApp = settingsStore.preferences.inApp
    shareSwitchKey.value += 1
  }
}

async function retryLastSave() {
  if (!lastSavePayload.value || !settingsStore.preferencesLoaded) return
  prefsSaved.value = false
  try {
    await settingsStore.savePreferences(lastSavePayload.value)
    prefsSaved.value = true
  } catch {
    // Error stays in preferencesSaveError on the triggering card
  }
}

function handleShareSwitchChange(nextVal) {
  if (nextVal) {
    shareConfirmOpen.value = true
  } else {
    void persistPreferences(false, 'share')
  }
}

async function confirmEnableShare() {
  confirmingShare = true
  shareConfirmOpen.value = false
  await persistPreferences(true, 'share')
}

function cancelEnableShare() {
  shareConfirmOpen.value = false
  shareSwitchKey.value += 1
}

async function loadAll() {
  const me = await settingsStore.fetchProfile()
  if (me?.fullName) {
    fullName.value = me.fullName
  }
  await Promise.all([settingsStore.fetchPreferences(), settingsStore.fetchDevices(1)])
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <div>
    <PageHeader
      :title="tr.nav.settings"
      subtitle="Hesap bilgilerinizi, bildirim kanallarınızı, cihazlarınızı ve okuma boyutunu yönetin."
    />

    <v-card class="fs-surface-card pa-5 mb-5" data-testid="settings-profile-card">
      <div class="fs-mono-label mb-1">01 · Profil</div>
      <h2 class="fs-section-heading mb-1">Profil Bilgileri</h2>
      <p class="text-body-2 fs-muted mb-4">
        Ad soyad bilginizi güncelleyebilirsiniz. E-posta adresi değiştirilemez.
      </p>

      <v-skeleton-loader v-if="settingsStore.profileLoading" type="article" class="mb-3" />

      <template v-else>
        <ErrorBox
          v-if="settingsStore.profileError"
          :message="settingsStore.profileError.message"
          :request-id="settingsStore.profileError.requestId || ''"
          @retry="settingsStore.fetchProfile()"
        />

        <v-alert
          v-if="profileSaved"
          type="success"
          variant="tonal"
          closable
          class="mb-4"
          @click:close="profileSaved = false"
        >
          Kaydedildi — profil bilginiz güncellendi.
        </v-alert>

        <v-form @submit.prevent="handleSaveProfile">
          <v-text-field
            :model-value="authStore.user?.email || ''"
            label="E-posta"
            readonly
            disabled
            class="mb-3"
          />
          <v-text-field
            v-model="fullName"
            label="Ad Soyad"
            :error-messages="profileFieldError"
            hide-details="auto"
            class="mb-4"
            data-testid="settings-fullname-input"
          />
          <v-btn
            type="submit"
            color="primary"
            class="tap-target"
            prepend-icon="mdi-content-save-outline"
            :loading="settingsStore.profileSaving"
            :disabled="settingsStore.profileSaving"
            data-testid="settings-save-profile"
          >
            {{ tr.buttons.save }}
          </v-btn>
        </v-form>
      </template>
    </v-card>

    <v-card class="fs-surface-card pa-5 mb-5" data-testid="settings-prefs-card">
      <div class="fs-mono-label mb-1">02 · Bildirim Tercihleri</div>
      <h2 class="fs-section-heading mb-1">Bildirim Tercihleri</h2>
      <p class="text-body-2 fs-muted mb-4">
        Yüksek risk uyarıları ve ihbar güncellemelerinin size hangi kanallardan iletileceğini seçin.
      </p>

      <v-skeleton-loader v-if="settingsStore.preferencesLoading" type="list-item-two-line" />

      <ErrorBox
        v-else-if="settingsStore.preferencesError"
        :message="settingsStore.preferencesError.message"
        :request-id="settingsStore.preferencesError.requestId || ''"
        @retry="settingsStore.fetchPreferences()"
      />

      <template v-else-if="settingsStore.preferencesLoaded">
        <ErrorBox
          v-if="settingsStore.preferencesSaveError && lastSaveSource === 'notifications'"
          :message="settingsStore.preferencesSaveError.message"
          :request-id="settingsStore.preferencesSaveError.requestId || ''"
          @retry="retryLastSave()"
        />

        <v-alert
          v-if="prefsSaved"
          type="success"
          variant="tonal"
          closable
          class="mb-4"
          @click:close="prefsSaved = false"
        >
          Kaydedildi — bildirim ve paylaşım tercihleriniz güncellendi.
        </v-alert>

        <v-switch
          v-model="prefsForm.email"
          color="primary"
          label="E-posta ile haber ver"
          inset
          hide-details
          class="mb-2"
          :disabled="settingsStore.preferencesSaving"
          data-testid="pref-email-switch"
          @update:model-value="persistPreferences()"
        />

        <v-switch
          v-model="prefsForm.inApp"
          color="primary"
          label="Uygulama içinde göster"
          inset
          hide-details
          :disabled="settingsStore.preferencesSaving"
          data-testid="pref-inapp-switch"
          @update:model-value="persistPreferences()"
        />
      </template>
    </v-card>

    <v-card class="fs-surface-card pa-5 mb-5" data-testid="settings-share-card">
      <div class="fs-mono-label mb-1">03 · Aileyle Mesaj Paylaşımı</div>
      <h2 class="fs-section-heading mb-1">Aileyle Mesaj Paylaşımı</h2>
      <p class="text-body-2 fs-muted mb-4">
        Mesaj metni kişisel veri içerir; bu seçenek varsayılan olarak kapalıdır. Kapalıyken aile
        koruyucularınız yalnızca risk puanını ve uyarıyı görür, mesaj metnini göremez.
      </p>

      <v-skeleton-loader v-if="settingsStore.preferencesLoading" type="list-item" />

      <ErrorBox
        v-else-if="settingsStore.preferencesError"
        :message="settingsStore.preferencesError.message"
        :request-id="settingsStore.preferencesError.requestId || ''"
        @retry="settingsStore.fetchPreferences()"
      />

      <template v-else-if="settingsStore.preferencesLoaded">
        <ErrorBox
          v-if="settingsStore.preferencesSaveError && lastSaveSource === 'share'"
          :message="settingsStore.preferencesSaveError.message"
          :request-id="settingsStore.preferencesSaveError.requestId || ''"
          @retry="retryLastSave()"
        />

        <v-switch
          :key="`share-${shareSwitchKey}`"
          :model-value="settingsStore.preferences.shareMessageText"
          color="primary"
          label="Mesaj metnini ailemle paylaş"
          inset
          hide-details
          :disabled="settingsStore.preferencesSaving"
          data-testid="pref-share-switch"
          @update:model-value="handleShareSwitchChange"
        />
      </template>
    </v-card>

    <v-card class="fs-surface-card pa-5 mb-5" data-testid="settings-devices-card">
      <div class="fs-mono-label mb-1">04 · Cihazlarım</div>
      <h2 class="fs-section-heading mb-1">Cihazlarım</h2>
      <p class="text-body-2 fs-muted mb-4">Hesabınıza giriş yapmış cihazlar (salt okunur liste).</p>

      <ErrorBox
        v-if="settingsStore.devicesError"
        :message="settingsStore.devicesError.message"
        :request-id="settingsStore.devicesError.requestId || ''"
        @retry="settingsStore.fetchDevices(settingsStore.devicesPage)"
      />

      <v-skeleton-loader
        v-else-if="settingsStore.devicesLoading"
        type="list-item-two-line@3"
        class="mb-2"
      />

      <EmptyState
        v-else-if="settingsStore.devices.length === 0"
        icon="mdi-devices"
        title="Kayıtlı cihaz bulunamadı"
        description="Henüz hesabınıza bağlı bir cihaz kaydı görünmüyor."
      />

      <template v-else>
        <v-list class="fs-tint-box pa-1">
          <v-list-item v-for="device in settingsStore.devices" :key="device.id" class="py-3">
            <template #prepend>
              <v-icon icon="mdi-cellphone-link" color="primary" aria-hidden="true" />
            </template>
            <template #title>
              <span class="font-weight-medium">
                {{ device.userAgent || 'Bilinmeyen Tarayıcı / Cihaz' }}
              </span>
            </template>
            <template #subtitle>
              <span class="font-mono">
                Son görülme: {{ formatDate(device.lastSeenAt) }} • İlk kayıt:
                {{ formatDate(device.createdAt) }}
              </span>
            </template>
          </v-list-item>
        </v-list>

        <div v-if="devicesTotalPages > 1" class="d-flex justify-center mt-4">
          <v-pagination
            :model-value="settingsStore.devicesPage"
            :length="devicesTotalPages"
            :total-visible="5"
            @update:model-value="settingsStore.fetchDevices"
          />
        </div>
      </template>
    </v-card>

    <v-card class="fs-surface-card pa-5" data-testid="settings-appearance-card">
      <div class="fs-mono-label mb-1">05 · Görünüm</div>
      <h2 class="fs-section-heading mb-1">Görünüm</h2>
      <p class="text-body-2 fs-muted mb-4">
        Tanıtım sayfası ve panel arasında paylaşılan tema seçimini ve okuma boyutunu
        ayarlayabilirsiniz (18 px → 21 px).
      </p>

      <v-switch
        :model-value="isLight"
        color="primary"
        label="Açık tema kullan"
        inset
        hide-details
        class="mb-2"
        data-testid="appearance-light-theme-switch"
        @update:model-value="(val) => setTheme(val ? 'light' : 'dark')"
      />

      <v-switch
        :model-value="settingsStore.largeText"
        color="primary"
        label="Daha büyük yazı"
        inset
        hide-details
        data-testid="appearance-large-text-switch"
        @update:model-value="settingsStore.setLargeText"
      />
    </v-card>

    <ConfirmDialog
      v-model="shareConfirmOpen"
      title="Mesaj metnini aileyle paylaşmayı aç"
      confirm-text="Paylaşımı aç"
      confirm-color="primary"
      :loading="settingsStore.preferencesSaving"
      @confirm="confirmEnableShare"
      @cancel="cancelEnableShare"
    >
      Yüksek riskli mesajlar tespit edildiğinde aile grubunuzdaki koruyucular mesajın tam metnini de
      görebilecek. Kişisel bilgi içerebileceği için paylaşımı istediğiniz zaman tekrar
      kapatabilirsiniz. Onaylıyor musunuz?
    </ConfirmDialog>
  </div>
</template>
