import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/waitingLogo.ts','utf8')
const lib=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'))
test('waiting logo accepts only bounded raster data URLs',()=>{
 for(const type of ['png','jpeg','webp'])assert.equal(lib.validWaitingLogo('data:image/'+type+';base64,AAAA'),true)
 for(const value of [null,'https://external.example/logo.png','data:image/svg+xml;base64,AAAA','data:image/png;base64,AAAA<script>','data:image/png;base64,'+'A'.repeat(240001)])assert.equal(lib.validWaitingLogo(value),false)
})
test('waiting logo is owner-configured and fetched only after validated guest access',()=>{
 const account=readFileSync('src/pages/AccountSettingsPage.tsx','utf8')
 const form=readFileSync('src/components/ProfessionalWaitingLogo.tsx','utf8')
 const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
 const edge=readFileSync('supabase/functions/guest-access/index.ts','utf8')
 assert.match(account,/<ProfessionalWaitingLogo[^>]*ownerId=\{profile.id\}/)
 assert.match(form,/LOGO MARCA/)
 assert.match(form,/\.eq\('owner_id',ownerId\)/)
 assert.match(form,/\.upsert\(\{owner_id:ownerId,logo_data:logo/)
 assert.match(form,/\.delete\(\)/)
 assert.match(guest,/!admitted \? <div className="waiting">/)
 assert.match(guest,/validWaitingLogo\(info\?\.waiting_logo\)/)
 assert.doesNotMatch(guest,/🕯️/)
 assert.match(edge,/if \(data.ok === true\) \{\s*const \{data:logo,error:logoError\}=await db.rpc\('guest_waiting_logo'/)
 assert.ok(edge.indexOf('security_guest_rate_consume_internal')<edge.indexOf('guest_waiting_logo'))
})

test('waiting indicator and gentle logo halo are limited to the pre-admission view',()=>{
 const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
 const css=readFileSync('src/theme.css','utf8')
 const waiting=guest.split('!admitted ? <div className="waiting">')[1].split('</div> : (!peerHere')[0]
 assert.match(waiting,/guest-waiting-halo/)
 assert.match(waiting,/guest-waiting-spinner/)
 assert.match(waiting,/Entrada solicitada/)
 assert.match(waiting,/guest-waiting-logo/)
 assert.match(css,/animation:guest-waiting-glow 5s ease-in-out infinite/)
 assert.match(css,/animation:guest-waiting-spin 1.15s linear infinite/)
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.guest-waiting-halo,\.guest-waiting-orbit::after,\.guest-waiting-spinner\{animation:none\}\}/)
 assert.equal((guest.match(/guest-waiting-spinner/g)||[]).length,1)
})

test('waiting logo is raised and larger halo stays separated from lower status text',()=>{
 const css=readFileSync('src/theme.css','utf8')
 assert.match(css,/\.guest-waiting-orbit\{[^}]*transform:translateY\(-10px\)/)
 assert.match(css,/\.guest-waiting-halo\{[^}]*inset:-36%/)
 assert.match(css,/\.guest-waiting-orbit::after\{[^}]*inset:-28%/)
 assert.match(css,/\.guest-waiting-copy\{[^}]*margin-top:10px/)
 assert.match(css,/@media\(max-height:480px\) and \(orientation:landscape\)/)
})
