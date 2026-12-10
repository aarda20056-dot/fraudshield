/**
 * Resolves or rejects like `promise`, but rejects with a timeout error when
 * it has not settled within `ms`. Used wherever a request waits on something
 * outside the process, so that a stalled dependency becomes an error the
 * caller can answer instead of a request left open.
 *
 * The timer never keeps the process alive and is cleared as soon as the
 * promise settles. The underlying work is not cancelled.
 */
export function withTimeout(promise, ms, what = 'operation') {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not answer within ${ms} ms`)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
