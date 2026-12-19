import { clamp } from './env.js'

// Fare sahnenin üstündeyken telefon ve kartlar eğilir; değerler hedefe yumuşakça yaklaşır.
export function setupStageTilt(root, scope) {
  const stage = root.querySelector('.stage')
  if (!stage || !matchMedia('(hover:hover) and (pointer:fine)').matches) return

  let targetX = 0
  let targetY = 0
  let x = 0
  let y = 0
  let frame = 0
  const tilt = () => {
    x += (targetX - x) * 0.1
    y += (targetY - y) * 0.1
    stage.style.setProperty('--px', x.toFixed(3))
    stage.style.setProperty('--py', y.toFixed(3))
    const moving = Math.abs(targetX - x) + Math.abs(targetY - y) > 0.003
    frame = moving && scope.alive ? requestAnimationFrame(tilt) : 0
  }
  const kick = () => {
    if (!frame) frame = requestAnimationFrame(tilt)
  }

  scope.on(stage, 'pointermove', (event) => {
    const box = stage.getBoundingClientRect()
    targetX = clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1)
    targetY = clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1, 1)
    kick()
  })
  scope.on(stage, 'pointerleave', () => {
    targetX = targetY = 0
    kick()
  })
  scope.onDispose(() => cancelAnimationFrame(frame))
}
