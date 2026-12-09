import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('sandbox is isolated from live checkout, live keys and actual subscriptions',()=>{
 const c=readFileSync('supabase/functions/stripe-plan-sandbox/index.ts','utf8')
 const live=readFileSync('supabase/functions/stripe-plan-payments/index.ts','utf8')
 assert.match(c,/acct_1UkqzkFM73GbDqM6/)
 assert.match(c,/rk_test_/)
 assert.match(c,/profile.role!=='admin'/)
 assert.match(c,/if\(event.livemode/)
 assert.match(c,/if\(session.livemode/)
 assert.match(c,/constructEventAsync/)
 assert.match(c,/apply_stripe_sandbox_result/)
 assert.match(c,/reserve_stripe_sandbox_order/)
 assert.doesNotMatch(c,/rk_live_|STRIPE_KRATELIS_|apply_stripe_plan_result|reserve_stripe_plan_order|from\('subscriptions'\)/)
 assert.doesNotMatch(live,/stripe_sandbox_orders|STRIPE_SANDBOX_/)
 const page=readFileSync('src/pages/PlansPage.tsx','utf8')
 assert.match(page,/isAdmin && profile\?\.active && <StripeSandboxPanel/)
 const panel=readFileSync('src/components/StripeSandboxPanel.tsx','utf8')
 assert.match(panel,/cs_test_/)
 assert.match(panel,/simulated_period_end/)
})
