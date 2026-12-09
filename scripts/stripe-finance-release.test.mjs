import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('Live and sandbox accept genuine Stripe dispute identifiers without relaxing access',()=>{
 const s=read('supabase/migrations/20261209215540_stripe_dispute_identifier_compatibility.sql')
 assert.equal((s.match(/\^\(du\|dp\)_/g)||[]).length,2)
 assert.match(s,/cs_live_/);assert.match(s,/cs_test_/)
})
test('risk suspension is distinct from cancellation; restoration preserves original validity',()=>{
 const s=read('supabase/migrations/20261209215907_stripe_restore_risk_suspended_subscriptions.sql')
 assert.match(s,/risk_suspended/);assert.match(s,/s.current_period_end>now\(\)/)
 assert.match(s,/s.status='risk_suspended'/);assert.match(s,/other.created_at>s.created_at/)
})
test('emergency pause fails closed at reserve and checkout; existing webhooks remain independent',()=>{
 const sql=read('supabase/migrations/20261209220141_stripe_finance_monitor_and_emergency_pause.sql')
 assert.match(sql,/paused boolean not null default true/)
 assert.match(sql,/online payments paused/)
 assert.match(sql,/revoke all on public.stripe_payment_control from public,anon,authenticated/)
 const c=read('supabase/functions/stripe-plan-payments/index.ts')
 assert.match(c,/envReady&&!controlError&&control\?\.paused===false/)
 assert.ok(c.indexOf('if(!ready)')<c.indexOf('constructEventAsync'))
 assert.match(c,/if\(profile.role!=='admin'\)/)
 assert.match(c,/body.action==='pause'/)
 assert.match(c,/stripe_finance_health/)
 const panel=read('src/components/StripeFinanceHealth.tsx')
 for(const field of ['stale_pending','risk_review','inconsistent','restoration_review'])assert.ok(panel.includes(field))
})
