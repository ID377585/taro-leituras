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

test('as 3 telas publicas usam identidade Wix e scroll acessivel', () => {
  for (const page of pages) {
    const source = load(page)
    assert.match(source, /usePublicScrollEffects\(\)/, page)
    assert.match(source, /className="pf-site"/, page)
    assert.match(source, /PublicBrandHeader/, page)
    assert.match(source, /PublicBrandFooter/, page)
  }
})

test('animações respeitam movimento reduzido e fallback sem JS', () => {
  const css = load('src/styles/fernandez-public.css')
  const motion = load('src/components/PublicBrand.tsx')
  assert.match(css, /prefers-reduced-motion:reduce/)
  assert.match(css, /\.pf-motion-ready \[data-reveal\]/)
  assert.match(motion, /IntersectionObserver/)
  assert.match(motion, /MutationObserver/)
  assert.match(motion, /window\.matchMedia/)
  assert.match(motion, /requestAnimationFrame/)
})

test('a paleta publica usa verde e grafite Wix e nao altera a area interna', () => {
  const css = load('src/styles/fernandez-public.css')
  assert.match(css, /--pf-green:#3f7652/)
  assert.match(css, /--pf-ink:#2d3433/)
  assert.match(css, /\.pf-site/)
  assert.doesNotMatch(css, /(^|\n)\s*body\s*\{/)
})

test('as imagens Wix otimizadas existem localmente', () => {
  const images = [
    'patrick-portrait.jpg',
    'patrick-reading.jpg',
    'orchid.png',
    'orchid-wide.png',
    'tarot-symbol.png',
  ]
  for (const name of images) {
    const asset = path.join(root, 'public/branding/wix', name)
    const size = statSync(asset).size
    assert.ok(size > 2000 && size < 900000, name + ': tamanho fora do esperado')
  }
})
