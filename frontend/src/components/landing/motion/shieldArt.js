// Arka plan kalkanı: aynı yol (#shp) farklı ölçeklerde üst üste çizilir. Hat kalınlığı ölçeğe
// bölünür ki ekranda eşit kalsın. Hero'daki halkalar ve kapanış bölümündeki kalkan bunu kullanır.
let shN = 0
function shieldArt(svg) {
  const n = ++shN,
    u = (k, cls, w, x = '') =>
      `<use href="#shp" class="${cls}" transform="translate(200 195) scale(${k}) translate(-200 -195)" stroke-width="${(w / k).toFixed(2)}" ${x}/>`
  const node = (x, y) => `<rect class="n" x="${x - 3.5}" y="${y - 3.5}" width="7" height="7"/>`
  svg.setAttribute('viewBox', '-110 -115 620 620')
  svg.classList.add('shv')
  svg.innerHTML =
    `<defs><pattern id="shd${n}" width="13" height="13" patternUnits="userSpaceOnUse"><rect width="1.5" height="1.5" fill="currentColor"/></pattern><clipPath id="shc${n}">${u(1.44, '', 1)}</clipPath></defs>` +
    `<rect class="g" x="-110" y="-115" width="620" height="620" fill="url(#shd${n})" clip-path="url(#shc${n})"/>` +
    u(1.44, 'f', 1) +
    u(1, 'f', 1) +
    `<line class="x" x1="200" y1="-115" x2="200" y2="505"/><line class="x" x1="-110" y1="195" x2="510" y2="195"/>` +
    u(1, 'r', 1.5, 'style="--k:0"') +
    u(1.22, 't', 5) +
    u(1.44, 'r', 1.2, 'style="--k:1"') +
    u(1.7, 'r', 1, 'style="--k:2"') +
    u(1.44, 'o', 1.8) +
    u(1, 'o o2', 1.6) +
    node(200, -57) +
    node(408.8, 17.9) +
    node(-8.8, 17.9) +
    node(200, 447)
}

export function setupShieldArt(root) {
  root.querySelectorAll('.rings,.cta .sh').forEach(shieldArt)
}
