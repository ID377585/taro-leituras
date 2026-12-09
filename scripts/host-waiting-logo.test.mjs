import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('host waiting states use only the session professional logo and a neutral fallback',()=>{
 const s=readFileSync('src/pages/HostRoomPage.tsx','utf8')
 assert.match(s,/eq\('owner_id',ownerId\)/)
 assert.match(s,/validWaitingLogo\(data\?\.logo_data\)/)
 assert.match(s,/hostLogo\.ownerId===ownerId/)
 assert.equal(s.match(/\{waitingBrand\}/g)?.length,2)
 assert.doesNotMatch(s,/🕯|🔔/)
})
