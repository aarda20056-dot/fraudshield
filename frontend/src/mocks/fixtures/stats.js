export const mockStatsSummary = {
  weeks: 8,
  total: 50214,
  byLabel: { normal: 30110, advertisement: 12570, fraud: 7534 },
  byRiskLevel: { low: 36020, medium: 6670, high: 7524 },
  fraudRate: 0.15,
  activeModelVersion: 'v1.0',
}

export const mockStatsWeeklyByCategory = {
  weeks: 3,
  weekStarts: ['2026-11-23', '2026-11-30', '2026-12-07'],
  series: [
    {
      slug: 'credential-request',
      name: 'Şifre / kimlik isteme',
      parentSlug: 'bank-phishing',
      counts: [112, 98, 131],
    },
    {
      slug: 'prize-reward',
      name: 'Ödül / hediye',
      parentSlug: null,
      counts: [64, 70, 0],
    },
    {
      slug: 'other',
      name: 'Diğer',
      parentSlug: null,
      counts: [20, 17, 25],
    },
  ],
}

export const mockStatsTopReportedNumbers = {
  weeks: 8,
  limit: 2,
  items: [
    {
      maskedNumber: '+90 5** *** ** 23',
      total: 14,
      weeks: [
        { weekStart: '2026-11-30', count: 5 },
        { weekStart: '2026-12-07', count: 9 },
      ],
      reportCount: 31,
      firstReportedAt: '2026-10-02T08:14:00Z',
    },
    {
      maskedNumber: '+90 5** *** ** 08',
      total: 9,
      weeks: [{ weekStart: '2026-12-07', count: 9 }],
      reportCount: 9,
      firstReportedAt: '2026-12-07T10:40:00Z',
    },
  ],
}

export const mockStatsMaliciousDomains = {
  weeks: 8,
  limit: 2,
  items: [
    {
      domain: 'guvenli-giris.example',
      count: 412,
      isBlacklisted: true,
      blacklistSource: 'safe_browsing',
    },
    {
      domain: 'kargo-takip.test',
      count: 97,
      isBlacklisted: true,
      blacklistSource: 'seed',
    },
  ],
}
