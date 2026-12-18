import { createScope, prefersReducedMotion } from './env.js'
import { setupGlassWord } from './glassWord.js'
import { setupHeadlineRotator, setupHeadlines } from './headline.js'
import { setupHeroLight } from './heroLight.js'
import { setupIdleZones } from './idle.js'
import { setupNightScene } from './nightScene.js'
import { setupReveal } from './reveal.js'
import { setupScroll } from './scroll.js'
import { setupShieldArt } from './shieldArt.js'
import { setupStageTilt } from './stageTilt.js'

// Tanıtım sayfasının hareket katmanını kurar; dönen işlev her şeyi kapatır.
// Sıra önemlidir: başlıklar önce bölünür ki .rv alanlar gözlemciye girsin, dalış durumu
// başlık döngüsünden ve hero ışığından önce kurulur.
// Azaltılmış hareket tercihinde yalnız durağan çizimler ve içeriği görünür kılan adımlar çalışır.
export function setupLandingMotion(root) {
  const scope = createScope()
  const still = prefersReducedMotion()

  if (!still) setupHeadlines(root)
  setupShieldArt(root)
  const dive = setupScroll(root, scope, still)
  if (!still) {
    setupHeadlineRotator(root, scope, dive)
    setupStageTilt(root, scope)
  }
  setupReveal(root, scope, still)
  setupHeroLight(root, scope, { still, dive })
  setupGlassWord(root, scope)
  setupNightScene(root, scope, still)
  if (!still) setupIdleZones(root, scope)

  return () => scope.dispose()
}
