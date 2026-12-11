import { ref } from 'vue'
import { defineStore } from 'pinia'
import { messageService } from '@/services/messageService.js'
import { normalizeApiError } from '@/services/errorMessages.js'

export const useAnalysisStore = defineStore('analysis', () => {
  const result = ref(null)
  const analyzedText = ref('')
  const analyzedSender = ref('')
  const analyzedChannel = ref('sms')
  const loading = ref(false)
  const error = ref(null)

  const feedbackLoading = ref(false)
  const feedbackSubmitted = ref(false)
  const feedbackError = ref(null)

  async function analyze({ text, sender, channel }) {
    loading.value = true
    error.value = null
    feedbackSubmitted.value = false
    feedbackError.value = null
    try {
      const payload = {
        text,
        channel: channel || 'sms',
        ...(sender ? { sender } : {}),
      }
      const data = await messageService.analyze(payload)
      result.value = data
      analyzedText.value = text
      analyzedSender.value = sender || ''
      analyzedChannel.value = channel || 'sms'
      return data
    } catch (err) {
      error.value = normalizeApiError(err)
      throw error.value
    } finally {
      loading.value = false
    }
  }

  async function submitFeedback(messageId, payload) {
    feedbackLoading.value = true
    feedbackError.value = null
    try {
      const res = await messageService.submitFeedback(messageId, payload)
      feedbackSubmitted.value = true
      return res
    } catch (err) {
      feedbackError.value = normalizeApiError(err)
      throw feedbackError.value
    } finally {
      feedbackLoading.value = false
    }
  }

  function reset() {
    result.value = null
    analyzedText.value = ''
    analyzedSender.value = ''
    analyzedChannel.value = 'sms'
    error.value = null
    feedbackSubmitted.value = false
    feedbackError.value = null
  }

  return {
    result,
    analyzedText,
    analyzedSender,
    analyzedChannel,
    loading,
    error,
    feedbackLoading,
    feedbackSubmitted,
    feedbackError,
    analyze,
    submitFeedback,
    reset,
  }
})
