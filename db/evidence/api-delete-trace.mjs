// K4-11 kanıtı (11-api-crud.sh çağırır): API CRUD izinin K4-09'da olmayan adımları. Create (kullanıcı, oturum,
// grup), Update (davet kabulü, readAt) ve iki Delete: oturum belgesinin silinmesi ve gömülü üyenin $pull ile
// çıkarılması. Her çağrı için istek, veritabanındaki belge çağrıdan ÖNCE ve SONRA yazılır.
//   node db/evidence/api-delete-trace.mjs <gateway-taban-URL>
// Ortam: MONGO_ADMIN_URI (belgeleri okumak ve sonda temizlik için). Parola ve belirteçler çıktıda maskelenir.
// Kendi açtığı iki kullanıcıyı ve onlara ait kayıtları sonda siler; seed verisine dokunmaz.
/* eslint-disable no-console -- komut satırı betiği, çıktısı kanıt dosyasıdır */
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';

const base = process.argv[2];
const { MONGO_ADMIN_URI } = process.env;
if (!base || !MONGO_ADMIN_URI) {
  console.error('kullanım: MONGO_ADMIN_URI=… node api-delete-trace.mjs <URL>');
  process.exit(2);
}

const client = new MongoClient(MONGO_ADMIN_URI);
const db = client.db('fraudshield');
const SECRET = new Set(['password', 'passwordHash', 'accessToken', 'refreshToken', 'refreshTokenHash', 'token']);
const show = (value) => JSON.stringify(value, (key, v) => (SECRET.has(key) ? '***' : v), 2);
let step = 0;
let failures = 0;

/** Bir API çağrısını önce/sonra belgeleriyle yazar; `check` SONRA belgesinin beklenen hâlidir. */
async function trace({ crud, title, method, path, shownPath = path, token, who, body, expect, mongosh, snapshot, check }) {
  step += 1;
  console.log(`\n## ${step}. ${crud} · ${title}`);
  console.log(`\n\`\`\`http\n${method} {{base}}/api/v1${shownPath}`);
  if (token) console.log(`Authorization: Bearer {{${who}Token}}`);
  if (body) console.log(`Content-Type: application/json\n\n${show(body)}`);
  console.log('```');
  const before = await snapshot();
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  const answer = text ? JSON.parse(text) : null;
  const after = await snapshot();
  const ok = res.status === expect && check(after, before);
  if (!ok) failures += 1;
  console.log(`\nmongosh: \`${mongosh}\``);
  console.log(`\nÖNCE:\n${show(before)}`);
  console.log(`\nYANIT: HTTP ${res.status} (beklenen ${expect})  X-Request-Id: ${res.headers.get('x-request-id')}`);
  console.log(answer ? show(answer) : '(gövde yok)');
  console.log(`\nSONRA:\n${show(after)}`);
  console.log(`\n${ok ? 'TAMAM' : 'HATA'}`);
  if (!ok) throw new Error(`${step}. adım beklenen sonucu vermedi, kalan adımlar çalıştırılmadı`);
  return answer;
}

const run = randomBytes(4).toString('hex');
const password = randomBytes(12).toString('hex');
const people = {
  owner: { email: `k4-11-owner-${run}@example.test`, fullName: 'K4-11 Korunan' },
  guest: { email: `k4-11-guest-${run}@example.test`, fullName: 'K4-11 Yakın' },
};
const emails = Object.values(people).map((p) => p.email);
const users = db.collection('users');
const sessions = db.collection('sessions');
const groups = db.collection('family_groups');
const notifications = db.collection('notifications');

