import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('host back button goes to dashboard and camera remains original',()=>{
 const c=readFileSync('src/pages/HostRoomPage.tsx','utf8')
 assert.match(c,/nav\('\/painel'\)\}>← Painel/)
 assert.doesNotMatch(c,/Filtro de fundo|Fundo virtual|createVirtualBackgroundStream/)
 assert.match(c,/replaceLocalStream\(nextRaw\)/)
 assert.match(c,/setRawLocalStream\(nextRaw\)/)
 assert.match(c,/setLocalStream\(nextRaw\)/)
 assert.equal((c.match(/t.enabled = !t.enabled/g)||[]).length,1)
})
test('card editor has native modal, scrollable body, fixed actions and verifies saved row',()=>{
 const c=readFileSync('src/pages/CardsAdminPage.tsx','utf8')
 const css=readFileSync('src/theme.css','utf8')
 assert.match(c,/el.showModal\(\)/)
 assert.match(c,/card-editor-header/)
 assert.match(c,/card-editor-body/)
 assert.match(c,/card-editor-footer/)
 assert.match(c,/\.select\('\*'\)\.single\(\)/)
 assert.match(css,/card-editor-body\{[^}]*overflow-y:auto/)
 assert.match(css,/card-editor-dialog\{width:100%;height:100dvh/)
 for(const name of ['light_short','light_long','shadow_short','shadow_long','area_career','area_love','area_spiritual','keywords','reflection_topic'])assert.ok(c.includes(name))
})
