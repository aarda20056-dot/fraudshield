export const initialFamilyGroups = [
  {
    id: '6650a0000000000000000021',
    name: 'Demir Ailesi',
    ownerId: '6650a0000000000000000001',
    members: [
      {
        userId: '6650a0000000000000000001',
        fullName: 'Ayşe Demir',
        role: 'protected',
        joinedAt: '2026-12-01T18:00:00Z',
      },
      {
        userId: '6650a0000000000000000002',
        fullName: 'Mehmet Demir',
        role: 'guardian',
        joinedAt: '2026-12-01T18:20:00Z',
      },
    ],
    invites: [
      {
        email: 'zeynep.demo@example.com',
        token: 'demo-invite-token-zeynep-01',
        role: 'guardian',
        expiresAt: '2026-12-25T09:00:00Z',
        acceptedAt: null,
      },
      {
        email: 'zeynep.demo@example.com',
        token: 'demo-invite-token-expired',
        role: 'guardian',
        expiresAt: '2026-11-01T09:00:00Z',
        acceptedAt: null,
      },
      {
        email: 'mehmet.demo@example.com',
        token: 'demo-invite-token-used',
        role: 'guardian',
        expiresAt: '2026-12-25T09:00:00Z',
        acceptedAt: '2026-12-01T18:20:00Z',
      },
    ],
    createdAt: '2026-12-01T18:00:00Z',
  },
]

export const initialFamilyAlerts = [
  {
    messageId: '6650a0000000000000000051',
    protectedUser: {
      userId: '6650a0000000000000000001',
      fullName: 'Ayşe Demir',
    },
    riskScore: 92,
    riskLevel: 'high',
    label: 'fraud',
    messageText: null,
    createdAt: '2026-12-09T09:15:01Z',
  },
  {
    messageId: '6650a0000000000000000053',
    protectedUser: {
      userId: '6650a0000000000000000001',
      fullName: 'Ayşe Demir',
    },
    riskScore: 88,
    riskLevel: 'high',
    label: 'fraud',
    messageText: null,
    createdAt: '2026-12-08T09:30:01Z',
  },
]
