import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const load = p => readFileSync(path.join(root, p), 'utf8')
const pages = [
  'src/pages/PublicLandingPage.tsx',
  'src/pages/BookingPage.tsx',
  'src/pages/ClientPortalPage.tsx',
]

test('as 3 telas publicas usam identidade da plataforma e scroll acessivel', () => {
  for (const page of pages) {
    const source = load(page)
    assert.match(source, /usePublicScrollEffects\(\)/, page)
    assert.match(source, /className="pf-site(?: pf-mystic-home(?: pf-mystic-client(?: pf-mystic-booking)?)?)?"/, page)
    assert.match(source, /PublicBrandHeader/, page)
    assert.match(source, /PublicBrandFooter/, page)
  }
})

test('animações respeitam movimento reduzido e fallback sem JS', () => {
  const css = load('src/styles/platform-public.css')
  const motion = load('src/components/PublicBrand.tsx')
  assert.match(css, /prefers-reduced-motion:reduce/)
  assert.match(css, /\.pf-motion-ready \[data-reveal\]/)
  assert.match(motion, /IntersectionObserver/)
  assert.match(motion, /MutationObserver/)
  assert.match(motion, /window\.matchMedia/)
  assert.match(motion, /requestAnimationFrame/)
})

test('a paleta publica usa a identidade atual e nao altera a area interna', () => {
  const css = load('src/styles/platform-public.css')
  assert.match(css, /--pf-green:#5b4774/)
  assert.match(css, /--pf-ink:#2d2933/)
  assert.match(css, /\.pf-site/)
  assert.doesNotMatch(css, /(^|\n)\s*body\s*\{/)
})

test('as imagens declaradas na identidade da plataforma existem localmente', () => {
  const brand = load('src/components/PublicBrand.tsx')
  const assets = brand.match(/export const brandAssets = \{([\s\S]*?)\}/)?.[1] ?? ''
  const images = [...assets.matchAll(/'([^']+\.(?:jpg|png|webp))'/g)].map(m => m[1])
  assert.equal(images.length, 3)
  for (const name of images) {
    assert.match(name, /^\/(?:backgrounds|branding\/platform)\//)
    const asset = path.join(root, 'public', name.slice(1))
    const size = statSync(asset).size
    assert.ok(size > 2000 && size < 10000000, name + ': tamanho fora do esperado')
  }
})
