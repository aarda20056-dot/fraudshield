import { setupWorker } from 'msw/browser'
import { authHandlers } from './handlers/auth.js'
import { messageHandlers } from './handlers/messages.js'
import { complaintHandlers } from './handlers/complaints.js'
import { familyHandlers } from './handlers/family.js'
import { notificationHandlers } from './handlers/notifications.js'
import { statsHandlers } from './handlers/stats.js'
import { educationHandlers } from './handlers/education.js'
import { adminHandlers } from './handlers/admin.js'
import { healthHandlers } from './handlers/health.js'

export const worker = setupWorker(
  ...healthHandlers,
  ...authHandlers,
  ...messageHandlers,
  ...complaintHandlers,
  ...familyHandlers,
  ...notificationHandlers,
  ...statsHandlers,
  ...educationHandlers,
  ...adminHandlers
)
