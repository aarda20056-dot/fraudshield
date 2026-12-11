// Durum zamanlayıcısı: STATUS_STEP_SECONDS süresince aynı durumda kalan kayıtları bir adım
// ilerletir (RECEIVED → IN_REVIEW → RESOLVED). RESOLVED ve REJECTED kayıtlara dokunmaz.
// Gateway'in 60 sn'lik eşitleme işi (K3-08) bu değişiklikleri GetComplaintStatus ile görür.

/** Kontrol aralığı: adımın yarısı, en az 1 sn, en çok 10 sn. Böylece gecikme adımın yarısını geçmez. */
export const tickMs = (stepSeconds) => Math.min(10_000, Math.max(1_000, (stepSeconds * 1000) / 2));

/**
 * Tek tur. Test ve betikler zamanlayıcıyı beklemeden bunu çağırabilir.
 * @returns {Promise<{toInReview: number, toResolved: number}>}
 */
export async function advanceDueComplaints({ repository, stepSeconds, now = new Date() }) {
  const cutoff = new Date(now.getTime() - stepSeconds * 1000);
  return repository.advanceDue(cutoff, now);
}

/**
 * @returns {() => void} Zamanlayıcıyı durdurur.
 */
export function startStatusScheduler({ repository, stepSeconds, logger, now = () => new Date() }) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // önceki tur sürüyorsa üst üste binme
    running = true;
    try {
      const result = await advanceDueComplaints({ repository, stepSeconds, now: now() });
      if (result.toInReview > 0 || result.toResolved > 0) logger.info(result, 'ihbar durumları ilerletildi');
    } catch (err) {
      logger.error({ err }, 'durum zamanlayıcısı turu başarısız');
    } finally {
      running = false;
    }
  }, tickMs(stepSeconds));
  timer.unref();
  logger.info({ stepSeconds, tickMs: tickMs(stepSeconds) }, 'durum zamanlayıcısı başladı');
  return () => clearInterval(timer);
}
