export const demoUsers = [
  {
    id: '6650a0000000000000000001',
    email: 'ayse.demo@example.com',
    fullName: 'Ayşe Demir',
    role: 'user',
    preferences: {
      notifications: { email: true, inApp: true },
      shareMessageText: false,
    },
    createdAt: '2026-11-20T10:00:00Z',
    lastLoginAt: '2026-12-09T09:12:00Z',
  },
  {
    id: '6650a0000000000000000002',
    email: 'mehmet.demo@example.com',
    fullName: 'Mehmet Demir',
    role: 'user',
    preferences: {
      notifications: { email: true, inApp: true },
      shareMessageText: false,
    },
    createdAt: '2026-11-21T11:30:00Z',
    lastLoginAt: '2026-12-09T09:16:00Z',
  },
  {
    id: '6650a0000000000000000003',
    email: 'admin.demo@example.com',
    fullName: 'Sistem Yöneticisi',
    role: 'admin',
    preferences: {
      notifications: { email: true, inApp: true },
      shareMessageText: false,
    },
    createdAt: '2026-11-15T08:00:00Z',
    lastLoginAt: '2026-12-09T10:50:00Z',
  },
]

export const demoDevices = [
  {
    id: '6650a0000000000000000031',
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0',
    lastSeenAt: '2026-12-09T09:12:00Z',
    createdAt: '2026-11-20T10:05:00Z',
  },
  {
    id: '6650a0000000000000000032',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edge/131.0',
    lastSeenAt: '2026-12-08T18:45:00Z',
    createdAt: '2026-11-24T14:20:00Z',
  },
]

let mockTokenSeq = 1

export function makeMockAccessToken(user) {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = btoa(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      email: user.email,
      iat: Math.floor(Date.now() / 1000),
      jti: `mock-${mockTokenSeq++}`,
    })
  )
  return `${header}.${payload}.mock-signature`
}
