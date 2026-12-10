import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const read=p=>readFileSync(p,'utf8')
const moduleFrom=async source=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'))
test('all 25 resources preserved with alternating scroll poses and accessible static list',async()=>{
 const page=read('src/pages/PublicLandingPage.tsx'),deck=read('src/components/TarotFeatureDeck.tsx')
 assert.equal(JSON.parse(page.match(/const features = (\[[\s\S]*?\n\])/)[1]).length,25)
 assert.match(page,/<TarotFeatureDeck features=\{features\}\/>/)
 const {featureCardPose}=await moduleFrom(deck.slice(deck.indexOf('const clamp='),deck.indexOf('export default function')))
 assert.ok(featureCardPose(0,.2).x<0)
 assert.ok(featureCardPose(1,1.2).x>0)
 assert.equal(featureCardPose(2,2.8).x,0)
 assert.equal(featureCardPose(24,25).visible,true)
 assert.equal(featureCardPose(20,25).visible,false)
 assert.match(deck,/prefers-reduced-motion/)
 assert.match(deck,/Ver todos os recursos/)
 assert.match(read('src/theme.css'),/pf-deck-sticky\{position:sticky/)
})
test('plan presentations differ, annual comprehensive and NFC omitted without false entitlement restrictions',async()=>{
 const s=read('src/components/PlanFeatures.tsx'),p=read('src/components/PublicPlans.tsx')
 const {planPresentation}=await moduleFrom(s.slice(0,s.indexOf('export function PlanFeatureList')))
 assert.equal(planPresentation(1).features.length,5)
 assert.equal(planPresentation(3).features.length,6)
 assert.equal(planPresentation(12).features.length,10)
 assert.notDeepEqual(planPresentation(1).features,planPresentation(3).features)
 assert.doesNotMatch(s+p,/NFC|dados de nascimento informados/)
 assert.match(p,/mesmo acesso profissional/)
 assert.match(p,/Completo/)
})
