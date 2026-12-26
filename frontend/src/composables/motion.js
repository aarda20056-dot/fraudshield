/** Hareket yalnız kullanıcı "daha az hareket" istemediğinde oynatılır; bilinmiyorsa durağan kalınır. */
export function canAnimate() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches
  )
}
