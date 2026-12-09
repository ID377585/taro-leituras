import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('catalog pricing is environment-scoped and taxes remain disabled in checkout',()=>{
 for(const [fn,env] of [['stripe-plan-payments','live'],['stripe-plan-sandbox','sandbox']]){
  const c=read('supabase/functions/'+fn+'/index.ts')
  assert.ok(c.includes(".eq('environment','"+env+"').eq('plan_id',order.plan_id).eq('amount_cents',order.amount_cents)"))
  assert.match(c,/price:catalog.price_id/)
  assert.match(c,/automatic_tax:\{enabled:false\}/)
  assert.match(c,/session.amount_total!==order.amount_cents/)
  assert.doesNotMatch(c,/price_data:/)
 }
})
test('catalog writes require a live admin, preserve price history, and pin accounts and product namespace',()=>{
 const c=read('supabase/functions/stripe-plan-catalog/index.ts')
 assert.ok(c.indexOf('auth.getUser')<c.indexOf('stripe_catalog_claim'))
 assert.match(c,/!profile\?\.active\|\|profile.role!=='admin'/)
 assert.match(c,/liveAccount.id!==account\|\|testAccount.id!==/)
 assert.match(c,/prod_taro_leituras_\(mensal\|trimestral\|anual\)/)
 assert.match(c,/price.type!=='one_time'/)
 assert.match(c,/price.unit_amount!==amount/)
 assert.match(c,/stripe_catalog_commit/)
 assert.match(c,/idempotencyKey:lookup/)
 assert.doesNotMatch(c,/checkout.sessions.create|refunds.create|subscriptions.create/)
 const sql=read('supabase/migrations/20261209223925_stripe_permanent_catalog_links.sql')
 assert.match(sql,/primary key\(environment,plan_id,amount_cents\)/)
 assert.match(sql,/revoke insert,update,delete on public.plans from anon,authenticated/)
 assert.match(sql,/stripe_catalog_sync_locks/)
 assert.match(sql,/enable row level security/)
 const ui=read('src/pages/PlansPage.tsx')
 assert.match(ui,/invoke\('stripe-plan-catalog',\{body:\{action:'catalog_save'/)
 assert.doesNotMatch(ui,/from\('plans'\).update/)
})
