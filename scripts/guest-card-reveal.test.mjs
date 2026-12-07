import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('tarologo compartilha apenas dados visuais das cartas com o consulente',()=>{
 const host=readFileSync('src/pages/HostRoomPage.tsx','utf8')
 const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
 assert.match(host,/notify\('cards-state'/)
 assert.match(host,/name: card\.name/)
 assert.match(host,/imageUrl: cardImageUrl\(card\)/)
 const block=host.split("notify('cards-state'")[0].split('const visualCards').pop() || ''
 assert.doesNotMatch(block,/cardNarration|internal_notes|teleprompter/)
 assert.match(guest,/onEvent\('cards-state'/)
 assert.match(guest,/Cartas reveladas/)
 assert.match(guest,/revealedCards\.slice\(-3\)/)
})
