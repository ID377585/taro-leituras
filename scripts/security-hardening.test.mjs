import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const config=JSON.parse(readFileSync('vercel.json','utf8'))
const edge=readFileSync('supabase/functions/guest-access/index.ts','utf8')
const migration=readFileSync('supabase/migrations/20261208130450_security_atomic_guest_rate_limit.sql','utf8')
test('browser hardening preserves camera and denies embedding and referrer leakage',()=>{
 const headers=Object.fromEntries(config.headers.find(x=>x.source==='/(.*)').headers.map(x=>[x.key,x.value]))
 assert.match(headers['Strict-Transport-Security'],/max-age=31536000/)
 assert.equal(headers['X-Content-Type-Options'],'nosniff')
 assert.equal(headers['X-Frame-Options'],'DENY')
 assert.equal(headers['Referrer-Policy'],'no-referrer')
 assert.match(headers['Permissions-Policy'],/camera=\(self\), microphone=\(self\)/)
 assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/)
 assert.match(headers['Content-Security-Policy'],/object-src 'none'/)
 for(const path of ['/sala/(.*)','/leitura/(.*)'])assert.equal(config.headers.find(x=>x.source===path).headers[0].value,'no-store')
})
test('guest gateway validates media type and applies aggregate and room limits before lookup',()=>{
 assert.match(edge,/application\\\/json/)
 assert.match(edge,/await readBoundedBody\(req\)/)
 assert.match(edge,/if \(!ipLimit.allowed\)/)
 assert.ok(edge.indexOf('if (!ipLimit.allowed)')<edge.indexOf("db.rpc('get_guest_session'"))
 assert.ok(edge.indexOf('if (!limit.allowed)')<edge.indexOf("db.rpc('get_guest_session'"))
 assert.match(migration,/on conflict\(key_hash\) do nothing/)
 assert.match(migration,/for update;/)
 assert.match(migration,/from public,anon,authenticated/)
})
test('bounded request reader rejects oversized bodies before JSON parsing',async()=>{
 const fn=edge.slice(edge.indexOf('const readBoundedBody'),edge.indexOf('const reply'))+'\nexport { readBoundedBody }'
 const compiled=ts.transpileModule(fn,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
 const {readBoundedBody}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))
 assert.equal(await readBoundedBody(new Request('https://example.invalid',{method:'POST',body:'{"ok":true}'})),'{"ok":true}')
 assert.equal(await readBoundedBody(new Request('https://example.invalid',{method:'POST',body:'x'.repeat(1025)})),null)
 assert.equal(await readBoundedBody(new Request('https://example.invalid',{method:'POST',body:'x',headers:{'content-length':'1025'}})),null)
 assert.equal(await readBoundedBody(new Request('https://example.invalid',{method:'POST',body:'á'.repeat(513)})),null)
})
