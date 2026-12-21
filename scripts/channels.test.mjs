import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const code=ts.transpileModule(readFileSync('supabase/functions/helena-channels/providers.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {matchPage,matchBrand,confirmed,tiktok,reconcile}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const a={brand:'12',fb:'45',ig:'abc',tt:'xyz'}
test('Meta verifica a página e o Instagram antes de aceitar a configuração',()=>{
 const p={id:'45',instagram_business_account:{id:'321',username:'abc'}}
 assert.equal(matchPage(p,a),'321')
 assert.throws(()=>matchPage(p,{...a,ig:'outro'}))
 assert.throws(()=>matchPage({...p,id:'34'},a))
})
test('Metricool exige a mesma marca e todas as redes',()=>{
 const row={id:12,networksData:{facebookData:'45',instagramData:'abc',tiktokData:'xyz'}}
 matchBrand({data:[row]},a)
 for(const key of Object.keys(a))assert.throws(()=>matchBrand([row],{...a,[key]:'outro'}))
})
test('TikTok requer título, horário futuro e confirmação do mesmo ID, canal e horário',()=>{
 const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10)
 const body=tiktok(day,'Pergunta?','Uma reflexão','media')
 assert.equal(body.publicationDate.timezone,'America/Sao_Paulo')
 assert.equal(body.tiktokData.title,'Pergunta?')
 assert.equal(body.autoPublish,true)
 assert.equal(body.tiktokData.privacyLevel,undefined)
 const entry={id:'42',network:'tiktok',when:day+'T15:00:00Z'}
 assert.ok(confirmed([entry],'42',day))
 for(const change of [{id:'43'},{network:'facebook'},{when:day+'T12:00:00Z'}])assert.ok(!confirmed([{...entry,...change}],'42',day))
 for(const args of [[day,'','a'],[day,'a','https://example.org'],['2000-01-01','a','b']])assert.throws(()=>tiktok(...args,'media'))
})
test('fluxo integrado simulado valida dono, cota, conflito, envio único e releitura',async()=>{
 const src=readFileSync('supabase/functions/helena-channels/index.ts','utf8').replace(/^import .*$/gm,'')
 const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10)
 const file='abc/'+ 'a'.repeat(36)+'.mp4'
 const payload={action:'schedule',file,day,title:'Pergunta',caption:'Legenda',approved:true}
 let handler,blocked=true,busy=true,locked=false,posts=0,rows=[],quota=true
 const db={auth:{getUser:async()=>({data:{user:{id:'abc'}}})},rpc:async()=>({data:quota}),
 storage:{from:()=>({list:async()=>({data:[{name:file.slice(4),metadata:{mimetype:'video/mp4',size:42}}]})})},
 from:table=>({select(){return this},eq(){return this},in(){return this},gte(){return this},lt(){return this},
 limit:async()=>({data:busy?[{}]:[]}),maybeSingle:async()=>({data:table==='profiles'?(blocked?null:{}):{...a,metricool_token:'fake'}}),
 upsert:async()=>({}),update(){return this},insert:async()=>{if(locked)return {error:true};locked=true;return {}}})}
 const env={Deno:{serve:fn=>handler=fn,env:{get:()=> 'https://example.org'}},createClient:()=>db,json:(_,body,status=200)=>({status,body}),
 readJsonObject:r=>r.json(),matchBrand,matchPage,tiktok,confirmed,reconcile,normalizeSchedule:r=>r.data,
 fetch:async(url,opt)=>{
 if(url.pathname.endsWith('simpleProfiles'))return Response.json([{id:12,facebookData:'45',instagramData:'abc',tiktokData:'xyz'}])
 if(opt.method==='POST'){posts++;rows=[{network:'tiktok',when:day+'T15:00:00Z',id:'42'}];return Response.json({data:{id:'42'}})}
 return Response.json({data:rows})}}
 new Function(...Object.keys(env),js)(...Object.values(env))
 const run=(body=payload,auth=true)=>handler(new Request('https://example.org',{method:'POST',headers:auth?{authorization:'Bearer mock'}:{},body:JSON.stringify(body)}))
 assert.equal((await run(payload,false)).status,401)
 assert.equal((await run({action:'cron'})).status,401)
 assert.equal((await run()).status,403)
 blocked=false;quota=false
 assert.match((await run()).body.message,/Limite/)
 quota=true
 assert.match((await run()).body.message,/ocupado/)
 busy=false;assert.equal((await run({...payload,file:'outro/'+file})).status,400)
 assert.equal((await run()).body.id,'42')
 assert.match((await run()).body.message,/bloqueada/)
 assert.equal(posts,1)
})
test('confirma por ID e rede, preserva entrega e não infere publicação por ausência',()=>{
 const now=Date.parse('2026-12-21T15:30:00Z')
 const p={id:42,publicationDate:{dateTime:'2026-12-21T12:00:00',timezone:'America/Sao_Paulo'},providers:[{network:'tiktok',status:'PUBLISHED'},{network:'facebook',status:'PENDING'},{network:'instagram',status:'FAILED'}]}
 const old={id:'27',when:'2026-12-21T15:00:00Z',network:'instagram',state:'pending'}
 const a=reconcile([old],[p],now)
 assert.deepEqual(a.map(e=>e.state),['unknown','published','unknown','failed'])
 assert.deepEqual(reconcile(a,[],now),a)
 assert.equal(reconcile(a,[],now+8*86400000).length,0)
})
