import { clamp } from './env.js'

// Hero ışığı (WebGL): akış çizgileri ekran kartında hesaplanır. İmleç akışı büker, yakınındaki
// lifleri aydınlatır; tıklama dalga yayar. dive.z() dalışın yakınlaşma payını verir.
function startWebgl(cv, pin, scope, still, dive) {
  let gl = null
  try {
    gl = cv.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
  } catch {
    // WebGL kapalı ya da engelli: 2B tuvale düşülür
  }
  if (!gl) return false
  cv.dataset.gl = '1'
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes,uM; uniform vec3 uClk; uniform float uPx,uR,uArc,uT,uDp,uIntro,uMs,uLight;
float h1(float n){return fract(sin(n*127.1+1.7)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
/* psi: akış çizgisi kimliği, phi: çizgi boyunca konum. Her hücrede rastgele kalınlık ve parlaklıkta bir lif, üstünde akan bir ışık darbesi */
float fibre(float psi,float phi,float fq,float sd,float aa,float pg){
  float x=psi*fq+sd*13.7,i=floor(x),f=fract(x);
  float r1=h1(i+sd*31.),r2=h1(i*1.37+sd*7.+4.),r3=h1(i*2.11+sd*3.+9.);
  float w=min(.46,aa*(.55+1.1*r2)+.004);
  float l=(1.-smoothstep(w*.35,w,abs(f-.5-(r1-.5)*.5)))*step(.22,h1(i*3.3+sd*5.))*(1.-smoothstep(.3,.62,aa));
  float v=.62+.38*n1(phi*1.3+r1*40.-uT*(.04+.1*r2));
  float pu=pow(.5+.5*sin(phi*(8.+14.*r2)-uT*(.6+1.4*r3)+r1*19.),12.)*step(.55,r1);
  return l*(r3*r3*v+pu*pg*(.4+.6*r2));
}
void main(){
  vec2 q=(gl_FragCoord.xy-.5*uRes)*uPx;
  float z=1.+uDp*uDp*uDp*uDp*8.;
  vec2 c=uM*uMs*.03,p=q/z-c,m=uM/z-c;
  float R2=uR*uR,r2=max(dot(p,p),1e-5),r=sqrt(r2);
  float hole=smoothstep(uR*.86,uR*1.28,r); hole*=hole;
  float hw=.5*uRes.x*uPx;
  float front=uIntro*uIntro*(3.-2.*uIntro)*(hw+.7);
  float rev=1.-smoothstep(front-.5,front,abs(q.x));
  vec3 col=vec3(0.);
  /* ışığın hiç düşmediği pikseller (çekirdeğin içi, açılışta henüz açılmamış alan, dalışın sonu) lifleri hesaplamaz: sonuç aynı, ekran kartı işi az */
  if(hole*uLight*rev>0.){
  vec2 d=p-m; float a2=.0256,dd=dot(d,d),k=uMs*a2/(dd+a2*1.6)*clamp(1.-R2/r2,0.,1.);
  float cd=length(p-uClk.xy),fr=cd-uClk.z*.9,wv=exp(-uClk.z*1.8)*exp(-fr*fr/.008);
  float psi=p.y*(1.-R2/r2)-k*d.y+wv*.03*sin(fr*42.);
  float phi=p.x*(1.+R2/r2)+k*d.x;
  float r4=r2*r2,g=max(length(vec2(2.*R2*p.x*p.y/r4,1.-R2*(p.x*p.x-p.y*p.y)/r4)),.04)*uPx/z;
  float F=fibre(psi,phi,60.,1.,60.*g,1.4)+fibre(psi,phi,130.,2.,130.*g,1.)*.85+fibre(psi,phi,250.,3.,250.*g,0.)*.7;
  float ap=abs(psi);
  float E=exp(-ap*ap/.02),E2=exp(-ap/.34),Em=exp(-ap*ap/.0042),Ec=exp(-ap*ap/.0006)*(.6+.4*n1(phi*1.6-uT*.25));
  float mg=uMs*exp(-dd/(a2*1.5))+wv*.6;
  col=vec3(.04,.27,.23)*(E*.6+E2*.1)+vec3(.2,.62,.54)*Em*.42+vec3(.76,.92,.88)*F*E*2.2+vec3(.93,.99,.97)*(Ec*.32+F*(Ec+Em*.5)*1.3);
  float A=mix(exp(-p.y*p.y/.075),1.,uArc);
  col=col*A+vec3(.76,.92,.88)*F*mg*1.1*(1.-E*A)+vec3(.3,.6,.53)*mg*.06;
  col*=hole*uLight*rev*(1.-.3*smoothstep(.6,1.,abs(q.x)/hw));
  col=1.-exp(-col*1.25);
  }
  if(uDp>.02){
    float an=atan(q.y,q.x)/6.2832+.5,ci=floor(an*140.),cf=fract(an*140.);
    float s1=h1(ci+3.),s2=h1(ci*1.7+11.),s3=h1(ci*2.3+5.),e=uDp*uDp*(3.-2.*uDp),rq=length(q);
    float ra=(.16+s1*.95)*length(uRes)*.5*uPx*(.5+e*2.6),rb=ra+.002+(.2+.8*s2)*e*.11;
    float dl=abs(cf-.5)/140.*6.2832*rq,lw=.0004+.0006*s3;
    float ln=(1.-smoothstep(lw,lw+uPx*1.5,dl))*smoothstep(ra-.003,ra,rq)*(1.-smoothstep(rb,rb+.004,rq));
    col+=vec3(.86,.96,.93)*ln*step(.25,h1(ci+17.))*(.15+.5*s2)*clamp(uDp*3.,0.,1.)*(1.-clamp((uDp-.75)/.25,0.,1.)*.65);
  }
  col+=vec3(9.,8.,2.)/255.+(h2(gl_FragCoord.xy+fract(uT)*61.)-.5)/170.;
  gl_FragColor=vec4(col,1.);
}`
  let U = {},
    W = 0,
    H = 0,
    vis = false,
    raf = 0,
    last = 0,
    t = 0,
    t0 = 0,
    ok = false
  let mx = 0,
    my = 0,
    tx = 0,
    ty = 0,
    ms = 0,
    hover = false,
    cx = 0,
    cy = 0,
    ct = -1e9
  function init() {
    const sh = (type, src) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('hole shader', gl.getShaderInfoLog(s))
        return null
      }
      return s
    }
    const v = sh(gl.VERTEX_SHADER, VS),
      f = sh(gl.FRAGMENT_SHADER, FS)
    if (!v || !f) return false
    const pr = gl.createProgram()
    gl.attachShader(pr, v)
    gl.attachShader(pr, f)
    gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false
    gl.useProgram(pr)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'a')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    U = {}
    ;['uRes', 'uPx', 'uR', 'uArc', 'uT', 'uDp', 'uIntro', 'uM', 'uMs', 'uLight', 'uClk'].forEach(
      (n) => (U[n] = gl.getUniformLocation(pr, n))
    )
    return true
  }
  if (!init()) return false
  function build() {
    const r = pin.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    W = Math.round(r.width)
    H = Math.round(r.height)
    const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(3.4e6 / (W * H)))
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
    gl.viewport(0, 0, cv.width, cv.height)
    gl.uniform2f(U.uRes, cv.width, cv.height)
    gl.uniform1f(U.uPx, 1 / cv.height)
    gl.uniform1f(U.uR, Math.min(0.43, (W * 0.7) / H))
    gl.uniform1f(U.uArc, W < 700 ? 0.85 : 0.12)
    ok = true
    return true
  }
  function frame(now) {
    if (!ok) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0)
    last = now
    if (!t0) t0 = now
    const p = dive.z(),
      e = p * p * (3 - 2 * p)
    t = still ? 12 : t + dt * (1 + e * 3)
    /* imleç yokken (dokunmatik, sayfa dışı) hayalet bir imleç yavaşça gezinir: sahne hiç donuk kalmaz */
    if (!hover) {
      const s = now / 1000
      tx = Math.sin(s * 0.21) * (W / H) * 0.3
      ty = Math.sin(s * 0.33 + 1.2) * 0.17
    }
    const k = 1 - Math.exp(-dt * (hover ? 6 : 1.6))
    mx += (tx - mx) * k
    my += (ty - my) * k
    ms += ((still ? 0 : (hover ? 1 : 0.5) * (1 - clamp(p * 2.5))) - ms) * (1 - Math.exp(-dt * 3))
    gl.uniform1f(U.uT, t)
    gl.uniform1f(U.uDp, p)
    gl.uniform1f(U.uIntro, still ? 1 : clamp((now - t0) / 2400))
    gl.uniform2f(U.uM, mx, my)
    gl.uniform1f(U.uMs, ms)
    gl.uniform1f(
      U.uLight,
      (1 - clamp((p - 0.42) / 0.5)) * (still ? 1 : 0.94 + 0.06 * Math.sin(now / 1300))
    )
    gl.uniform3f(U.uClk, cx, cy, Math.min(60, (now - ct) / 1000))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function loop(now) {
    raf = 0
    frame(now)
    if (scope.alive && vis && !still && !document.hidden) raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (scope.alive && !raf) raf = requestAnimationFrame(loop)
  }
  const at = (e) => {
    const r = pin.getBoundingClientRect()
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) {
      hover = false
      return false
    }
    tx = (e.clientX - r.left - r.width / 2) / r.height
    ty = -(e.clientY - r.top - r.height / 2) / r.height
    hover = true
    return true
  }
  if (!still) {
    scope.on(window, 'pointermove', at, { passive: true })
    scope.on(
      window,
      'pointerdown',
      (e) => {
        if (at(e)) {
          cx = tx
          cy = ty
          ct = performance.now()
        }
      },
      { passive: true }
    )
    scope.on(
      window,
      'pointerup',
      (e) => {
        if (e.pointerType !== 'mouse') hover = false
      },
      { passive: true }
    )
    scope.on(
      window,
      'pointercancel',
      () => {
        hover = false
      },
      { passive: true }
    )
    scope.on(document.documentElement, 'pointerleave', () => {
      hover = false
    })
  }
  scope.on(cv, 'webglcontextlost', (e) => {
    e.preventDefault()
    ok = false
  })
  scope.on(cv, 'webglcontextrestored', () => {
    if (init() && build()) kick()
  })
  scope
    .observe(
      new IntersectionObserver((es) => {
        vis = es[0].isIntersecting
        if (vis) {
          if (!ok || Math.abs(pin.offsetWidth - W) > 1 || Math.abs(pin.offsetHeight - H) > 1)
            build()
          kick()
        }
      })
    )
    .observe(pin)
  let rt = 0
  scope
    .observe(
      new ResizeObserver(() => {
        clearTimeout(rt)
        rt = setTimeout(() => {
          if (scope.alive && build()) kick()
        }, 120)
      })
    )
    .observe(pin)
  scope.on(document, 'visibilitychange', () => {
    if (vis) kick()
  })
  scope.onDispose(() => {
    cancelAnimationFrame(raf)
    clearTimeout(rt)
    const lose = gl.getExtension('WEBGL_lose_context')
    if (lose) lose.loseContext()
  })
  return true
}
function startCanvas(cv, pin, scope, still, dive) {
  const ctx = cv.getContext('2d')
  if (!ctx) return
  let W = 0,
    H = 0,
    R = 1,
    R2 = 1,
    dpr = 1,
    layer = null,
    glow = null,
    vis = false,
    raf = 0,
    last = 0,
    seed = 7,
    sparks = [],
    stars = []
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /* y0 yüksekliğinden gelen akış çizgisinin x konumundaki yüksekliği (dairenin dışında tekdüze artar, ikiye bölerek çözülür) */
  const yAt = (x, y0) => {
    const a = Math.abs(y0),
      x2 = x * x
    let lo = x2 < R2 ? Math.sqrt(R2 - x2) : 0,
      hi = a + R
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2
      if (m * (1 - R2 / (x2 + m * m)) < a) lo = m
      else hi = m
    }
    return ((y0 < 0 ? -1 : 1) * (lo + hi)) / 2
  }
  function fade(g, w, h, mid) {
    const gr = g.createLinearGradient(0, -R, 0, R),
      v = Math.round(mid * 255),
      c = `rgb(${v},${v},${v})`
    gr.addColorStop(0, c)
    gr.addColorStop(0.3, '#fff')
    gr.addColorStop(0.7, '#fff')
    gr.addColorStop(1, c)
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = gr
    g.fillRect(-w / 2 - 60, -h / 2 - 60, w + 120, h + 120)
  }
  function build() {
    const r = pin.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    dpr = Math.min(devicePixelRatio || 1, 1.5)
    W = Math.round(r.width)
    H = Math.round(r.height)
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
    R = Math.min(H * 0.43, W * 0.7)
    R2 = R * R
    seed = 7
    const spread = H * 0.27,
      n = Math.round(Math.max(260, Math.min(640, W * 0.44)))
    layer = document.createElement('canvas')
    layer.width = cv.width
    layer.height = cv.height
    const g = layer.getContext('2d')
    g.fillStyle = '#000'
    g.fillRect(0, 0, layer.width, layer.height)
    g.setTransform(dpr, 0, 0, dpr, cv.width / 2, cv.height / 2)
    g.globalCompositeOperation = 'lighter'
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (let i = 0; i < n; i++) {
      const t = rnd(),
        y0 = (i % 2 ? -1 : 1) * (1.5 + Math.pow(t, 1.5) * spread),
        hot = rnd() < 0.18
      g.beginPath()
      for (let k = 0, x = -W / 2 - 8; x <= W / 2 + 8; k++, x += 5) {
        const y = yAt(x, y0)
        k ? g.lineTo(x, y) : g.moveTo(x, y)
      }
      g.strokeStyle = `rgba(${hot ? '236,251,246' : '194,234,224'},${(0.035 + 0.24 * Math.pow(1 - t, 1.6) * (0.5 + rnd() * 0.5)).toFixed(3)})`
      g.lineWidth = 0.5 + rnd() * (hot ? 1.6 : 1)
      g.stroke()
    }
    fade(g, W, H, W < 700 ? 0.8 : 0.26)
    const k = 1 / 8
    glow = document.createElement('canvas')
    glow.width = Math.ceil(W * k)
    glow.height = Math.ceil(H * k)
    const q = glow.getContext('2d')
    q.fillStyle = '#000'
    q.fillRect(0, 0, glow.width, glow.height)
    q.setTransform(k, 0, 0, k, glow.width / 2, glow.height / 2)
    q.globalCompositeOperation = 'lighter'
    for (let j = 1; j <= 16; j++) {
      const a = spread * Math.pow(j / 16, 1.35),
        al = 0.046
      q.beginPath()
      for (let x = -W / 2 - 40; x <= W / 2 + 40; x += 10) q.lineTo(x, yAt(x, a))
      for (let x = W / 2 + 40; x >= -W / 2 - 40; x -= 10) q.lineTo(x, yAt(x, -a))
      q.closePath()
      q.fillStyle = `rgba(150,218,200,${al})`
      q.fill()
    }
    fade(q, W, H, W < 700 ? 0.45 : 0.1)
    sparks = []
    for (let i = 0; i < Math.round(n / 10); i++)
      sparks.push({
        x: (rnd() - 0.5) * (W + 120),
        y0: (rnd() < 0.5 ? -1 : 1) * (2 + Math.pow(rnd(), 2.2) * spread * 0.8),
        v: 30 + rnd() * 90,
        len: 14 + rnd() * 46,
        w: 0.6 + rnd() * 1,
        a: 0.18 + rnd() * 0.42,
      })
    stars = []
    const m = Math.hypot(W, H) / 2
    for (let i = 0; i < 110; i++) {
      const a = rnd() * 6.2832
      stars.push({
        c: Math.cos(a),
        s: Math.sin(a),
        r: (0.16 + rnd() * 0.95) * m,
        l: 0.2 + rnd() * 0.8,
        w: 0.5 + rnd() * 0.7,
        a: 0.15 + rnd() * 0.5,
      })
    }
    return true
  }
  function frame(now) {
    if (!layer) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0)
    last = now
    const p = dive.z(),
      e = p * p * (3 - 2 * p),
      z = 1 + p * p * 6.5,
      light = (1 - clamp((p - 0.42) / 0.5)) * (still ? 1 : 0.92 + 0.08 * Math.sin(now / 1300))
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = '#090802'
    ctx.fillRect(0, 0, cv.width, cv.height)
    ctx.setTransform(dpr * z, 0, 0, dpr * z, cv.width / 2, cv.height / 2)
    if (light > 0.004) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = light
      ctx.drawImage(glow, -W / 2, -H / 2, W, H)
      ctx.drawImage(glow, -W / 2, -H / 2, W, H)
      ctx.drawImage(layer, -W / 2, -H / 2, W, H)
      if (!still) {
        ctx.lineCap = 'round'
        ctx.strokeStyle = '#eafaf5'
        for (const s of sparks) {
          s.x += s.v * dt * (1 + e * 3)
          if (s.x > W / 2 + 60) s.x = -W / 2 - 60
          const f = 0.3 + 0.7 * clamp(Math.abs(s.x) / (R * 1.3))
          ctx.globalAlpha = light * s.a * f
          ctx.lineWidth = s.w
          ctx.beginPath()
          ctx.moveTo(s.x - s.len, yAt(s.x - s.len, s.y0))
          ctx.lineTo(s.x, yAt(s.x, s.y0))
          ctx.stroke()
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    const hg = ctx.createRadialGradient(0, 0, R * 0.7, 0, 0, R * 1.32)
    hg.addColorStop(0, 'rgba(9,8,2,1)')
    hg.addColorStop(0.18, 'rgba(9,8,2,1)')
    hg.addColorStop(0.48, 'rgba(9,8,2,.84)')
    hg.addColorStop(0.74, 'rgba(9,8,2,.36)')
    hg.addColorStop(1, 'rgba(9,8,2,0)')
    ctx.fillStyle = hg
    ctx.beginPath()
    ctx.arc(0, 0, R * 1.32, 0, 6.2832)
    ctx.fill()
    if (p > 0.02) {
      ctx.setTransform(dpr, 0, 0, dpr, cv.width / 2, cv.height / 2)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#dcf5ee'
      const sa = clamp(p * 3) * (1 - clamp((p - 0.75) / 0.25) * 0.65)
      for (const s of stars) {
        const r1 = s.r * (0.5 + e * 2.6),
          r2 = r1 + 1.5 + s.l * e * 90
        ctx.globalAlpha = sa * s.a
        ctx.lineWidth = s.w
        ctx.beginPath()
        ctx.moveTo(s.c * r1, s.s * r1)
        ctx.lineTo(s.c * r2, s.s * r2)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
  }
  function loop(now) {
    raf = 0
    frame(now)
    if (scope.alive && vis && !still && !document.hidden) raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (scope.alive && !raf) raf = requestAnimationFrame(loop)
  }
  scope
    .observe(
      new IntersectionObserver((es) => {
        vis = es[0].isIntersecting
        if (vis) {
          if (!layer || Math.abs(pin.offsetWidth - W) > 1 || Math.abs(pin.offsetHeight - H) > 1)
            build()
          kick()
        }
      })
    )
    .observe(pin)
  let rt = 0
  scope
    .observe(
      new ResizeObserver(() => {
        clearTimeout(rt)
        rt = setTimeout(() => {
          if (scope.alive && build()) kick()
        }, 120)
      })
    )
    .observe(pin)
  scope.on(document, 'visibilitychange', () => {
    if (vis) kick()
  })
  scope.on(
    window,
    'scroll',
    () => {
      if (still && vis) kick()
    },
    { passive: true }
  )
  scope.onDispose(() => {
    cancelAnimationFrame(raf)
    clearTimeout(rt)
  })
}

/* Hero ışığını başlatır: önce WebGL, olmazsa 2B tuval. Tarayıcı ikisini de vermiyorsa hero düz zeminle kalır */
export function setupHeroLight(root, scope, { still, dive }) {
  const canvas = root.querySelector('#hole')
  if (!canvas || !('IntersectionObserver' in window) || !('ResizeObserver' in window)) return
  const pin = canvas.parentElement
  if (startWebgl(canvas, pin, scope, still, dive)) return
  let fallback = canvas
  if (canvas.dataset.gl) {
    /* webgl bağlamı alınmış bir tuval 2B bağlam vermez: temiz bir kopyayla değiştirilir */
    fallback = canvas.cloneNode(false)
    delete fallback.dataset.gl
    canvas.replaceWith(fallback)
  }
  startCanvas(fallback, pin, scope, still, dive)
}
