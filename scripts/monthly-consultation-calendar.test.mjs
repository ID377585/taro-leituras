import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/consultationCalendar.ts','utf8')
const lib=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'))
test('monthly grid handles leap year and month boundaries',()=>{
 const grid=lib.monthGrid('2026-12')
 assert.equal(grid.length,35)
 assert.equal(grid[0],null);assert.equal(grid[1],null);assert.equal(grid[2],'2026-12-01')
 assert.equal(grid.filter(Boolean).length,31)
 assert.equal(lib.monthGrid('2028-02').filter(Boolean).length,29)
 assert.equal(lib.shiftMonth('2026-12',1),'2027-01')
 assert.equal(lib.shiftMonth('2027-01',-1),'2026-12')
})
test('calendar uses Brasilia date and interval overlap',()=>{
 assert.equal(lib.localInstant('2026-12-12','13:00').toISOString(),'2026-12-12T16:00:00.000Z')
 assert.equal(lib.dayKey('2026-12-13T02:30:00Z'),'2026-12-12')
 assert.equal(lib.overlaps(0,45,30,75),true)
 assert.equal(lib.overlaps(0,45,45,90),false)
 assert.equal(lib.timeOptions.length,96)
 assert.equal(lib.separated(0,45*60000,90*60000,135*60000),true)
 assert.equal(lib.separated(0,45*60000,89*60000,134*60000),false)
})
test('agenda deduplicates converted requests and linked sessions',()=>{
 const item={starts_at:'2026-12-12T16:00:00Z',name:'QA',modality:'Tarô',status:'confirmed'}
 const events=lib.mergeAgenda([{...item,id:'b',session_id:'s'}],[{...item,id:'r',status:'requested',booking_id:'b'},{...item,id:'r2',status:'requested'}],[{...item,id:'s',booking_id:'b'},{...item,id:'s2',status:'canceled'}])
 assert.deepEqual(events.map(e=>e.id),['b','r2'])
})
test('WhatsApp proposal never implies an unconfirmed consultation',()=>{
 const text=lib.proposalMessage('2026-12-12','13:00','Tarô',45,'R$ 100,00',false)
 assert.match(text,/13:00/);assert.match(text,/45 min/);assert.match(text,/sujeito à disponibilidade e confirmação/)
})
test('month navigation, owned data and daily dialog wired in agenda',()=>{
 const c=readFileSync('src/components/ConsultationCalendar.tsx','utf8')
 assert.match(c,/eq\('practitioner_id',owner\)/)
 assert.match(c,/eq\('created_by',owner\)/)
 assert.match(c,/createPortal/)
 assert.match(c,/scrollBy/)
 assert.match(c,/readOnly/)
 assert.match(readFileSync('src/pages/ConsultationsAdminPage.tsx','utf8'),/<ConsultationCalendar/)
})

test('direct appointment message includes only the private Guest invitation',()=>{
 const session={id:'123e4567-e12b-12d1-a456-426655440000',guest_token:'a'.repeat(32),room_code:'TEST',client_name:'QA',reading_type_name:'Tarô',duration_minutes:45,price_cents:18000}
 const m=lib.directConsultationMessage('2026-12-12','16:00',session,'RECEBEDOR TESTE')
 assert.match(m,/^Olá\. Agendei o horário para a consulta de Tarô \(Vídeo chamada\)\./)
 assert.ok(m.includes('Segue o Link de acesso para a sua Consulta: '+lib.guestInvite(session)))
 assert.doesNotMatch(m,/\/reservar/)
 assert.throws(()=>lib.guestInvite({...session,guest_token:'invalid'}))
 for(const path of ['src/pages/DashboardPage.tsx','src/pages/HistoryPage.tsx','src/pages/SessionDetailPage.tsx'])assert.match(readFileSync(path,'utf8'),/<CopyGuestInvite/)
 assert.match(readFileSync('src/pages/NewReadingPage.tsx','utf8'),/create_reading_with_schedule/)
})

test('agenda is a calendar and new reading owns the full scheduling form',()=>{
 const agenda=readFileSync('src/pages/ConsultationsAdminPage.tsx','utf8')
 const reading=readFileSync('src/pages/NewReadingPage.tsx','utf8')
 const calendar=readFileSync('src/components/ConsultationCalendar.tsx','utf8')
 assert.match(agenda,/<ConsultationCalendar[^>]*readOnly/)
 assert.doesNotMatch(agenda,/Datas e horários sugeridos|Nenhuma sugestão aguardando resposta|grid cols-4/)
 assert.match(reading,/<BirthDetailsFields/)
 assert.match(reading,/<ConsultationCalendar/)
 assert.match(reading,/Agendar consulta e gerar link/)
 assert.match(reading,/p_starts_at:start\?\.toISOString/)
 assert.match(calendar,/nova-leitura\?data=/)
 assert.doesNotMatch(calendar,/<form/)
})
