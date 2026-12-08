import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/googleReviewUrl.ts','utf8')
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const {googleReviewUrl}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))
test('review link allows only configured Google destinations',()=>{
 for(const url of ['https://maps.app.goo.gl/Y7rzgyXDunxVz2uk6','https://g.page/r/example/review','https://www.google.com/maps/place/Example','https://maps.google.com/?cid=123'])assert.equal(googleReviewUrl(url),url)
 for(const url of ['',null,'http://maps.app.goo.gl/abc','javascript:alert(1)','https://maps.app.goo.gl.evil.com/abc','https://www.google.com@evil.com/maps/abc','https://www.google.com/url?q=https://evil.com','https://maps.app.goo.gl/abc?next=evil'])assert.equal(googleReviewUrl(url),null)
})
test('guest exit uses the validated professional link and cancelable countdown',()=>{
 const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
 const account=readFileSync('src/pages/AccountSettingsPage.tsx','utf8')
 const migration=readFileSync('supabase/migrations/20261208060933_professional_review_links.sql','utf8')
 assert.match(guest,/stage === 'ended' \? googleReviewUrl/)
 assert.match(guest,/setReviewSeconds\(10\)/)
 assert.match(guest,/reviewLinkRef.current\?\.click\(\)/)
 assert.doesNotMatch(guest,/Cancelar redirecionamento/)
 assert.match(guest,/\{reviewSeconds\}<\/strong>/)
 assert.match(guest,/Agora não/)
 assert.match(guest,/referrerPolicy="no-referrer"/)
 assert.match(account,/owner_id:profile.id/)
 assert.match(account,/Salvar link de avaliação/)
 assert.match(migration,/review.owner_id=s.created_by/)
 assert.match(migration,/owner_id=\(select auth.uid\(\)\)/)
 assert.match(migration,/revoke execute on function public.get_guest_session/)
})
