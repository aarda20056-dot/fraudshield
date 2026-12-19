// Alt bilgideki gece sahnesi: şehir, ağaç tepeleri, yıldızlar ve dökülen yapraklar sabit tohumla
// çizilir, böylece her açılışta aynı görünür. Ağaçların üstüne gelince ya da tıklayınca yaprak dökülür.
export function setupNightScene(root, scope, still) {
  const $ = (s, r) => r.querySelector(s)
  const svg = root.querySelector('#scene')
  if (!svg) return
  const NS = 'http://www.w3.org/2000/svg'
  // mulberry32: | 0 değeri 32 bit tamsayıya sarar (Math.trunc aynı sonucu vermez)
  let seed = 20261218
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const el = (n, a, p) => {
    const e = document.createElementNS(NS, n)
    for (const k in a) e.setAttribute(k, a[k])
    p.appendChild(e)
    return e
  }
  const f = (v) => v.toFixed(1)
  const stars = $('#scStars', svg)
  for (let i = 0; i < 70; i++) {
    const s = el(
      'circle',
      {
        cx: f(rnd() * 1600),
        cy: f(-250 + rnd() * 590),
        r: f(0.6 + rnd() * 1.3),
        fill: '#eafaf5',
        opacity: f(0.25 + rnd() * 0.6),
        class: 'sc-star',
      },
      stars
    )
    s.style.setProperty('--de', f(-rnd() * 4) + 's')
  }
  const city = $('#scCity', svg)
  const row = (x0, x1, h0, h1, fill, win) => {
    let x = x0
    while (x < x1) {
      const w = 46 + rnd() * 70,
        h = h0 + rnd() * (h1 - h0),
        y = 614 - h
      el('rect', { x: f(x), y: f(y), width: f(w), height: f(h + 8), fill }, city)
      if (rnd() < 0.3)
        el('rect', { x: f(x + w * 0.3), y: f(y - 18), width: f(w * 0.4), height: 20, fill }, city)
      if (win)
        for (let wy = y + 14; wy < 588; wy += 17)
          for (let wx = x + 8; wx < x + w - 9; wx += 13)
            if (rnd() < 0.2)
              el(
                'rect',
                {
                  x: f(wx),
                  y: f(wy),
                  width: 5,
                  height: 8,
                  fill: rnd() < 0.22 ? '#e8cb2c' : '#c2eae0',
                  opacity: f(0.35 + rnd() * 0.5),
                },
                city
              )
      x += w + 2 + rnd() * 10
    }
  }
  row(300, 1300, 150, 330, '#17382f', false)
  el('path', { d: 'M1004 614V338l16-96 16 96v276Z', fill: '#17382f' }, city)
  row(240, 1360, 90, 230, '#0f2823', true)
  const can = $('#scCanopy', svg),
    tones = ['#1d4a42', '#255e53', '#2f7366', '#4b9c8b', '#6fbfae', '#9fd9cb', '#c2eae0', '#eafaf5']
  const left = [
    [60, 90, 190],
    [250, 40, 170],
    [430, 110, 150],
    [590, 60, 110],
    [690, 150, 70],
    [130, 250, 150],
    [330, 240, 120],
    [-10, 330, 120],
    [500, 230, 80],
  ]
  const all = [...left, ...left.map(([x, y, r]) => [1600 - x, y + (rnd() * 30 - 15), r])]
  /* her ağacın tepesi kendi grubunda: dokununca yalnız o ağaç hışırdar */
  const sides = [el('g', {}, can), el('g', {}, can)],
    sideOf = (j) => sides[j < left.length ? 0 : 1]
  all.forEach(([cx, cy, r], j) =>
    el('circle', { cx: f(cx), cy: f(cy), r: f(r * 0.92), fill: '#143830' }, sideOf(j))
  )
  all.forEach(([cx, cy, r], j) => {
    const n = Math.round(r * 0.75),
      g = sideOf(j)
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283,
        d = r * Math.sqrt(rnd()),
        x = cx + Math.cos(a) * d,
        y = cy + Math.sin(a) * d
      const lit = Math.max(0, Math.min(1, 0.55 - ((y - cy) / r) * 0.45 + (rnd() - 0.5) * 0.5))
      el(
        'circle',
        {
          cx: f(x),
          cy: f(y),
          r: f(5 + rnd() * 13),
          fill: tones[Math.min(tones.length - 1, Math.floor(lit * tones.length))],
          opacity: f(0.75 + rnd() * 0.25),
        },
        g
      )
    }
  })
  const grass = $('#scGrass', svg)
  for (let i = 0; i < 110; i++) {
    const x = rnd() * 1600,
      y = 622 + rnd() * 130
    el(
      'path',
      {
        d: `M${f(x)} ${f(y)}q${f(-2 + rnd() * 4)} ${f(-8 - rnd() * 8)} ${f(-5 + rnd() * 10)} ${f(-14 - rnd() * 12)}`,
        stroke: rnd() < 0.5 ? '#2f7366' : '#1f5247',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        fill: 'none',
      },
      grass
    )
  }
  for (let i = 0; i < 46; i++)
    el(
      'ellipse',
      {
        cx: f(rnd() * 1600),
        cy: f(630 + rnd() * 120),
        rx: f(3 + rnd() * 4),
        ry: f(1.5 + rnd() * 1.5),
        fill: rnd() < 0.6 ? '#9fd9cb' : '#eafaf5',
        opacity: f(0.35 + rnd() * 0.5),
      },
      grass
    )
  const pet = $('#scPetals', svg),
    pc = ['#c2eae0', '#9fd9cb', '#eafaf5']
  for (let i = 0; i < 26; i++) {
    const p = el(
      'ellipse',
      {
        cx: f(rnd() * 1600),
        cy: -260,
        rx: f(3 + rnd() * 4),
        ry: f(1.6 + rnd() * 2),
        fill: pc[i % 3],
        class: 'sc-petal',
      },
      pet
    )
    p.style.setProperty('--du', f(9 + rnd() * 10) + 's')
    p.style.setProperty('--de', f(-rnd() * 18) + 's')
    p.style.setProperty('--dx', f(-120 + rnd() * 240) + 'px')
    p.style.setProperty('--rot', f(180 + rnd() * 540) + 'deg')
  }
  /* ağaca dokununca yaprak dökülür: imleç tepelerde gezerken tek tek, tıklayınca ya da dokununca avuç dolusu. Yapraklar salınarak yere iner, biraz durup söner */
  if (!still && svg.animate) {
    const lg = el('g', { id: 'scLeaves' }, svg),
      lc = ['#9fd9cb', '#c2eae0', '#eafaf5', '#c2eae0', '#6fbfae'],
      R = Math.random,
      host = svg.parentElement
    let lastT = 0,
      live = 0
    const lastSway = [0, 0]
    const hit = (x, y) =>
      all.findIndex(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r * 0.9)
    const pos = (e) => {
      const m = svg.getScreenCTM()
      return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null
    }
    const drop = (x, y, burst) => {
      if (live > 150) return
      live++
      const leaf = el(
          'path',
          {
            d: 'M0-8C6-4 6 4 0 8C-6 4-6-4 0-8Z',
            fill: lc[Math.floor(R() * lc.length)],
            opacity: 0,
          },
          lg
        ),
        sc = (1 + R() * 1.2).toFixed(2)
      const x0 = x + (R() - 0.5) * (burst ? 80 : 22),
        y0 = y + (R() - 0.5) * (burst ? 56 : 16),
        dy = Math.max(60, 632 + R() * 104 - y0)
      const drift = (R() - 0.5) * 170,
        sw = 18 + R() * 34,
        dir = R() < 0.5 ? -1 : 1,
        r0 = R() * 360,
        spin = (R() < 0.5 ? -1 : 1) * (200 + R() * 520),
        N = 6,
        kf = []
      for (let k = 0; k <= N; k++) {
        const t = k / N
        kf.push({
          offset: t,
          opacity: k ? 0.95 : 0,
          transform: `translate(${f(x0 + drift * t + dir * sw * Math.sin(t * Math.PI * 3))}px,${f(y0 + dy * (t * t * 0.35 + t * 0.65))}px) rotate(${f(r0 + spin * t)}deg) scale(${sc})`,
        })
      }
      const a = leaf.animate(kf, {
        duration: (1700 + dy * 5.2) * (0.8 + R() * 0.5),
        delay: burst ? R() * 280 : 0,
        fill: 'both',
      })
      a.onfinish = () => {
        const b = leaf.animate([{ opacity: 0.95 }, { opacity: 0 }], {
          duration: 900,
          delay: 900 + R() * 1600,
          fill: 'both',
        })
        b.onfinish = () => {
          leaf.remove()
          live--
        }
      }
    }
    const sway = (j) => {
      const sd = j < left.length ? 0 : 1,
        now = performance.now()
      if (now - lastSway[sd] < 700) return
      lastSway[sd] = now
      const px = sd ? 1368 : 232,
        d = sd ? -1 : 1
      sides[sd].animate(
        [0, 0.7, -0.45, 0.2, 0].map((a) => ({
          transform: `translate(${px}px,400px) rotate(${a * d}deg) translate(${-px}px,-400px)`,
        })),
        { duration: 1100, easing: 'ease-in-out' }
      )
    }
    host.addEventListener(
      'pointermove',
      (e) => {
        const now = performance.now()
        if (now - lastT < 70) return
        const q = pos(e)
        if (!q) return
        const j = hit(q.x, q.y)
        if (j < 0) return
        lastT = now
        drop(q.x, q.y, false)
        sway(j)
      },
      { passive: true }
    )
    host.addEventListener(
      'pointerdown',
      (e) => {
        const q = pos(e)
        if (!q) return
        const j = hit(q.x, q.y)
        if (j < 0) return
        for (let k = 0; k < 10; k++) drop(q.x, q.y, true)
        sway(j)
      },
      { passive: true }
    )
  }
}
