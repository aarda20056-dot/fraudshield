// K4-01: fraudshield veritabanı kullanıcıları (docs/decisions.md §8).
// Bu betik mongo:7.0 imajının entrypoint'i tarafından, veri klasörü boşken BİR KEZ,
// kök kullanıcı (admin, admin veritabanında) olarak çalıştırılır.
// Kök kullanıcıyı entrypoint MONGO_INITDB_ROOT_USERNAME/PASSWORD ile kendisi açar.
// Parolalar betiğe gömülmez; compose'un verdiği ortam değişkenlerinden okunur.
// Roller şimdilik geniş yerleşik rollerdir; en az yetkiye K4-11'de inilecek.

const DB_NAME = 'fraudshield';

const USERS = [
  { user: 'gateway_rw',        env: 'MONGO_GATEWAY_PASSWORD',        role: 'readWrite' },
  { user: 'link_check_rw',     env: 'MONGO_LINK_CHECK_PASSWORD',     role: 'readWrite' },
  { user: 'notification_rw',   env: 'MONGO_NOTIFICATION_PASSWORD',   role: 'readWrite' },
  { user: 'complaint_soap_rw', env: 'MONGO_COMPLAINT_SOAP_PASSWORD', role: 'readWrite' },
  { user: 'ml_service',        env: 'MONGO_ML_SERVICE_PASSWORD',     role: 'readWrite' },
  { user: 'analyst_ro',        env: 'MONGO_ANALYST_PASSWORD',        role: 'read' },
];

const missing = USERS.filter((u) => !process.env[u.env]).map((u) => u.env);
if (missing.length > 0) {
  // Hata fırlatmak init'i durdurur; yarım kurulum yerine açık hata tercih edilir.
  throw new Error('Eksik ortam değişkeni: ' + missing.join(', '));
}

const target = db.getSiblingDB(DB_NAME);

for (const u of USERS) {
  const roles = [{ role: u.role, db: DB_NAME }];
  const pwd = process.env[u.env];
  if (target.getUser(u.user)) {
    // Elle yeniden çalıştırılırsa parolayı ve rolü günceller (idempotent).
    target.updateUser(u.user, { pwd, roles });
    print(`[00-users] güncellendi: ${u.user} (${u.role}@${DB_NAME})`);
  } else {
    target.createUser({ user: u.user, pwd, roles });
    print(`[00-users] oluşturuldu: ${u.user} (${u.role}@${DB_NAME})`);
  }
}

print(`[00-users] ${DB_NAME} kullanıcı sayısı: ${target.getUsers().users.length}`);
