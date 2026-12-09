import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('calendar disables elapsed times even with the page open and ignores released slots',()=>{
 const c=readFileSync('src/components/ConsultationCalendar.tsx','utf8')
 assert.match(c,/setInterval\(tick,1000\)/)
 assert.match(c,/start<=now/)
 assert.match(c,/disabled=\{st!=='free'\}/)
 assert.match(c,/getTime\(\)<=Date\.now\(\)\)return/)
 assert.match(c,/selectedTime\)\.getTime\(\)<=now\)onChange\(day\)/)
 assert.match(c,/x=>\(x.is_active\|\|!x.is_bookable\)&&overlaps/)
 assert.match(c,/disabled=\{!readOnly&&d<today\}/)
 assert.match(readFileSync('src/pages/NewReadingPage.tsx','utf8'),/start<=new Date\(\)/)
})
test('dashboard retains upcoming appointments and history without overview counters',()=>{
 const c=readFileSync('src/pages/DashboardPage.tsx','utf8')
 assert.doesNotMatch(c,/Central do tarólogo|Visão geral do atendimento|Abrir central de consultas|Leituras no mês|Total registrado|setCounts/)
 assert.match(c,/Próximos atendimentos/)
 assert.match(c,/Últimas sessões/)
 assert.match(c,/<CopyGuestInvite/)
})
