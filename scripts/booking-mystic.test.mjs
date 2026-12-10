import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('booking route uses the same public visual identity while retaining the scheduling workflow',()=>{
 const p=read('src/pages/BookingPage.tsx'),css=read('src/styles/booking-mystic.css')
 assert.match(p,/pf-site pf-mystic-home pf-mystic-client pf-mystic-booking/)
 assert.match(p,/pf-client-mystic-banner/)
 for(const term of ['ConsultationMonthCalendar','chooseService(type.id)','onSubmit={sendLink}','onSubmit={reserve}','consultation_bookings','consultation_date_requests','<ProfessionalDirectory/>','<PublicBrandFooter/>'])assert.ok(p.includes(term),term)
 for(const name of ['velvet-table.webp','card-frame.svg','priestess-arcana.webp','magician-arcana.webp','star-arcana.webp'])assert.ok(existsSync('public/branding/platform/resource-art/'+name))
 assert.match(css,/pf-service-select-grid\{grid-template-columns:minmax\(0,1fr\)/)
 assert.match(css,/pf-calendar-day\[aria-pressed=true\]/)
 assert.match(css,/pf-panel-sticky\{position:static\}/)
})
