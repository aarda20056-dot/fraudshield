// Veri katmanı: koleksiyonlara erişen tek dosya. Kişi 4'ün packages/db-models paketi (K4-04)
// #138 ile geliyor; servis şimdilik resmî sürücüyle kalır. Modellere geçiş istenirse ayrı bir
// PR'da yalnızca bu dosya değişir; çağıranlar aynı fonksiyonları kullanır.
// Testler aynı arayüzü bellekte uygular (test/helpers/memory-repository.js).
import { ObjectId } from 'mongodb';
import { COLLECTIONS } from './db.js';

const USER_FIELDS = { projection: { fullName: 1, email: 1, preferences: 1 } };

const OBJECT_ID = /^[0-9a-f]{24}$/;

/**
 * Kimlik → ObjectId. Yalnızca ObjectId ya da 24 karakterlik küçük harfli onaltılık metin kabul
 * edilir: istekten gelen bir nesne ({$ne: …} gibi) sorguya hiçbir yoldan giremez.
 */
function toId(value) {
  // String(ObjectId) onaltılık metni verir; bir nesne '[object Object]' olur ve desene uymaz.
  const hex = typeof value === 'string' || value instanceof ObjectId ? String(value) : '';
  if (!OBJECT_ID.test(hex)) throw new TypeError('geçersiz ObjectId');
  return ObjectId.createFromHexString(hex);
}

/** Metin alanı eşitliği: değer metne çevrilir ve $eq ile aranır, işleç olarak yorumlanamaz. */
const equals = (value) => ({ $eq: String(value) });

/** Kayıt → servis içinde kullanılan düz nesne (kimlikler metin). */
function fromNotification(doc) {
  if (!doc) return null;
  return { ...doc, id: doc._id.toHexString(), userId: doc.userId ? doc.userId.toHexString() : null };
}

function fromUser(doc) {
  if (!doc) return null;
  return { id: doc._id.toHexString(), fullName: doc.fullName, email: doc.email, preferences: doc.preferences };
}

/** @param {import('mongodb').Db} db */
export function createRepository(db) {
  const notifications = db.collection(COLLECTIONS.notifications);
  const templates = db.collection(COLLECTIONS.templates);
  const users = db.collection(COLLECTIONS.users);
  const familyGroups = db.collection(COLLECTIONS.familyGroups);

  return {
    async findUserById(id) {
      return fromUser(await users.findOne({ _id: toId(id) }, USER_FIELDS));
    },

    async findUserByEmail(email) {
      return fromUser(await users.findOne({ email: equals(String(email).toLowerCase()) }, USER_FIELDS));
    },

    /** userId'nin protected üye olduğu gruplardaki guardian kullanıcılar, her biri bir kez. */
    async findGuardiansOf(protectedUserId) {
      const subject = toId(protectedUserId);
      const groups = await familyGroups
        .find({ members: { $elemMatch: { userId: subject, role: 'protected' } } }, { projection: { members: 1 } })
        .toArray();
      const guardianIds = new Map();
      for (const group of groups) {
        for (const member of group.members) {
          if (member.role === 'guardian' && !member.userId.equals(subject)) {
            guardianIds.set(member.userId.toHexString(), member.userId);
          }
        }
      }
      if (guardianIds.size === 0) return [];
      const found = await users.find({ _id: { $in: [...guardianIds.values()] } }, USER_FIELDS).toArray();
      return found.map(fromUser).sort((a, b) => a.id.localeCompare(b.id));
    },

    /** Davet şablonu için grup adı ve token'a ait davetin bitiş tarihi. */
    async findInvite(groupId, token) {
      const group = await familyGroups.findOne(
        { _id: toId(groupId) },
        { projection: { name: 1, invites: { $elemMatch: { token: equals(token) } } } },
      );
      if (!group) return null;
      return { groupName: group.name, expiresAt: group.invites?.[0]?.expiresAt ?? null };
    },

    async findTemplate(eventType, channel) {
      return templates.findOne({ eventType: equals(eventType), channel: equals(channel) }, { projection: { subject: 1, body: 1 } });
    },

    /**
     * Aynı dedupeKey ile kayıt yoksa yazar, varsa dokunmaz. `status` saklanan kaydın durumudur
     * (yeni yazıldıysa doc.status, zaten varsa eski kaydınki).
     * @returns {Promise<{id: string, inserted: boolean, status: string}>}
     */
    async insertNotificationOnce(doc) {
      const { userId, ...rest } = doc;
      let result;
      try {
        result = await notifications.updateOne(
          { dedupeKey: equals(doc.dedupeKey) },
          { $setOnInsert: { ...rest, userId: userId ? toId(userId) : null } },
          { upsert: true },
        );
      } catch (err) {
        // Eşzamanlı iki upsert'ten biri benzersiz indekse takılabilir: kaydı öteki yazmıştır.
        if (err?.code !== 11000) throw err;
        result = {};
      }
      if (result.upsertedId) return { id: result.upsertedId.toHexString(), inserted: true, status: doc.status };
      const existing = await notifications.findOne({ dedupeKey: equals(doc.dedupeKey) }, { projection: { _id: 1, status: 1 } });
      return { id: existing._id.toHexString(), inserted: false, status: existing.status };
    },

    async findNotification(id) {
      return fromNotification(await notifications.findOne({ _id: toId(id) }));
    },

    /**
     * Zamanı gelmiş bir queued kaydı alır ve nextAttemptAt'i `leaseUntil`'e iterek kilitler;
     * böylece aynı kayıt iki turda birden denenmez. Yoksa null.
     */
    async claimDueEmail(now, leaseUntil) {
      const doc = await notifications.findOneAndUpdate(
        { status: 'queued', nextAttemptAt: { $lte: now } },
        { $set: { nextAttemptAt: leaseUntil } },
        { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
      );
      return fromNotification(doc);
    },

    /** Gönderim denemesinin sonucunu yazar; yalnızca hâlâ queued olan kayıtta. */
    async recordAttempt(id, fields) {
      await notifications.updateOne({ _id: toId(id), status: 'queued' }, { $set: fields });
    },

    /**
     * Alıcının in_app kaydında readAt yazar; zaten okunmuşsa değiştirmez.
     * @returns {Promise<{id: string, readAt: Date} | null>} Kayıt yoksa, başkasınınsa ya da in_app değilse null.
     */
    async markRead(id, userId, now) {
      const filter = { _id: toId(id), userId: toId(userId), channel: 'in_app' };
      const updated = await notifications.findOneAndUpdate(
        { ...filter, readAt: null },
        { $set: { readAt: now } },
        { returnDocument: 'after', projection: { readAt: 1 } },
      );
      const doc = updated ?? (await notifications.findOne(filter, { projection: { readAt: 1 } }));
      return doc ? { id: doc._id.toHexString(), readAt: doc.readAt } : null;
    },

    async markAllRead(userId, now) {
      const result = await notifications.updateMany(
        { userId: toId(userId), channel: 'in_app', readAt: null },
        { $set: { readAt: now } },
      );
      return result.modifiedCount;
    },
  };
}
