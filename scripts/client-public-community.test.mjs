import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('client portrait uses private photo slot one and scrollable portal',()=>{
 const c=read('src/pages/ClientsPage.tsx'),css=read('src/theme.css')
 assert.match(c,/client_photos'\)\.select\('client_id,image_data'\)\.eq\('slot',1\)/)
 assert.match(c,/<th>Foto<\/th>/)
 assert.match(c,/createPortal\(/)
 assert.match(c,/client-sheet-body/)
 assert.match(c,/client-sheet-footer/)
 assert.match(css,/client-sheet-body\{[^}]*overflow-y:auto/)
 assert.match(c,/photoConsent\|\|!photoReady\|\|busy/)
})
test('public directory preserves opt-in and reviews are author-submitted and moderated',()=>{
 const directory=read('src/components/ProfessionalDirectory.tsx'),reviews=read('src/components/PlatformTestimonials.tsx'),landing=read('src/pages/PublicLandingPage.tsx')
 assert.match(directory,/eq\('published',true\)/)
 assert.match(directory,/range\(page\*24/)
 assert.match(reviews,/eq\('approved',true\)/)
 assert.match(reviews,/approved:false/)
 assert.match(reviews,/\[1,2,3,4,5\]/)
 assert.match(reviews,/range\(page\*25/)
 assert.match(landing,/<PlatformTestimonials\/>/)
 assert.match(read('src/pages/AccountSettingsPage.tsx'),/<PlatformReviewForm/)
 assert.match(read('src/pages/UsersAdminPage.tsx'),/<PlatformReviewModeration/)
 const featureData=landing.match(/const features = (\[[\s\S]*?\n\])/)
 assert.equal(JSON.parse(featureData[1]).length,25)
})
