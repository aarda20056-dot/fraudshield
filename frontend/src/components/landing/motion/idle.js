// Ekranda olmayan bölümlerin sonsuz animasyonlarını duraklatır (.idle; kural page.css içinde).
// Alt bilgi sahnesinde yüzden fazla SVG animasyonu var: sayfanın başındayken de her karede stil
// ve boyama işi çıkarıyor, kaydırmayı ağırlaştırıyordu. Duraklayan animasyon kaldığı kareden sürer.
export function setupIdleZones(root, scope) {
  if (!('IntersectionObserver' in window)) return
  const zones = [...root.querySelectorAll('.hero, #ozellikler, #nasil, .cta, .scene')]
  const observer = scope.observe(
    new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.classList.toggle('idle', !entry.isIntersecting)
      },
      { rootMargin: '25% 0px' }
    )
  )
  zones.forEach((zone) => observer.observe(zone))
  scope.onDispose(() => zones.forEach((zone) => zone.classList.remove('idle')))
}
