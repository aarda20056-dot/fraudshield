/* global connect, print, process, quit */
// K4-11 (#47) kanıtı: servis kullanıcılarının yetkileri gerçek fraudshield veritabanında.
// db/evidence/11-authz.sh mongo konteynerinin içinde `mongosh --nodb` ile çalıştırır; parolalar konteynerin
// kendi ortamından (MONGO_INITDB_ROOT_PASSWORD, MONGO_*_PASSWORD) okunur, ekrana ya da dosyaya yazılmaz.
//
// Denemeler zararsızdır: hiçbir belgeyle eşleşmeyen süzgeç ya da doğrulayıcının reddedeceği belge. Yetki
// denetimi doğrulamadan önce yapıldığı için: kod 13 = yetkisiz (red); başka hata ya da hatasız = yetkili.
// Böylece yanlış bir rol tanımı olsa bile bu betik veri silmez ya da değiştirmez.

const PROBE_ID = '__authz_probe__';
const PASSWORD_ENV = {
  admin: 'MONGO_INITDB_ROOT_PASSWORD',
  gateway_rw: 'MONGO_GATEWAY_PASSWORD',
  link_check_rw: 'MONGO_LINK_CHECK_PASSWORD',
  notification_rw: 'MONGO_NOTIFICATION_PASSWORD',
  complaint_soap_rw: 'MONGO_COMPLAINT_SOAP_PASSWORD',
  ml_service: 'MONGO_ML_SERVICE_PASSWORD',
  analyst_ro: 'MONGO_ANALYST_PASSWORD',
};

const as = (user) => {
  const source = user === 'admin' ? 'admin' : 'fraudshield';
  const pwd = encodeURIComponent(process.env[PASSWORD_ENV[user]]);
  return connect(`mongodb://${user}:${pwd}@localhost:27017/fraudshield?authSource=${source}`);
};

const PROBES = {
  find: (c) => c.findOne({ _id: PROBE_ID }),
  insert: (c) => c.insertOne({ _authzProbe: true }),
  update: (c) => c.updateOne({ _id: PROBE_ID }, { $set: { _authzProbe: true } }),
  remove: (c) => c.deleteMany({ _id: PROBE_ID }),
};

const attempt = (db, collection, action) => {
  try {
    PROBES[action](db.getCollection(collection));
    return { allowed: true, code: 0 };
  } catch (err) {
    return { allowed: err.code !== 13, code: err.code ?? '?' };
  }
};

// [kullanıcı, koleksiyon, işlem, beklenen, not]
const SCENARIOS = [
  ['gateway_rw', 'notifications', 'update', 'red', 'readAt\'i yalnız notification servisi yazar'],
  ['gateway_rw', 'audit_logs', 'find', 'red', 'audit_logs\'u yalnız admin okur'],
  ['gateway_rw', 'audit_logs', 'remove', 'red', 'denetim kaydı silinemez'],
  ['gateway_rw', 'institution_complaints', 'find', 'red', 'kuruma yalnız SOAP ile'],
  ['gateway_rw', 'training_samples', 'find', 'red', 'eğitim verisi ml-service\'te'],
  ['complaint_soap_rw', 'users', 'find', 'red', 'yalnız institution_complaints'],
  ['complaint_soap_rw', 'complaints', 'find', 'red', 'yalnız institution_complaints'],
  ['ml_service', 'messages', 'find', 'red', 'mesaj metni yalnız user_feedback kopyasında'],
  ['ml_service', 'user_feedback', 'insert', 'red', 'yalnız usedInModelVersion güncellemesi'],
  ['analyst_ro', 'daily_stats', 'insert', 'red', 'salt okunur'],
  ['analyst_ro', 'users', 'find', 'red', 'maskesiz kullanıcı yerine v_users_masked'],
  ['link_check_rw', 'messages', 'find', 'red', 'yalnız link_checks ve blacklisted_domains'],
  ['notification_rw', 'notification_templates', 'insert', 'red', 'şablonları seed (admin) yazar'],
  ['admin', 'audit_logs', 'find', 'izin', 'denetim kayıtlarını admin okur'],
  ['notification_rw', 'notifications', 'update', 'izin', 'readAt yazımı'],
  ['gateway_rw', 'audit_logs', 'insert', 'izin', 'her admin yazmasında kayıt'],
  ['gateway_rw', 'sessions', 'remove', 'izin', 'POST /auth/logout'],
  ['gateway_rw', 'family_groups', 'update', 'izin', 'DELETE /family-groups/:id/members/:userId ($pull)'],
  ['complaint_soap_rw', 'institution_complaints', 'insert', 'izin', 'CreateComplaint'],
  ['ml_service', 'user_feedback', 'update', 'izin', 'usedInModelVersion'],
  ['analyst_ro', 'v_users_masked', 'find', 'izin', 'maskeli kullanıcı görünümü'],
  ['link_check_rw', 'blacklisted_domains', 'update', 'izin', 'Safe Browsing eşleşmesi'],
];

const conns = {};
const dbFor = (user) => {
  conns[user] = conns[user] ?? as(user).getSiblingDB('fraudshield');
  return conns[user];
};

print('# K4-11 yetki testi (authz-test.mongosh.js)');
print(`zaman: ${new Date().toISOString()}`);
print('');
print('| # | Kullanıcı | İşlem | Beklenen | Sonuç | Kod | Not |');
print('|---|---|---|---|---|---|---|');
let failed = 0;
let deny = 0;
let allow = 0;
SCENARIOS.forEach(([user, collection, action, want, note], i) => {
  const { allowed, code } = attempt(dbFor(user), collection, action);
  const got = allowed ? 'izin' : 'red';
  if (got !== want) failed += 1;
  if (want === 'red') deny += 1; else allow += 1;
  const mark = got === want ? got : `**${got} (beklenen ${want})**`;
  print(`| ${i + 1} | ${user} | \`${collection}.${action}\` | ${want} | ${mark} | ${code} | ${note} |`);
});
print('');
print(`${deny} red + ${allow} izin senaryosu; ${failed ? `SONUÇ: ${failed} senaryo beklenenden farklı` : 'SONUÇ: hepsi beklendiği gibi'}`);

// Rol ve kullanıcı kanıtları (parola içermez).
const fs = dbFor('admin');
print('\n## db.getUsers() (fraudshield)');
for (const u of fs.getUsers().users.sort((a, b) => a.user.localeCompare(b.user))) {
  print(`${u.user.padEnd(18)} ${u.roles.map((r) => `${r.role}@${r.db}`).join(', ')}`);
}
print("\n## db.getRole('fs_gateway', { showPrivileges: true })");
for (const p of fs.getRole('fs_gateway', { showPrivileges: true }).privileges) {
  print(`${p.resource.collection.padEnd(22)} ${p.actions.sort().join(', ')}`);
}
print('\n## connectionStatus (gateway_rw, showPrivileges)');
const status = dbFor('gateway_rw').runCommand({ connectionStatus: 1, showPrivileges: true });
print(`kullanıcı: ${status.authInfo.authenticatedUsers.map((u) => `${u.user}@${u.db}`).join(', ')}`);
print(`roller: ${status.authInfo.authenticatedUserRoles.map((r) => `${r.role}@${r.db}`).join(', ')}`);
print(`ayrıcalık satırı: ${status.authInfo.authenticatedUserPrivileges.length}`);

if (failed) quit(1);
