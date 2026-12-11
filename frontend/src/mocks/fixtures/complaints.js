export const initialComplaints = [
  {
    id: '6650a0000000000000000121',
    messageId: '6650a0000000000000000051',
    complaintNo: 'CMP-2026-7K2Q9XHB',
    reportedNumber: '+905550000123',
    category: 'credential-request',
    status: 'in_review',
    statusHistory: [
      { status: 'pending', at: '2026-12-09T09:20:00Z', note: null },
      { status: 'received', at: '2026-12-09T09:20:01Z', note: 'CreateComplaint OK' },
      { status: 'in_review', at: '2026-12-09T09:21:00Z', note: 'GetComplaintStatus: IN_REVIEW' },
    ],
    rawSoapEnvelope: {
      request: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000051</clientReferenceNo>
      <reportedNumber>+905550000123</reportedNumber>
      <messageText>Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır...</messageText>
      <category>credential-request</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>`,
      response: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-7K2Q9XHB</complaintNo>
      <status>RECEIVED</status>
      <receivedAt>2026-12-09T09:20:01Z</receivedAt>
    </CreateComplaintResponse>
  </soap:Body>
</soap:Envelope>`,
    },
    createdAt: '2026-12-09T09:20:00Z',
    updatedAt: '2026-12-09T09:21:00Z',
  },
  {
    id: '6650a0000000000000000122',
    messageId: '6650a0000000000000000053',
    complaintNo: 'CMP-2026-Q4M8T2ZD',
    reportedNumber: 'kargo@hizli-teslimat.test',
    category: 'money-transfer',
    status: 'received',
    statusHistory: [
      { status: 'pending', at: '2026-12-08T10:00:00Z', note: null },
      { status: 'failed', at: '2026-12-08T10:00:03Z', note: 'complaint-soap unreachable' },
      { status: 'received', at: '2026-12-08T10:05:01Z', note: 'CreateComplaint OK (retry)' },
    ],
    rawSoapEnvelope: {
      request: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000053</clientReferenceNo>
      <reportedNumber>kargo@hizli-teslimat.test</reportedNumber>
      <messageText>Kargonuz adres yetersizliği nedeniyle teslim edilemedi...</messageText>
      <category>money-transfer</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>`,
      response: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-Q4M8T2ZD</complaintNo>
      <status>RECEIVED</status>
      <receivedAt>2026-12-08T10:05:01Z</receivedAt>
    </CreateComplaintResponse>
  </soap:Body>
</soap:Envelope>`,
    },
    createdAt: '2026-12-08T10:00:00Z',
    updatedAt: '2026-12-08T10:05:01Z',
  },
  {
    id: '6650a0000000000000000124',
    messageId: '6650a0000000000000000056',
    complaintNo: 'CMP-2026-9N3P5WKL',
    reportedNumber: '+905550000888',
    category: 'institution-impersonation',
    status: 'resolved',
    statusHistory: [
      { status: 'pending', at: '2026-12-06T16:20:00Z', note: null },
      { status: 'received', at: '2026-12-06T16:20:02Z', note: 'CreateComplaint OK' },
      { status: 'in_review', at: '2026-12-06T16:21:02Z', note: 'GetComplaintStatus: IN_REVIEW' },
      { status: 'resolved', at: '2026-12-06T16:22:02Z', note: 'GetComplaintStatus: RESOLVED' },
    ],
    rawSoapEnvelope: {
      request: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000056</clientReferenceNo>
      <reportedNumber>+905550000888</reportedNumber>
      <messageText>Sayın vatandaş, adınıza açılmış icra dosyası bulunmaktadır...</messageText>
      <category>institution-impersonation</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>`,
      response: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">
      <complaintNo>CMP-2026-9N3P5WKL</complaintNo>
      <status>RECEIVED</status>
      <receivedAt>2026-12-06T16:20:02Z</receivedAt>
    </CreateComplaintResponse>
  </soap:Body>
</soap:Envelope>`,
    },
    createdAt: '2026-12-06T16:20:00Z',
    updatedAt: '2026-12-06T16:22:02Z',
  },
  {
    id: '6650a0000000000000000123',
    messageId: '6650a0000000000000000055',
    complaintNo: null,
    reportedNumber: '+905550000999',
    category: 'prize-reward',
    status: 'failed',
    statusHistory: [
      { status: 'pending', at: '2026-12-07T11:00:00Z', note: null },
      { status: 'failed', at: '2026-12-07T11:00:03Z', note: 'complaint-soap unreachable' },
    ],
    rawSoapEnvelope: {
      request: `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">
      <clientReferenceNo>6650a0000000000000000055</clientReferenceNo>
      <reportedNumber>+905550000999</reportedNumber>
      <messageText>Tebrikler! Çekilişimizden 25.000 TL ödül kazandınız...</messageText>
      <category>prize-reward</category>
      <reporterId>6650a0000000000000000001</reporterId>
    </CreateComplaint>
  </soap:Body>
</soap:Envelope>`,
      response: null,
    },
    createdAt: '2026-12-07T11:00:00Z',
    updatedAt: '2026-12-07T11:00:03Z',
  },
]