try {
  console.log(`# K4-11 · API CRUD izi: Create, readAt ve Delete · ${new Date().toISOString()}`);

  // ------------------------------------------------------------- Create
  for (const [who, person] of Object.entries(people)) {
    const user = await trace({
      crud: 'Create', title: `kullanıcı kaydı (${who})`, method: 'POST', path: '/auth/register',
      body: { ...person, password }, expect: 201,
      mongosh: `db.users.findOne({email: '${person.email}'}, {email: 1, role: 1, createdAt: 1})`,
      snapshot: () => users.findOne({ email: person.email }, { projection: { email: 1, role: 1, createdAt: 1 } }),
      check: (after, before) => before === null && after?.role === 'user',
    });
    person._id = (await users.findOne({ email: person.email }))._id;
    const login = await trace({
      crud: 'Create', title: `giriş, sessions kaydı açılır (${who})`, method: 'POST', path: '/auth/login',
      body: { email: person.email, password }, expect: 200,
      mongosh: `db.sessions.find({userId: ObjectId('${user.id}')}, {refreshTokenHash: 0})`,
      snapshot: () => sessions.find({ userId: person._id }, { projection: { refreshTokenHash: 0 } }).toArray(),
      check: (after, before) => before.length === 0 && after.length === 1,
    });
    Object.assign(person, { token: login.accessToken, refreshToken: login.refreshToken });
  }
  const { owner, guest } = people;

  const group = await trace({
    crud: 'Create', title: 'aile grubu, kurucu protected üye olur', method: 'POST', path: '/family-groups',
    token: owner.token, who: 'owner', body: { name: `K4-11 ${run}` }, expect: 201,
    mongosh: `db.family_groups.findOne({ownerId: ObjectId('${owner._id}')})`,
    snapshot: () => groups.findOne({ ownerId: owner._id }),
    check: (after, before) => before === null && after.members.length === 1,
  });
  const groupSnapshot = () => groups.findOne({ ownerId: owner._id }, { projection: { members: 1, invites: 1, updatedAt: 1 } });
  const groupQuery = `db.family_groups.findOne({ownerId: ObjectId('${owner._id}')}, {members: 1, invites: 1, updatedAt: 1})`;

  // ------------------------------------------------------------- Update
  const inbox = () => notifications.find({ userId: guest._id, channel: 'in_app' }, { projection: { eventType: 1, channel: 1, status: 1, readAt: 1 } }).toArray();
  await trace({
    crud: 'Update + Create', title: 'davet: gateway invites[]\'e ekler, notification servisi bildirimi yazar',
    method: 'POST', path: `/family-groups/${group.id}/invites`, token: owner.token, who: 'owner', body: { email: guest.email }, expect: 201,
    mongosh: `${groupQuery} ; db.notifications.find({userId: ObjectId('${guest._id}'), channel: 'in_app'})`,
    snapshot: async () => ({ family_group: await groupSnapshot(), notifications: await inbox() }),
    check: (after) => after.family_group.invites.length === 1 && after.notifications.length === 1 && after.notifications[0].readAt === null,
  });
  const { token: inviteToken } = (await groupSnapshot()).invites[0];
  await trace({
    crud: 'Update', title: 'davet kabulü: members[]\'a guardian eklenir', method: 'POST',
    path: `/family-invites/${inviteToken}/accept`, shownPath: '/family-invites/{{inviteToken}}/accept', token: guest.token, who: 'guest', expect: 200,
    mongosh: groupQuery, snapshot: groupSnapshot,
    check: (after, before) => before.members.length === 1 && after.members.length === 2 && after.members[1].role === 'guardian',
  });

  const [{ _id: notificationId }] = await inbox();
  await trace({
    crud: 'Update', title: 'bildirimi okundu yap: gateway isteği iletir, readAt\'i notification servisi (notification_rw) yazar',
    method: 'PATCH', path: `/notifications/${notificationId}/read`, token: guest.token, who: 'guest', expect: 200,
    mongosh: `db.notifications.findOne({_id: ObjectId('${notificationId}')}, {eventType: 1, channel: 1, status: 1, readAt: 1})`,
    snapshot: async () => (await inbox())[0],
    check: (after, before) => before.readAt === null && after.readAt instanceof Date,
  });

  // ------------------------------------------------------------- Delete
  await trace({
    crud: 'Delete', title: 'üyeyi gruptan çıkar: gömülü members[] öğesi $pull ile silinir',
    method: 'DELETE', path: `/family-groups/${group.id}/members/${guest._id}`, token: owner.token, who: 'owner', expect: 204,
    mongosh: groupQuery, snapshot: groupSnapshot,
    check: (after, before) => before.members.length === 2 && after.members.length === 1 && after.members[0].userId.equals(owner._id),
  });
  await trace({
    crud: 'Delete', title: 'çıkış: sessions belgesi silinir', method: 'POST', path: '/auth/logout',
    token: guest.token, who: 'guest', body: { refreshToken: guest.refreshToken }, expect: 204,
    mongosh: `db.sessions.find({userId: ObjectId('${guest._id}')}, {refreshTokenHash: 0})`,
    snapshot: () => sessions.find({ userId: guest._id }, { projection: { refreshTokenHash: 0 } }).toArray(),
    check: (after, before) => before.length === 1 && after.length === 0,
  });
  console.log(`\nSONUÇ: ${step} API çağrısının hepsi beklenen sonucu verdi`);
} catch (err) {
  failures ||= 1;
  console.log(`\nSONUÇ: HATA: ${err.message}`);
} finally {
  // Temizlik (admin kullanıcısıyla): yalnız bu koşunun açtığı iki kullanıcı ve onlara ait kayıtlar.
  const ids = (await users.find({ email: { $in: emails } }, { projection: { _id: 1 } }).toArray()).map((u) => u._id);
  await groups.deleteMany({ ownerId: { $in: ids } });
  await notifications.deleteMany({ userId: { $in: ids } });
  await sessions.deleteMany({ userId: { $in: ids } });
  await db.collection('devices').deleteMany({ userId: { $in: ids } });
  await users.deleteMany({ _id: { $in: ids } });
  await client.close();
}
process.exitCode = failures ? 1 : 0;
