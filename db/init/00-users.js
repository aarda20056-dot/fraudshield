// K4-01: fraudshield veritabanı kullanıcıları (docs/decisions.md §8).
// Bu betik mongo:7.0 imajının entrypoint'i tarafından, veri klasörü boşken BİR KEZ,
// kök kullanıcı (admin, admin veritabanında) olarak çalıştırılır.
// Kök kullanıcıyı entrypoint MONGO_INITDB_ROOT_USERNAME/PASSWORD ile kendisi açar.
// Parolalar betiğe gömülmez; compose'un verdiği ortam değişkenlerinden okunur.
// Roller burada verilmez: her kullanıcının tek özel rolünü 03-roles.js verir (K4-11, en az yetki).
// Bu betik yalnız kullanıcıyı açar ve parolasını yazar; yeniden çalıştırılınca rollere dokunmaz,
// böylece eski volume'da apply-users.sh yetkileri yeniden genişletemez.

const DB_NAME = 'fraudshield';

const USERS = [
  { user: 'gateway_rw',        env: 'MONGO_GATEWAY_PASSWORD' },
  { user: 'link_check_rw',     env: 'MONGO_LINK_CHECK_PASSWORD' },
  { user: 'notification_rw',   env: 'MONGO_NOTIFICATION_PASSWORD' },
  { user: 'complaint_soap_rw', env: 'MONGO_COMPLAINT_SOAP_PASSWORD' },
  { user: 'ml_service',        env: 'MONGO_ML_SERVICE_PASSWORD' },
  { user: 'analyst_ro',        env: 'MONGO_ANALYST_PASSWORD' },
];

const missing = USERS.filter((u) => !process.env[u.env]).map((u) => u.env);
if (missing.length > 0) {
  // Hata fırlatmak init'i durdurur; yarım kurulum yerine açık hata tercih edilir.
  throw new Error('Eksik ortam değişkeni: ' + missing.join(', '));
}

const target = db.getSiblingDB(DB_NAME);

for (const u of USERS) {
  const pwd = process.env[u.env];
  if (target.getUser(u.user)) {
    // Elle yeniden çalıştırılırsa yalnız parolayı günceller (idempotent); rol 03-roles.js'te.
    target.updateUser(u.user, { pwd });
    print(`[00-users] parola güncellendi: ${u.user}`);
  } else {
    target.createUser({ user: u.user, pwd, roles: [] });
    print(`[00-users] oluşturuldu: ${u.user} (rolü 03-roles.js verir)`);
  }
}

print(`[00-users] ${DB_NAME} kullanıcı sayısı: ${target.getUsers().users.length}`);
