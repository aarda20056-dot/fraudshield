// Deneme betiği: WSDL'den istemci üretir, iki operasyonu ve Fault'u çağırır, ham zarfları basar.
// Kullanım: önce `npm start`, sonra başka bir kabukta `npm run try:client`
//   COMPLAINT_SOAP_URL=http://localhost:8001/complaint (varsayılan)
import soap from 'soap';
import { config } from '../src/config.js';

const endpoint = process.env.COMPLAINT_SOAP_URL ?? `http://localhost:${config.port}${config.soapPath}`;
const client = await soap.createClientAsync(config.wsdlPath, { endpoint });
client.addHttpHeader('X-Request-Id', crypto.randomUUID());

const show = (title) => {
  console.log(`\n--- ${title}: lastRequest\n${client.lastRequest}`);
  console.log(`--- ${title}: lastResponse\n${client.lastResponse}`);
};

const [created] = await client.CreateComplaintAsync({
  clientReferenceNo: '6650a0000000000000000051',
  reportedNumber: '+905550000123',
  messageText: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz. Acil!',
  category: 'credential-request',
  reporterId: '6650a0000000000000000001',
});
console.log('CreateComplaint sonucu:', created);
show('CreateComplaint');

const [status] = await client.GetComplaintStatusAsync({ complaintNo: created.complaintNo });
console.log('\nGetComplaintStatus sonucu:', status);
show('GetComplaintStatus');

try {
  await client.GetComplaintStatusAsync({ complaintNo: 'CMP-2026-00000000' });
} catch (err) {
  // Fault'un hata nesnesindeki yeri (soap 1.14.2): err.root.Envelope.Body.Fault
  const fault = err.root?.Envelope?.Body?.Fault;
  console.log('\nFault:', JSON.stringify(fault, null, 2));
  console.log('HTTP durumu:', err.response?.status);
  console.log('ComplaintFault.code:', fault?.detail?.ComplaintFault?.code);
  show('Fault');
}
