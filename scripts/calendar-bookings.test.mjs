import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const read = name => readFileSync(path.join(process.cwd(), name), 'utf8')

test('O calendario tem navegacao mensal, dias acessiveis e prazo limitado', () => {
  const cal = read('src/components/ConsultationMonthCalendar.tsx')
  assert.match(cal,/Próximo mês/)
  assert.match(cal,/Mês anterior/)
  assert.match(cal,/aria-pressed=\{selectedDay === day.key\}/)
  assert.match(cal,/setUTCDate\(date.getUTCDate\(\) \+ 180\)/)
  assert.match(cal,/America\/Sao_Paulo/)
  assert.match(cal,/publishedDays.has\(day.key\)/)
})

test('Pode propor dia e horario mesmo sem slots publicados', () => {
  const booking = read('src/pages/BookingPage.tsx')
  assert.match(booking,/ConsultationMonthCalendar/)
  assert.match(booking,/consultation_date_requests/)
  assert.match(booking,/setRequestMode\(!hasPublished\)/)
  assert.match(booking,/step=\{1800\}/)
  assert.match(booking,/solicitação será analisada|solicitação será analisada antes da confirmação/i)
  assert.match(booking,/\.eq\('is_bookable',\s*true\)/)
  assert.doesNotMatch(booking,/Novos horários serão publicados em breve/)
})

test('Um profissional pode aprovar pedido e vincular reserva sem service role no navegador',()=>{
  const admin=read('src/pages/ConsultationsAdminPage.tsx')
  assert.match(admin,/confirm_calendar_request/)
  assert.match(admin,/Datas e horários sugeridos/)
  assert.match(admin,/\.update\(\{status:'declined'\}\)/)
  assert.match(admin,/consultation_date_requests/)
  assert.doesNotMatch(admin,/SUPABASE_SERVICE_ROLE_KEY/)
})

test('O consulente acompanha sua solicitacao e pode cancelar enquanto pendente',()=>{
  const portal=read('src/pages/ClientPortalPage.tsx')
  assert.match(portal,/visibleDateRequests/)
  assert.match(portal,/consultation_date_requests/)
  assert.match(portal,/Aguardando confirmação/)
  assert.match(portal,/Cancelar solicitação/)
  assert.match(portal,/postgres_changes/)
})

test('Banco protege RLS, limite anti-spam e nao anuncia horarios ocupados',()=>{
  const sql=read('supabase/migrations/20261207091000_calendar_client_requests.sql')
  assert.match(sql,/enable row level security/)
  assert.match(sql,/client_user_id = \(select auth.uid\(\)\)/)
  assert.match(sql,/Limite de 3 solicitacoes pendentes/)
  assert.match(sql,/security invoker/)
  assert.match(sql,/revoke all on function public.confirm_calendar_request/)
  assert.match(sql,/consultation_sync_slot_bookability/)
  assert.match(sql,/is_bookable/)
  assert.match(sql,/not exists \([\s\S]*?consultation_bookings/)
})
