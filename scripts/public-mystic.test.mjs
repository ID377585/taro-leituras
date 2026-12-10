import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('mystic landing retains all functional sections, adds independence immediately after trust and uses 25 different local tarot illustrations',()=>{
 const p=read('src/pages/PublicLandingPage.tsx'),a=read('src/components/PublicTarotArtwork.tsx'),d=read('src/components/TarotFeatureDeck.tsx'),css=read('src/styles/public-mystic.css')
 const ids=[...a.match(/featureArcana = \[([\s\S]*?)\] as const/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
 assert.equal(new Set(ids).size,25)
 for(const id of ids)assert.ok(existsSync('public/cards/'+id+'.webp'),id)
 assert.ok(p.indexOf('Privacidade entre profissional e consulente')<p.indexOf('Chega de perder contato'))
 assert.ok(p.indexOf('Chega de perder contato')<p.indexOf('RECURSOS DA PLATAFORMA'))
 for(const tag of ['<PublicPlans/>','<ProfessionalDirectory/>','<PlatformTestimonials/>','<PublicBrandFooter/>','<TarotHeroArt/>'])assert.ok(p.includes(tag))
 assert.match(d,/ArcanaArt index=\{index\}/)
 assert.match(css,/resource-art\/velvet-table\.webp/)
 assert.ok(existsSync('public/branding/platform/tarot-table.svg'))
 assert.doesNotMatch(p,/sem risco de banimento|gratuitamente/)
 assert.match(css,/prefers-reduced-motion:reduce/)
})

test('resource deck uses independent artwork and realistic table without operational card images',()=>{
 const source=read('src/components/ResourceArcanaArt.tsx'),deck=read('src/components/TarotFeatureDeck.tsx'),css=read('src/styles/public-mystic.css')
 const names=[...source.match(/resourceArtwork = \[([\s\S]*?)\] as const/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
 assert.equal(new Set(names).size,25)
 assert.ok(names.every(name=>name.endsWith('.webp')), 'Every resource must use a finished arcana illustration, not a vector icon')
 assert.equal(names.filter(name=>name.endsWith('-arcana.webp')).length,25)
 for(const name of names)assert.ok(existsSync('public/branding/platform/resource-art/'+name),name)
 assert.match(deck,/ResourceArcanaArt index=\{index\}/)
 assert.doesNotMatch(deck,/from '.\/PublicTarotArtwork'/)
 assert.doesNotMatch(source,/['"]\/cards\//)
 for(const name of ['velvet-table.webp','velvet-table-mobile.webp','card-frame.svg'])assert.ok(existsSync('public/branding/platform/resource-art/'+name))
 assert.match(css,/velvet-table-mobile\.webp/)
})

test('mobile independence panel uses a single column and a bounded undistorted phone image',()=>{
 const css=read('src/styles/public-mystic.css')
 const mobile=css.slice(css.lastIndexOf('@media(max-width:760px)'))
 assert.match(mobile,/grid-template-columns:minmax\(0,1fr\)/)
 assert.match(mobile,/max-width:220px;height:auto;max-height:220px;aspect-ratio:1\/1;object-fit:contain/)
})

test('homepage tarot artwork precedes the hero text on mobile only',()=>{
 const css=read('src/styles/public-mystic.css')
 assert.ok(css.includes('@media(max-width:760px){.pf-mystic-home .pf-hero-grid{grid-template-columns:1fr;gap:10px}.pf-mystic-home .pf-hero-grid>.pf-mystic-hero-art{grid-row:1;grid-column:1}.pf-mystic-home .pf-hero-grid>.pf-hero-copy{grid-row:2;grid-column:1}'))
 const page=read('src/pages/PublicLandingPage.tsx')
 assert.ok(page.indexOf('className="pf-hero-copy"')<page.indexOf('<TarotHeroArt/>'))
})
