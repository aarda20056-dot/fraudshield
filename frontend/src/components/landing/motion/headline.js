import { splitIntoWords } from './splitText.js'

const ROTATING_WORDS = ['Yanıtlamadan', 'Ödemeden', 'Paylaşmadan']
const ROTATE_MS = 2800
const LEAVE_MS = 560

// Başlıklar kelimelere bölünür: her kelime kendi gecikmesiyle netleşir (--i).
// Hero dışındaki başlıklar ekrana girince oynasın diye .rv alır.
export function setupHeadlines(root) {
  root.querySelectorAll('.hero h1, .h2, .cta h2').forEach((heading) => {
    splitIntoWords(heading, 'cw', (span, index) => span.style.setProperty('--i', index))
    heading.classList.add('sp')
    if (!heading.closest('.hero-copy')) heading.classList.add('rv')
  })
}

// Hero başlığının ilk kelimesi sırayla değişir. Sayfa gizliyken ya da dalış başlamışken bekler.
export function setupHeadlineRotator(root, scope, dive) {
  const slot = root.querySelector('.hero h1 .cw')
  if (!slot) return
  const words = [slot.textContent, ...ROTATING_WORDS]
  slot.classList.add('rot')
  slot.textContent = ''
  const items = words.map((word, index) => {
    const item = document.createElement('span')
    item.className = index ? 'rw' : 'rw on0'
    item.textContent = word
    if (index) item.setAttribute('aria-hidden', 'true')
    slot.append(item)
    return item
  })

  let current = 0
  // Yuva genişliği görünen kelimeye göre em cinsinden ayarlanır ki satır zıplamasın.
  const fit = () => {
    const fontSize = Number.parseFloat(getComputedStyle(slot).fontSize)
    if (!fontSize) return
    slot.style.width = (items[current].offsetWidth / fontSize).toFixed(3) + 'em'
  }
  fit()
  if (document.fonts) void document.fonts.ready.then(() => scope.alive && fit())

  const leaveTimers = new Set()
  const timer = setInterval(() => {
    if (document.hidden || dive.progress > 0.25) return
    const previous = items[current]
    current = (current + 1) % items.length
    previous.classList.remove('on', 'on0')
    previous.classList.add('bye')
    items[current].classList.add('on')
    fit()
    const leave = setTimeout(() => {
      leaveTimers.delete(leave)
      previous.classList.remove('bye')
    }, LEAVE_MS)
    leaveTimers.add(leave)
  }, ROTATE_MS)
  scope.onDispose(() => {
    clearInterval(timer)
    leaveTimers.forEach(clearTimeout)
  })
}
