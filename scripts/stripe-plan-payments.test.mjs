import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('checkout is authenticated, bound to server pricing and Kratelis, and gated by secrets',()=>{
 const c=readFileSync('supabase/functions/stripe-plan-payments/index.ts','utf8')
 assert.match(c,/STRIPE_KRATELIS_ENABLED.*===\s*'true'/)
 assert.match(c,/auth.getUser/)
 assert.match(c,/profile.role!=='tarologist'/)
 assert.match(c,/merchant.id!==account/)
 assert.match(c,/unit_amount:order.amount_cents/)
 assert.match(c,/idempotencyKey:'taro-plan-'\+order.id/)
 assert.doesNotMatch(c,/payment_method_types/)
 assert.match(c,/constructEventAsync/)
 assert.match(c,/checkout.session.async_payment_succeeded/)
 assert.match(c,/checkout.session.async_payment_failed/)
 assert.match(c,/session.payment_status==='paid'/)
 assert.match(c,/apply_stripe_plan_result/)
 const ui=readFileSync('src/pages/PlansPage.tsx','utf8')
 assert.match(ui,/data\?\.enabled===true/)
 assert.match(ui,/target.hostname!=='checkout.stripe.com'/)
 assert.match(ui,/liberação depende da confirmação pelo Stripe/)
 assert.doesNotMatch(ui,/STRIPE_KRATELIS_SECRET_KEY/)
})
