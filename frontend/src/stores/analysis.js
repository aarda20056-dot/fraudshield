import { ref } from 'vue'
import { defineStore } from 'pinia'
import { messageService } from '@/services/messageService.js'
import { normalizeApiError } from '@/services/errorMessages.js'
import { createRequestGuard } from './requestGuard.js'

export const useAnalysisStore = defineStore('analysis', () => {
  const guard = createRequestGuard()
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
    const gen = guard.capture()
    loading.value = true
    result.value = null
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
      if (!guard.isCurrent(gen)) return null
      result.value = data
      analyzedText.value = text
      analyzedSender.value = sender || ''
      analyzedChannel.value = channel || 'sms'
      return data
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      error.value = normalizeApiError(err)
      throw error.value
    } finally {
      if (guard.isCurrent(gen)) {
        loading.value = false
      }
    }
  }

  async function submitFeedback(messageId, payload) {
    const gen = guard.capture()
    feedbackLoading.value = true
    feedbackError.value = null
    try {
      const res = await messageService.submitFeedback(messageId, payload)
      if (!guard.isCurrent(gen)) return null
      feedbackSubmitted.value = true
      return res
    } catch (err) {
      if (!guard.isCurrent(gen)) return null
      feedbackError.value = normalizeApiError(err)
      throw feedbackError.value
    } finally {
      if (guard.isCurrent(gen)) {
        feedbackLoading.value = false
      }
    }
  }

  function reset() {
    guard.invalidate()
    result.value = null
    analyzedText.value = ''
    analyzedSender.value = ''
    analyzedChannel.value = 'sms'
    loading.value = false
    error.value = null
    feedbackLoading.value = false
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
