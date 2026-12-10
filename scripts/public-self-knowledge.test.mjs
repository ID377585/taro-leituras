import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
test('self-knowledge section follows plans, uses verified PDF features and avoids false pricing promises',()=>{
 const p=readFileSync('src/pages/PublicLandingPage.tsx','utf8')
 const s=readFileSync('src/components/PublicSelfKnowledge.tsx','utf8')
 assert.match(p,/<PublicPlans\/>\s*<PublicSelfKnowledge\/>/)
 for(const term of ['Mapa astral','Numerologia','Horóscopo personalizado','Manual de Autoconhecimento','sem taxa adicional da plataforma','cortesia','dados informados','enviar para o cliente que você acabou de consultar'])assert.ok(s.includes(term),term)
 assert.match(s,/to="\/login"/)
 for(const f of ['star.svg','wheel.webp','moon.svg','sun.svg'])assert.ok(existsSync('public/branding/platform/resource-art/'+f))
 assert.doesNotMatch(s,/garant[ei].*clientes|previsão garantida/i)
})
