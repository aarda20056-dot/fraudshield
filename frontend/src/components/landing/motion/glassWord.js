// Alt bilgideki dev "KALKAN" yazısı: cam görünümlü SVG. Üstüne gelince renkli katman açılır,
// renk geçişi imleci izler. Dokunmatik ekranda yazı ekrana girince kendiliğinden renklenir.
export function setupGlassWord(root, scope) {
  const word = root.querySelector('.word')
  if (!word) return
  const T = (x) =>
    `<text x="600" y="282" text-anchor="middle" font-size="280" textLength="1070" lengthAdjust="spacingAndGlyphs" stroke-linejoin="round" paint-order="stroke" ${x}>KALKAN</text>`
  word.innerHTML = `<svg viewBox="0 0 1200 372" aria-hidden="true"><defs>
    <linearGradient id="kwG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#effffa"/><stop offset=".4" stop-color="#9fe8d4"/><stop offset=".8" stop-color="#46b59b"/><stop offset="1" stop-color="#1c7663"/></linearGradient>
    <linearGradient id="kwD" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="1140" y2="0"><stop offset="0" stop-color="#4fc8ad"/><stop offset=".45" stop-color="#c2eae0"/><stop offset=".75" stop-color="#f1e7a0"/><stop offset="1" stop-color="#e8cb2c"/></linearGradient>
    <radialGradient id="kwF"><stop offset="0" stop-color="#4fd1b3" stop-opacity=".5"/><stop offset="1" stop-color="#4fd1b3" stop-opacity="0"/></radialGradient>
    <radialGradient id="kwF2"><stop offset="0" stop-color="#e8cb2c" stop-opacity=".3"/><stop offset="1" stop-color="#e8cb2c" stop-opacity="0"/></radialGradient>
    <filter id="kwC" filterUnits="userSpaceOnUse" x="0" y="0" width="1200" height="372" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="7" result="bump"/>
      <feDiffuseLighting in="bump" surfaceScale="8" diffuseConstant="1.15" lighting-color="#fff" result="diff"><feDistantLight azimuth="235" elevation="60"/></feDiffuseLighting>
      <feComposite in="diff" in2="SourceGraphic" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="lit"/>
      <feSpecularLighting in="bump" surfaceScale="10" specularConstant="1.2" specularExponent="40" lighting-color="#fff" result="spec"><feDistantLight azimuth="235" elevation="52"/></feSpecularLighting>
      <feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn"/>
      <feMerge><feMergeNode in="lit"/><feMergeNode in="specIn"/></feMerge>
    </filter></defs>
    <ellipse cx="600" cy="326" rx="560" ry="30" fill="url(#kwF)"/>
    <g filter="url(#kwC)">${T('fill="url(#kwG)" stroke="url(#kwG)" stroke-width="7"')}</g>
    <g class="kd"><ellipse cx="600" cy="326" rx="560" ry="30" fill="url(#kwF2)"/><g filter="url(#kwC)">${T('fill="url(#kwD)" stroke="url(#kwD)" stroke-width="7"')}</g></g></svg>`
  word.classList.add('glass')

  const gradient = word.querySelector('#kwD')
  let pointerX = 600
  let queued = false
  scope.on(word, 'pointermove', (event) => {
    const box = word.getBoundingClientRect()
    word.style.setProperty('--mx', event.clientX - box.left + 'px')
    word.style.setProperty('--my', event.clientY - box.top + 'px')
    pointerX = ((event.clientX - box.left) / box.width) * 1200
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      gradient.setAttribute('x1', Math.round(pointerX - 400))
      gradient.setAttribute('x2', Math.round(pointerX + 400))
    })
  })

  if (!('IntersectionObserver' in window)) {
    word.classList.add('in')
    return
  }
  const enter = scope.observe(
    new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return
        word.classList.add('in')
        enter.disconnect()
      },
      { threshold: 0.3 }
    )
  )
  enter.observe(word)
  scope
    .observe(
      new IntersectionObserver(
        (entries) =>
          word.classList.toggle(
            'lit',
            entries[0].isIntersecting && matchMedia('(hover:none)').matches
          ),
        { threshold: 0.6 }
      )
    )
    .observe(word)
}
