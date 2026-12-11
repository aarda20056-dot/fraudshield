// Kurum tarafındaki ihbar durumları ve geçişleri (docs/enums.md, ComplaintStatus).
// Akış: RECEIVED → IN_REVIEW → RESOLVED. REJECTED yalnızca elle (scripts/advance-status.js) verilir.
// RESOLVED ve REJECTED son durumdur; geri dönüş yoktur.

export const STATUSES = ['RECEIVED', 'IN_REVIEW', 'RESOLVED', 'REJECTED'];
export const FINAL_STATUSES = new Set(['RESOLVED', 'REJECTED']);

const NEXT = { RECEIVED: 'IN_REVIEW', IN_REVIEW: 'RESOLVED' };
const ORDER = { RECEIVED: 0, IN_REVIEW: 1, RESOLVED: 2, REJECTED: 2 };

/** Zamanlayıcının uyguladığı tek adım; son durumda null. */
export const nextStatus = (status) => NEXT[status] ?? null;

/**
 * Elle ilerletmenin hedefini belirler.
 * @param {string} current Kaydın şu anki durumu
 * @param {string} [requested] Verilmezse bir sonraki adım
 * @returns {{to: string} | {error: string}}
 */
export function planTransition(current, requested) {
  if (FINAL_STATUSES.has(current)) return { error: `${current} son durumdur, değiştirilemez` };
  if (requested === undefined) return { to: nextStatus(current) };
  if (!STATUSES.includes(requested)) return { error: `durum şunlardan biri olmalı: ${STATUSES.join(', ')}` };
  if (ORDER[requested] <= ORDER[current]) return { error: `${current} durumundan ${requested} durumuna geri gidilemez` };
  return { to: requested };
}
