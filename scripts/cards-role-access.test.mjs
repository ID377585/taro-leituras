import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('only active admin can train and edit the global catalog',()=>{
 const c=readFileSync('src/pages/CardsAdminPage.tsx','utf8'),app=readFileSync('src/App.tsx','utf8')
 assert.match(c,/profile\?\.active===true&&profile.role==='admin'/)
 assert.match(c,/canEdit&&<Link[^>]*to="\/treinar-cartas"/)
 assert.match(c,/if \(!canEdit \|\| !sel/)
 assert.match(c,/canEdit&&<button type="button" className="btn gold"/)
 assert.match(app,/path="\/treinar-cartas" element=\{<AdminOnly><TrainCardsPage/)
 assert.match(c,/!canEdit\?<div className="card-reader-grid"/)
 for(const key of ['light_short','light_long','shadow_short','shadow_long','area_career','area_love','area_spiritual','script_text','keywords'])assert.match(c,new RegExp('sel\\.'+key))
})
