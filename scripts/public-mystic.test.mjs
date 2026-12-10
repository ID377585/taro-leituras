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
 assert.match(css,/tarot-table\.svg/)
 assert.ok(existsSync('public/branding/platform/tarot-table.svg'))
 assert.doesNotMatch(p,/sem risco de banimento|gratuitamente/)
 assert.match(css,/prefers-reduced-motion:reduce/)
})
