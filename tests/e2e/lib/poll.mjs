// Süre sınırlı yoklama: sabit bekleme yerine koşul sağlanana ya da süre
// dolana dek kısa aralıklarla yeniden dener.
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * `check()` doğruluk değeri dönene dek yoklar ve o değeri döndürür.
 * Süre dolarsa `what` ile açıklanan bir hata fırlatır (son değer iletide).
 */
export async function pollUntil(check, { timeoutMs, intervalMs = 500, what }) {
  const deadline = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try {
      last = await check();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    if (Date.now() >= deadline) {
      const detail = last instanceof Error ? last.message : JSON.stringify(last);
      throw new Error(`${what}: ${timeoutMs} ms içinde gerçekleşmedi (son durum: ${detail})`);
    }
    await sleep(intervalMs);
  }
}
