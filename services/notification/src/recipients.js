// Alıcı ve kanal kuralları (sözleşme §3).
//
// Her alıcı için {key, userId, email, fullName, channels[]} döner:
//   key      dedupeKey'deki alıcı parçası: userId, hesabı olmayan davetlide e-posta adresi
//   userId   kayda yazılacak alıcı; hesabı olmayan davetlide null
//   channels tercihe göre açık kanallar; boş dizi alıcının sayılmadığı anlamına gelir
export const CHANNELS = ['email', 'in_app'];

/** users.preferences.notifications {email, inApp}; tercih alanı yoksa kanal açık sayılır. */
export function enabledChannels(user) {
  const prefs = user?.preferences?.notifications ?? {};
  return CHANNELS.filter((channel) => (channel === 'email' ? prefs.email : prefs.inApp) !== false);
}

function userRecipient(user) {
  return { key: user.id, userId: user.id, email: user.email, fullName: user.fullName, channels: enabledChannels(user) };
}

/**
 * @param {{eventType: string, userId: string, payload: object}} event
 * @param {ReturnType<import('./repository.js').createRepository>} repository
 */
export async function resolveRecipients({ eventType, userId, payload }, repository) {
  switch (eventType) {
    case 'HIGH_RISK_DETECTED': {
      const guardians = await repository.findGuardiansOf(userId);
      return guardians.map(userRecipient);
    }
    case 'FAMILY_INVITE': {
      // E-posta tercihe bakılmadan gider (davetlinin hesabı olmayabilir); in_app kaydı yalnızca
      // bu adresle kayıtlı bir kullanıcı varsa ve onun inApp tercihi açıksa açılır.
      const email = payload.email.toLowerCase();
      const user = await repository.findUserByEmail(email);
      const channels = ['email'];
      if (user && enabledChannels(user).includes('in_app')) channels.push('in_app');
      return [{ key: user?.id ?? email, userId: user?.id ?? null, email, fullName: user?.fullName ?? null, channels }];
    }
    case 'COMPLAINT_STATUS_CHANGED': {
      const user = await repository.findUserById(userId);
      return user ? [userRecipient(user)] : [];
    }
    default:
      return [];
  }
}

/** Olayın tekrar anahtarı (sözleşme §4). */
export function eventKey(eventType, payload) {
  switch (eventType) {
    case 'HIGH_RISK_DETECTED':
      return payload.messageId;
    case 'FAMILY_INVITE':
      return payload.token;
    case 'COMPLAINT_STATUS_CHANGED':
      return `${payload.complaintId}:${payload.status}`;
    default:
      throw new Error(`bilinmeyen olay: ${eventType}`);
  }
}

export const dedupeKey = (eventType, payload, recipient, channel) =>
  `${eventType}:${eventKey(eventType, payload)}:${recipient.key}:${channel}`;
