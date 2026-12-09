import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('risk events require a verified Stripe webhook and original checkout session',()=>{
 for(const [path,fn,meta] of [['stripe-plan-payments','apply_stripe_plan_risk','taro_order_id'],['stripe-plan-sandbox','apply_stripe_sandbox_risk','taro_sandbox_order_id']]){
  const c=readFileSync('supabase/functions/'+path+'/index.ts','utf8')
  assert.ok(c.indexOf('constructEventAsync')<c.indexOf('const riskKind'))
  assert.match(c,/refund.created/)
  assert.match(c,/refund.updated/)
  assert.match(c,/refund.failed/)
  assert.match(c,/charge.dispute.closed/)
  assert.match(c,/checkout.sessions.list\(\{payment_intent:intent/)
  assert.match(c,/merchant.id!==account/)
  assert.match(c,/session.client_reference_id!==orderId/)
  assert.ok(c.includes(fn))
  assert.ok(c.includes(meta))
  assert.doesNotMatch(c,/refunds.create\(/)
 }
 const ui=readFileSync('src/components/StripeSandboxPanel.tsx','utf8')
 assert.match(ui,/risk_hold/)
 assert.match(ui,/refunded_cents/)
 assert.match(ui,/Revisão administrativa/)
})
