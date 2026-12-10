import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('client portal shares mystic identity while preserving secure access and all existing actions',()=>{
 const p=read('src/pages/ClientPortalPage.tsx'),css=read('src/styles/client-mystic.css')
 assert.match(p,/className="pf-site pf-mystic-home pf-mystic-client"/)
 for(const action of ['signInWithOtp','get_client_booking_room','set_recording_consent','consultation-checkout','downloadCalendar','cancelBooking','cancelSuggestedDate','submitFeedback','signOut'])assert.ok(p.includes(action),action)
 assert.equal((p.match(/\.eq\('client_user_id',userId\)/g)||[]).length,3)
 for(const asset of ['professional-reading-photo.webp','resource-art/priestess-arcana.webp','resource-art/magician-arcana.webp','resource-art/star-arcana.webp','resource-art/velvet-table.webp','resource-art/card-frame.svg'])assert.ok(existsSync('public/branding/platform/'+asset),asset)
 assert.match(css,/velvet-table\.webp/)
 assert.match(css,/grid-template-columns:1fr/)
 assert.match(css,/pf-portal-auth\{grid-row:1\}/)
 assert.doesNotMatch(css,/(^|\n)\s*body\s*\{/)
})
