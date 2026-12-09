import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const read=p=>readFileSync(p,'utf8')
test('private administrative helper and booking binding protection',()=>{
 const sql=read('supabase/migrations/20261209225703_security_admin_private_booking_binding_storage_owner.sql')
 assert.match(sql,/alter function public.is_admin\(\) set schema security_internal/i)
 assert.match(sql,/new.session_id := null/)
 assert.match(sql,/new.room_access_token := null/)
 assert.match(sql,/booking_id=new.id/)
 assert.match(sql,/sl.practitioner_id=p.id/)
})
test('NFC requests use bounded objects and authenticated limits',async()=>{
 const shared=read('supabase/functions/_shared/http.ts')
 const compiled=ts.transpileModule(shared,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
 const {readJsonObject}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))
 const req=body=>new Request('https://example.invalid',{method:'POST',headers:{'content-type':'application/json'},body})
 assert.deepEqual(await readJsonObject(req('{"ok":true}'),64),{ok:true})
 await assert.rejects(readJsonObject(req('[]'),64))
 await assert.rejects(readJsonObject(req('"'+ 'á'.repeat(60)+'"'),64))
 await assert.rejects(readJsonObject(new Request('https://example.invalid',{method:'POST',body:'{}'}),64))
 for(const fn of ['nfc-ingest','nfc-admin','nfc-kit']){
  const s=read('supabase/functions/'+fn+'/index.ts')
  assert.match(s,/readJsonObject\(request,\d+\)/)
  assert.match(s,/security_guest_rate_consume_internal/)
  assert.match(s,/rate_limited/)
 }
 assert.match(read('supabase/functions/nfc-kit/index.ts'),/p_limit:10,p_window_seconds:600/)
})
