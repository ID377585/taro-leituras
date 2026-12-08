import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = p => readFileSync(p,'utf8')

test('catalogo profissional carrega preco e duracao ate o agendamento',()=>{
 const types=read('src/types.ts')
 const admin=read('src/pages/ReadingTypesAdminPage.tsx')
 const booking=read('src/pages/BookingPage.tsx')
 assert.match(types,/duration_minutes: number/)
 assert.match(types,/price_cents: number/)
 assert.match(admin,/Preço em R\$/)
 assert.match(admin,/Duração em minutos/)
 assert.match(booking,/reading_type_id/)
 assert.match(booking,/client_question/)
 assert.match(booking,/client_context/)
})

test('confirmacao prepara cliente e sala automaticamente no banco',()=>{
 const sql=read('supabase/migrations/20261207101500_professional_consultation_flow.sql')
 assert.match(sql,/consultation_prepare_confirmed_booking/)
 assert.match(sql,/insert into public\.clients/)
 assert.match(sql,/insert into public\.sessions/)
 assert.match(sql,/status='scheduled'/)
 assert.match(sql,/get_client_booking_room/)
})

test('gravacao exige consentimento explicito do consulente',()=>{
 const sql=read('supabase/migrations/20261207101500_professional_consultation_flow.sql')
 const host=read('src/pages/HostRoomPage.tsx')
 const portal=read('src/pages/ClientPortalPage.tsx')
 assert.match(sql,/set_recording_consent/)
 assert.match(host,/recordingAllowed/)
 assert.match(host,/Aguardando autorização do consulente/)
 assert.match(portal,/Autorizar gravação/)
 assert.match(portal,/Revogar gravação/)
})

test('resumo compartilhado nao mistura notas privadas',()=>{
 const detail=read('src/pages/SessionDetailPage.tsx')
 const portal=read('src/pages/ClientPortalPage.tsx')
 assert.match(detail,/Resumo para o consulente/)
 assert.match(detail,/shared_summary/)
 assert.match(portal,/Resumo compartilhado pelo profissional/)
 assert.doesNotMatch(portal,/internal_notes/)
})

test('cliente pode avaliar consulta concluida com consentimento de depoimento separado',()=>{
 const sql=read('supabase/migrations/20261207101500_professional_consultation_flow.sql')
 const portal=read('src/pages/ClientPortalPage.tsx')
 assert.match(sql,/create table if not exists public\.consultation_feedback/)
 assert.match(sql,/testimonial_consent/)
 assert.match(sql,/b\.status='completed'/)
 assert.match(portal,/Enviar avaliação/)
 assert.match(portal,/depoimento público/)
})

test('sala agendada tem janela de entrada e status scheduled',()=>{
 const types=read('src/types.ts')
 const guest=read('src/pages/GuestRoomPage.tsx')
 const sql=read('supabase/migrations/20261207101500_professional_consultation_flow.sql')
 assert.match(types,/'scheduled' \| 'live'/)
 assert.match(sql,/interval '30 minutes'/)
 assert.match(guest,/sala libera automaticamente 30 minutos antes/)
 assert.match(guest,/getTime\(\) - 30 \* 60 \* 1000/)
})

test('guest access uses a server gateway and retains token checks and rate limits',()=>{
 const guest=read('src/pages/GuestRoomPage.tsx')
 const edge=read('supabase/functions/guest-access/index.ts')
 const config=read('supabase/config.toml')
 assert.match(guest,/functions\.invoke\('guest-access'/)
 assert.doesNotMatch(guest,/rpc\('get_guest_session'/)
 assert.match(guest,/setStage\('unavailable'\)/)
 assert.match(guest,/Tentar novamente/)
 assert.match(edge,/security_guest_rate_consume_internal/)
 assert.match(edge,/if \(!limit.allowed\)/)
 assert.match(edge,/get_guest_session/)
 assert.match(edge,/p_token:token/)
 assert.match(edge,/Cache-Control': 'no-store'/)
 assert.match(config,/\[functions.guest-access\]\nverify_jwt = false/)
})
