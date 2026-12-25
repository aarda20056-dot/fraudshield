const COUNT_MS = 900

function countUp(element, scope) {
  const target = Number(element.dataset.count)
  const startedAt = performance.now()
  const step = (now) => {
    if (!scope.alive) return
    const progress = Math.min((now - startedAt) / COUNT_MS, 1)
    element.textContent = Math.round(target * (1 - Math.pow(1 - progress, 3)))
    if (progress < 1) requestAnimationFrame(step)
  }
  step(startedAt)
}

// .rv öğeleri ekrana girince .in alır; içlerindeki [data-count] sayıları sıfırdan sayar.
// Gözlemci yoksa (eski tarayıcı, test ortamı) içerik doğrudan görünür.
export function setupReveal(root, scope, still) {
  const targets = root.querySelectorAll('.rv')
  const scene = root.querySelector('.scene')
  if (!('IntersectionObserver' in window)) {
    targets.forEach((element) => element.classList.add('in'))
    scene?.classList.add('in')
    return
  }

  const observer = scope.observe(
    new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('in')
          observer.unobserve(entry.target)
          if (still) continue
          entry.target.querySelectorAll('[data-count]').forEach((el) => countUp(el, scope))
        }
      },
      { threshold: 0.25 }
    )
  )
  targets.forEach((element) => observer.observe(element))

  if (scene) {
    const sceneObserver = scope.observe(
      new IntersectionObserver(
        (entries) => {
          if (!entries[0].isIntersecting) return
          scene.classList.add('in')
          sceneObserver.disconnect()
        },
        { threshold: 0.12 }
      )
    )
    sceneObserver.observe(scene)
  }
}
