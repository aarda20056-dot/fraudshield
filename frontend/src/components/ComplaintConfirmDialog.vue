<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useComplaintsStore } from '@/stores/complaints.js'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ErrorBox from '@/components/ErrorBox.vue'
import tr from '@/locales/tr.js'

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  messageId: { type: String, required: true },
  sender: { type: String, default: '' },
  messagePreview: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue', 'created'])

const router = useRouter()
const complaintsStore = useComplaintsStore()
const confirmedCheck = ref(false)
const submitError = ref(null)
const createdComplaint = ref(null)

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      confirmedCheck.value = false
      submitError.value = null
      createdComplaint.value = null
    }
  }
)

async function submitComplaint() {
  submitError.value = null
  try {
    const res = await complaintsStore.createOrRetry(props.messageId)
    createdComplaint.value = res
    emit('created', res)
  } catch (err) {
    submitError.value = err
  }
}

function close() {
  emit('update:modelValue', false)
}

function goToComplaints() {
  close()
  router.push('/complaints')
}
</script>

<template>
  <ConfirmDialog
    :model-value="modelValue"
    title="Mesajı Kuruma İhbar Et"
    :confirm-text="createdComplaint ? 'Kapat' : tr.buttons.reportComplaint"
    :cancel-text="tr.buttons.cancel"
    :secondary-text="createdComplaint ? 'İhbarlarım' : ''"
    :confirm-color="createdComplaint ? 'primary' : 'error'"
    :confirm-disabled="!createdComplaint && (!confirmedCheck || !sender)"
    :loading="complaintsStore.submitting"
    @update:model-value="emit('update:modelValue', $event)"
    @confirm="createdComplaint ? close() : submitComplaint()"
    @cancel="close()"
    @secondary="goToComplaints()"
  >
    <v-alert type="info" variant="tonal" class="mb-4">
      {{ tr.disclaimers.complaintSimulation }}
    </v-alert>

    <template v-if="createdComplaint">
      <v-alert type="success" variant="tonal" border="start" class="mb-4">
        <div class="font-weight-bold mb-1">İhbarınız kuruma iletildi!</div>
        <div>
          İhbar Numarası:
          <strong class="font-mono text-h6">{{ createdComplaint.complaintNo }}</strong>
        </div>
      </v-alert>
      <v-btn
        color="primary"
        variant="outlined"
        rounded="sm"
        :to="`/complaints/${createdComplaint.id}`"
        @click="close"
      >
        İhbar Detayını Gör
      </v-btn>
    </template>

    <template v-else>
      <ErrorBox
        v-if="submitError"
        :message="submitError.message"
        :request-id="submitError.requestId || ''"
        :show-retry="false"
      />

      <div v-if="submitError?.code === 'COMPLAINT_ALREADY_EXISTS'" class="mb-3">
        <v-btn color="primary" variant="outlined" rounded="sm" to="/complaints" @click="close">
          İhbarlarım sayfasına git
        </v-btn>
      </div>

      <v-alert v-if="!sender" type="warning" variant="tonal" class="mb-4">
        Bu mesajda gönderen numara veya adres girilmediği için ihbar oluşturulamaz.
      </v-alert>

      <div class="mb-3">
        <div class="fs-mono-label mb-1">İhbar Edilecek Gönderen</div>
        <div class="font-weight-bold font-mono" style="color: var(--ink)">{{ sender || '—' }}</div>
      </div>

      <div class="mb-4 pa-3 fs-preview-box">
        <div class="fs-mono-label mb-1">Mesaj Özeti</div>
        <div class="text-body-1" style="color: var(--ink)">{{ messagePreview }}</div>
      </div>

      <v-checkbox
        v-model="confirmedCheck"
        label="Bu mesajı simüle edilmiş kurum servisine ihbar etmeyi onaylıyorum."
        color="primary"
        hide-details
      />
    </template>
  </ConfirmDialog>
</template>

<style scoped>
.fs-preview-box {
  background: var(--tint);
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
}
</style>
