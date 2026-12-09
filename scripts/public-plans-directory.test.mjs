import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('public pricing follows professional introduction and reads only active plans',()=>{
 const page=readFileSync('src/pages/PublicLandingPage.tsx','utf8')
 const plans=readFileSync('src/components/PublicPlans.tsx','utf8')
 assert.ok(page.indexOf('FEITA PARA DIFERENTES PROFISSIONAIS')<page.indexOf('<PublicPlans/>'))
 assert.ok(page.indexOf('<PublicPlans/>')<page.indexOf('RECURSOS DA PLATAFORMA'))
 assert.match(plans,/from\('plans'\).select\('id,name,description,price_cents,period_months'\).eq\('active',true\)/)
 assert.match(plans,/money\(p.price_cents\)/)
 assert.doesNotMatch(plans,/subscriptions|Como proprietário/)
})
test('directory uses filtered view while private owner profile retrieval is preserved',()=>{
 const directory=readFileSync('src/components/ProfessionalDirectory.tsx','utf8')
 assert.match(directory,/from\('public_tarologist_directory'\)/)
 assert.match(directory,/from\('professional_public_profiles'\).select\(cardFields\).eq\('owner_id',id\)/)
 assert.doesNotMatch(directory,/Perfis profissionais ativos que autorizaram/)
})
