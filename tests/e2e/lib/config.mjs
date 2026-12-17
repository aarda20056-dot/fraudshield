// Uçtan uca takımın ayarları. Hepsi ortam değişkeniyle değiştirilebilir;
// varsayılanlar compose'un ana makineye açtığı adreslerdir (127.0.0.1).
// Gizli değer yoktur: kullanıcılar her koşuda rastgele e-posta ve parolayla açılır.

const intFromEnv = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const GATEWAY_URL = new URL(process.env.E2E_GATEWAY_URL ?? 'http://127.0.0.1:8080');
export const MAILPIT_URL = new URL(process.env.E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025');

/** compose projesinin adı; konteynerler com.docker.compose.project etiketiyle bulunur. */
export const COMPOSE_PROJECT = process.env.E2E_COMPOSE_PROJECT ?? 'fraudshield';

/** Servis durduran adımlar (senaryo 6) yalnızca E2E_DESTRUCTIVE=1 iken koşar. */
export const DESTRUCTIVE = process.env.E2E_DESTRUCTIVE === '1';

/** Seed'deki blacklisted_domains listesinde (ve link-check'in mock listesinde) bulunan alan adı. */
export const BLACKLISTED_DOMAIN = process.env.E2E_BLACKLISTED_DOMAIN ?? 'guvenli-giris.example';

export const REQUEST_TIMEOUT_MS = intFromEnv('E2E_REQUEST_TIMEOUT_MS', 10_000);
/** Bildirim ve e-posta yoklaması (servis e-postayı yanıttan sonra gönderir). */
export const NOTIFY_TIMEOUT_MS = intFromEnv('E2E_NOTIFY_TIMEOUT_MS', 20_000);
/** İhbar durum eşitlemesi 60 sn'de bir çalışır; kart en çok 90 sn yoklamayı söyler. */
export const COMPLAINT_SYNC_TIMEOUT_MS = intFromEnv('E2E_COMPLAINT_SYNC_TIMEOUT_MS', 90_000);
/** Bir servis durdurulup açıldıktan sonra /health'te yeniden "up" görünene dek. */
export const SERVICE_RECOVERY_TIMEOUT_MS = intFromEnv('E2E_SERVICE_RECOVERY_TIMEOUT_MS', 90_000);
