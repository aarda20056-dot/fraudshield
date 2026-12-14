import { demoUsers, demoDevices } from './fixtures/users.js'
import { initialMessages } from './fixtures/messages.js'
import { initialComplaints } from './fixtures/complaints.js'
import { initialFamilyGroups, initialFamilyAlerts } from './fixtures/family.js'
import { initialNotifications } from './fixtures/notifications.js'
import { mockEducationContents } from './fixtures/education.js'
import { initialAdminFeedback, initialAdminSettings } from './fixtures/admin.js'

function createInitialMockState() {
  return {
    users: structuredClone(demoUsers),
    devices: structuredClone(demoDevices),
    currentUserId: demoUsers[0].id,
    messages: structuredClone(initialMessages),
    complaints: structuredClone(initialComplaints),
    familyGroups: structuredClone(initialFamilyGroups),
    familyAlerts: structuredClone(initialFamilyAlerts),
    notifications: structuredClone(initialNotifications),
    educationContents: structuredClone(mockEducationContents),
    adminFeedback: structuredClone(initialAdminFeedback),
    adminSettings: structuredClone(initialAdminSettings),
  }
}

export const mockState = createInitialMockState()

export function resetMockState() {
  Object.assign(mockState, createInitialMockState())
}

export function getCurrentMockUser(request) {
  const auth = request.headers.get('authorization') || ''
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim()
    const parts = token.split('.')
    if (parts.length === 3) {
      try {
        const decoded = JSON.parse(atob(parts[1]))
        const found = mockState.users.find((u) => u.id === decoded.sub)
        if (found) return found
      } catch {
        // Fallback to currentUserId when non-JWT dev token is passed
      }
    }
  }
  return mockState.users.find((u) => u.id === mockState.currentUserId) || mockState.users[0]
}

export function nextObjectId(prefixNum) {
  return `6650a000000000000000${prefixNum.toString(16).padStart(4, '0')}`
}
