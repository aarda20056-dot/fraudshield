// #159 kanıtı: notification_rw (fs_notification) users koleksiyonunu okuyabilir, yazamaz; notifications okur.
// Konteynerin içinden: docker cp db/evidence/notification-rw-probe.mongosh.js fraudshield-mongo:/tmp/p.js
//   docker exec fraudshield-mongo mongosh --quiet --nodb --file /tmp/p.js
// Parola konteynerin ortamından (MONGO_NOTIFICATION_PASSWORD) okunur. Reddedilen yazma veri bırakmaz.
const c = connect('mongodb://notification_rw:' + encodeURIComponent(process.env.MONGO_NOTIFICATION_PASSWORD) + '@localhost:27017/fraudshield?authSource=fraudshield');
print('notification_rw giriş: ' + JSON.stringify(c.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUserRoles));
const t = (label, f) => { try { f(); print(`${label}: İZİN VERİLDİ`); } catch (e) { print(`${label}: REDDEDİLDİ (${e.codeName || e.code})`); } };
t('users.find', () => c.users.findOne({}, { _id: 1 }));
t('users.insertOne', () => c.users.insertOne({ _probe: true }));
t('notifications.find', () => c.notifications.findOne({}, { _id: 1 }));
