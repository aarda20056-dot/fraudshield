export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value))

export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Efekt katmanının açtığı dinleyici, gözlemci ve zamanlayıcıları tek yerden kapatır.
// Sayfadan çıkarken dispose() çağrılır; alive bayrağı süren animasyon döngülerini durdurur.
export function createScope() {
  const controller = new AbortController()
  const disposers = []
  const scope = {
    alive: true,
    on(target, type, handler, options = {}) {
      target.addEventListener(type, handler, { ...options, signal: controller.signal })
    },
    observe(observer) {
      disposers.push(() => observer.disconnect())
      return observer
    },
    onDispose(fn) {
      disposers.push(fn)
    },
    dispose() {
      if (!scope.alive) return
      scope.alive = false
      controller.abort()
      disposers.splice(0).forEach((fn) => fn())
    },
  }
  return scope
}
