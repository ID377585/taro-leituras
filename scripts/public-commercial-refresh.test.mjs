import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const read=p=>readFileSync(p,'utf8')
test('public professional directory selects only display fields, preserving owner details',()=>{
 const c=read('src/components/ProfessionalDirectory.tsx')
 assert.match(c,/directoryFields='owner_id,display_name,bio,photo_data,published,social_links'/)
 assert.match(c,/from\('public_tarologist_directory'\).select\(directoryFields\)/)
 const publicPart=c.slice(c.indexOf('export function ProfessionalDirectory'))
 assert.doesNotMatch(publicPart,/phone[123]|public_email/)
 assert.match(c,/from\('professional_public_profiles'\).select\(cardFields\)/)
})
test('quarterly recommendation derives savings from current prices and all plans share resources',async()=>{
 const s=read('src/components/PlanFeatures.tsx')
 const source=s.slice(s.indexOf('export function planEconomics'))
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 const {planEconomics}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
 assert.equal(planEconomics(27400,3,12000).savings,8600)
 assert.equal(planEconomics(120000,12,12000).savings,24000)
 assert.equal(planEconomics(27400,3,12000).monthly,27400/3)
 assert.equal(planEconomics(27400,3,undefined).savings,0)
 assert.equal(planEconomics(27400,3,8000).savings,0)
 const p=read('src/components/PublicPlans.tsx')
 assert.match(p,/recommended=p.period_months===3/)
 assert.match(p,/<PlanFeatureList months=\{p.period_months\}\/>/)
 assert.match(p,/sem renovação automática/)
 assert.match(p,/bestValue/)
})
test('testimonials only show approved rows with accessible loop, pause and single-review fallback',()=>{
 const c=read('src/components/PlatformTestimonials.tsx'),css=read('src/theme.css')
 assert.match(c,/eq\('approved',true\)/)
 assert.match(c,/moving=reviews.length>1/)
 assert.match(c,/pf-review-copy" aria-hidden="true"/)
 assert.match(c,/Pausar movimento/)
 assert.match(css,/translateX\(-50%\)/)
 assert.match(css,/prefers-reduced-motion:reduce/)
 assert.match(css,/pf-review-paused .pf-review-track\{animation:none/)
})
