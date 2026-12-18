import { clamp } from './env.js'
import { splitIntoWords } from './splitText.js'

// Kaydırmaya bağlı her şey tek yerden yürür: hero dalışı, gezinme çubuğu, manifesto,
// "Nasıl çalışır" turu, kapanış bölümü ve alt yazı. Dönen nesne dalışın ilerlemesini verir;
// başlık döngüsü ve hero ışığı onu okur.
export function setupScroll(root, scope, still) {
  const q = (selector) => root.querySelector(selector)
  const hero = q('.hero')
  const diveEl = q('.dive')
  const pin = q('.dive-pin')
  const nav = q('.nav')
  const pill = q('.nav-pill')
  const stage = q('.stage')
  const mani = q('.mani')
  const cta = q('.cta')
  const word = q('.word')
  const scene = q('.scene')
  const tour = q('.tour')
  const tourList = q('.tour-s')
  const tourSteps = [...root.querySelectorAll('.tour-s li')]
  const tourPanels = [...root.querySelectorAll('.tv-p')]
  const tourBars = [...root.querySelectorAll('.tv-bar i')]

  // Dalış: progress yumuşatılmış ilerleme, target kaydırmanın gösterdiği hedef.
  // Aşamalar: 0–.3 metin çekirdeğe çekilir, .1–.85 çekirdek büyür (zoom), .45–.85 telefon belirir.
  let progress = 0
  let target = -1
  let diveFrame = 0
  let lastStep = 0
  const dive = {
    get progress() {
      return progress
    },
    z: () => clamp((progress - 0.1) / 0.75),
  }

  if (still) stage?.classList.add('live')

  let maniWords = []
  const maniMarks = mani ? [...mani.querySelectorAll('mark')] : []
  if (mani && !still) {
    maniWords = splitIntoWords(mani, 'w')
    mani.classList.add('sx')
  }

  let tourIndex = 0
  function setTour(index) {
    if (index === tourIndex) return
    tourIndex = index
    tourSteps.forEach((step, i) => step.classList.toggle('on', i === index))
    tourPanels.forEach((panel, i) => panel.classList.toggle('on', i === index))
    tourBars.forEach((bar, i) => bar.classList.toggle('on', i <= index))
  }

  function applyDive() {
    if (hero) {
      hero.style.setProperty('--dp', progress.toFixed(4))
      hero.classList.toggle('diving', progress > 0.001)
      hero.classList.toggle('dived', progress > 0.3)
    }
    if (nav) {
      nav.classList.toggle('brandon', still || progress > 0.3)
      nav.classList.toggle('solid', still ? window.scrollY > 40 : progress > 0.985)
    }
    if (!still && stage) {
      const shown = clamp((progress - 0.45) / 0.4)
      stage.style.setProperty('--so', shown.toFixed(3))
      if (shown > 0.8) stage.classList.add('live')
      else if (shown < 0.15) stage.classList.remove('live')
    }
  }

  // Tekerlek sıçramaları doğrudan yansımaz: ilerleme hedefe yumuşakça yaklaşır.
  function diveStep(now) {
    diveFrame = 0
    if (!scope.alive) return
    const dt = Math.min(0.05, (now - lastStep) / 1000 || 0.016)
    lastStep = now
    progress += (target - progress) * (1 - Math.exp(-dt * 7))
    if (Math.abs(target - progress) < 0.0006) progress = target
    applyDive()
    if (progress !== target) diveFrame = requestAnimationFrame(diveStep)
  }

  let queued = false
  function update() {
    queued = false
    if (!scope.alive) return
    const vh = window.innerHeight
    const y = window.scrollY
    const max = Math.max(1, document.documentElement.scrollHeight - vh)
    pill?.style.setProperty('--sp', clamp(y / max).toFixed(4))

    if (tour && tourList && window.innerWidth > 900) {
      const mid = vh * 0.5
      let best = 0
      let bestDistance = Infinity
      tourSteps.forEach((step, i) => {
        const box = step.getBoundingClientRect()
        const distance = Math.abs(box.top + box.height / 2 - mid)
        if (distance < bestDistance) {
          bestDistance = distance
          best = i
        }
      })
      setTour(best)
      const listBox = tourList.getBoundingClientRect()
      tour.style.setProperty('--tp', clamp((mid - listBox.top) / (listBox.height || 1)).toFixed(4))
    }

    if (diveEl && pin) {
      const box = diveEl.getBoundingClientRect()
      const span = Math.max(1, box.height - pin.offsetHeight)
      const first = target < 0
      target = still ? 0 : clamp(-box.top / span)
      if (first || still) {
        progress = target
        applyDive()
      } else if (!diveFrame && progress !== target) {
        lastStep = performance.now()
        diveFrame = requestAnimationFrame(diveStep)
      }
    }

    // Sayfa sonundaki sahneye gelince gezinme çubuğu çekilir.
    if (scene && nav) {
      const atEnd = scene.getBoundingClientRect().top < vh * 0.4 || max - y < vh * 0.2
      nav.classList.toggle('away', atEnd)
    }
    if (still) return

    if (stage) {
      const rise = clamp((vh - stage.getBoundingClientRect().top) / (vh * 0.95))
      stage.style.setProperty('--hp', rise.toFixed(3))
    }
    if (maniWords.length) {
      const box = mani.getBoundingClientRect()
      const lit = Math.round(
        clamp((vh * 0.84 - box.top) / (box.height + vh * 0.4)) * maniWords.length
      )
      maniWords.forEach((w, i) => w.classList.toggle('on', i < lit))
      maniMarks.forEach((mark) =>
        mark.classList.toggle('hot', Boolean(mark.lastElementChild?.classList.contains('on')))
      )
    }
    if (cta) {
      const box = cta.getBoundingClientRect()
      cta.style.setProperty('--p', clamp((vh - box.top) / (vh * 0.55)).toFixed(3))
    }
    if (word) {
      const box = word.getBoundingClientRect()
      word.style.setProperty('--wp', clamp((vh - box.top) / (vh * 0.45)).toFixed(3))
    }
  }

  let scrollFrame = 0
  scope.on(
    window,
    'scroll',
    () => {
      if (queued) return
      queued = true
      scrollFrame = requestAnimationFrame(update)
    },
    { passive: true }
  )
  scope.on(window, 'resize', update)
  scope.onDispose(() => {
    cancelAnimationFrame(diveFrame)
    cancelAnimationFrame(scrollFrame)
  })
  update()

  return dive
}
