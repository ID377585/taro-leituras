import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('inactive accounts cannot rely on permissive owner policies',()=>{
 const sql=read('supabase/migrations/20261208131237_security_active_account_guardrails.sql')
 for(const table of ['sessions','clients','session_cards','session_photos','client_photos','nfc_readers','nfc_tag_bindings','nfc_scan_events','nfc_kits','nfc_kit_cards','nfc_kit_events','scheduled_posts','consultation_bookings','consultation_date_requests','consultation_feedback','consultation_booking_events','subscriptions'])assert.ok(sql.includes('on public.'+table+' as restrictive for all to authenticated'))
 assert.match(sql,/p\.active and p\.role in \('admin','tarologist'\)/)
 assert.match(sql,/ALTER FUNCTION public.is_admin\(\) SET search_path TO ''/)
})
test('guest access checks active professional on the server',()=>{
 const sql=read('supabase/migrations/20261208131358_security_guest_active_professional.sql')
 assert.match(sql,/p.active is distinct from true/)
 assert.match(sql,/revoke execute on function public.get_guest_session/)
})
test('security center is admin only and never selects audit metadata or target identifiers',()=>{
 const page=read('src/pages/SecurityAdminPage.tsx')
 assert.match(read('src/App.tsx'),/path="\/seguranca" element=\{<AdminOnly>/)
 assert.match(page,/select\('id,actor_role,event_type,target_table,created_at'\)/)
 assert.match(page,/profile.role!=='admin'/)
 assert.match(read('src/auth/AuthContext.tsx'),/profile\?\.id===session\?\.user\.id/)
})
