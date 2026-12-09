import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root=process.cwd()
const read=p=>fs.readFileSync(path.join(root,p),'utf8')

test('portal registra timeline e oferece cancelamento controlado',()=>{
 const page=read('src/pages/ClientPortalPage.tsx')
 assert.match(page,/consultation_booking_events/)
 assert.match(page,/Cancelar consulta/)
 assert.match(page,/2\*60\*60\*1000/)
})

test('painel profissional inclui confirmacao, conclusao e resumo',()=>{
 const page=read('src/pages/ConsultationsAdminPage.tsx')
 assert.match(page,/Solicitações do site/)
 assert.match(page,/Gerenciar reservas do site/)
 assert.match(page,/Copiar confirmação/)
 assert.match(page,/updateStatus\(b,'completed'\)/)
})

test('WebRTC solicita renegociacao e reinicio de ICE',()=>{
 const rtc=read('src/services/webrtc.ts')
 assert.match(rtc,/restart-request/)
 assert.match(rtc,/createOffer\(\{ iceRestart: true \}\)/)
 assert.match(rtc,/state === 'failed' \|\| state === 'disconnected'/)
})

test('cancelamento e timeline sao protegidos no banco',()=>{
 const sql=read('supabase/migrations/20261207023500_booking_timeline_and_cancellation.sql')
 assert.match(sql,/consultation_bookings_client_cancel/)
 assert.match(sql,/starts_at > now\(\)\+interval '2 hours'/)
 assert.match(sql,/consultation_log_event/)
 assert.match(sql,/revoke all on function private\.consultation_log_event/)
})
