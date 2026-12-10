import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('six public landing corrections use local imagery and natural plan spacing',()=>{
 const page=read('src/pages/PublicLandingPage.tsx'),knowledge=read('src/components/PublicSelfKnowledge.tsx'),plans=read('src/components/PublicPlans.tsx'),css=read('src/styles/public-mystic.css')
 assert.match(knowledge,/enviar para o cliente que você acabou de consultar/)
 assert.doesNotMatch(knowledge,/não previsões científicas|A definição do preço da consulta/)
 assert.match(page,/professional-reading\.webp/)
 assert.match(page,/whatsapp-blocked\.webp/)
 assert.match(page,/pf-cta-system-deck/)
 for(const f of ['branding/platform/professional-reading.webp','branding/platform/whatsapp-blocked.webp','cards/a-lua.webp','cards/o-mago.webp','cards/o-sol.webp'])assert.ok(existsSync('public/'+f),f)
 assert.match(plans,/<div className="pf-plan-description">/)
 assert.match(css,/pf-plan-includes\{margin-top:18px/)
})
