import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root=process.cwd()
const read = p => fs.readFileSync(path.join(root,p),'utf8')

test('A pagina publica e portal estao integrados sem abrir o painel profissional',()=>{
 const app=read('src/App.tsx')
 for(const route of ['/inicio','/reservar','/consulente','/consultas']) assert.ok(app.includes('path="'+route+'"'),route)
 assert.match(app,/profile\?\.role === 'client'/)
 assert.match(app,/Protected><Layout/)
})
test('Autocadastro nunca obtem papel admin ou tarologista por user_metadata',()=>{
 const sql=read('supabase/migrations/20261207015500_consultation_portal_and_roles.sql')
 assert.match(sql,/values \(new\.id,[\s\S]*'client', true\)/)
 assert.doesNotMatch(sql,/raw_user_meta_data->>'role'/)
 assert.match(sql,/drop policy if exists profiles_insert_admin/)
 assert.match(sql,/client_user_id=\(select auth\.uid\(\)\)/)
})
test('Horario tem verificacao de conflito e pagamento eh apenas no servidor',()=>{
 const sql=read('supabase/migrations/20261207015500_consultation_portal_and_roles.sql')
 assert.match(sql,/consultation_one_active_booking_per_slot/)
 assert.match(sql,/consultation_slot_guard/)
 assert.match(sql,/consultation_set_booking_price/)
 assert.match(sql,/Pagamento deve ser atualizado pelo servidor/)
})
test('Pagamento so pode ser Kratelis em ambiente de teste',()=>{
 const checkout=read('supabase/functions/consultation-checkout/index.ts')
 const webhook=read('supabase/functions/consultation-stripe-webhook/index.ts')
 assert.match(checkout,/acct_1UNtlEFU4BSKWwYf/)
 assert.match(webhook,/acct_1UNtlEFU4BSKWwYf/)
 assert.match(checkout,/sk_test_/)
 assert.match(webhook,/event\.livemode !== false/)
 assert.match(webhook,/validStripeSignature/)
 assert.doesNotMatch(checkout,/Grupo Provisio Distribuidora/i)
})
