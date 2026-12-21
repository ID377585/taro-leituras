import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
async function load(path){
 const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
}
const {normalizeSchedule,cleanCopy,makePrompt}=await load('supabase/functions/helena-marketing/adapters.ts')
const {campaignFields,retainCampaign,bookingFields,clearCampaign}=await load('src/marketing/attribution.ts')
const {tracked}=await load('src/marketing/editorial.ts')
const post={id:42,text:'Pauta',draft:false,publicationDate:{dateTime:'2026-12-24T12:00:00',timezone:'America/Sao_Paulo'},providers:[{network:'facebook',status:'PENDING'},{network:'instagram',status:'PUBLISHED'}]}
test('importa somente redes pendentes e respeita horário local',()=>{
 assert.deepEqual(normalizeSchedule({data:[post,{...post,draft:true}]}),[{network:'facebook',id:'42',title:'Pauta',when:'2026-12-24T12:00:00-03:00'}])
 assert.throws(()=>normalizeSchedule({data:[{...post,publicationDate:{...post.publicationDate,timezone:'Europe/Paris'}}]}))
 assert.throws(()=>normalizeSchedule({}))
})
test('solicitação de IA envia apenas dados editoriais',()=>{
 const args={slug:'a-lua',goal:'Ensinar',theme:'area_love',network:'instagram'}
 assert.deepEqual(JSON.parse(makePrompt({...args,email:'omitido',caption:'texto confidencial'})),args)
 assert.throws(()=>makePrompt({...args,goal:'outro'}))
})
test('revisão rejeita promessas, links e textos incompletos',()=>{
 const copy=text=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
 assert.equal(cleanCopy(copy('Sua reflexão de hoje.')),'Sua reflexão de hoje.')
 for(const bad of ['Amor garantido','https://example.org','Seu amor voltará','x'.repeat(1801),''])assert.throws(()=>cleanCopy(copy(bad)))
 assert.throws(()=>cleanCopy({...copy('Teste'),status:'incomplete'}))
})
test('link de consulta leva rede e campanha sem dados pessoais',()=>{
 const query=new URL(tracked('https://example.org/reservar','facebook','a-lua','2026-12-25')).search
 const fields={marketing_source:'facebook',marketing_content:'a-lua-2026-12-25'}
 assert.deepEqual(campaignFields(query+'&email=omitido'),fields)
 assert.deepEqual(campaignFields(query.replace('facebook','outro')), {})
 assert.deepEqual(campaignFields('?utm_source=facebook'),{})
 const store=new Map()
 globalThis.sessionStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
 retainCampaign(query);retainCampaign('');assert.deepEqual(bookingFields(),fields)
 retainCampaign('?utm_source=outra');assert.deepEqual(bookingFields(),{})
 retainCampaign(query);clearCampaign();assert.deepEqual(bookingFields(),{})
 delete globalThis.sessionStorage
 assert.deepEqual(bookingFields(),{})
})
test('função exige identidade ativa e vínculo do dono antes de contatar o provedor',async()=>{
 const entry=readFileSync('supabase/functions/helena-marketing/index.ts','utf8').replace(/^import .*$/gm,'')
 const js=ts.transpileModule(entry,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 let handler,active=false,configured=false,quota=true
 const filters=[],requests=[]
 const db={auth:{getUser:async()=>({data:{user:{id:'owner'}}})},
   rpc:async()=>({data:quota}),
   from:table=>({select(){return this},in(){return this},eq(k,v){filters.push([k,v]);return this},
    maybeSingle:async()=>({data:table==='profiles'?(active?{id:'owner'}:null):configured?{value:{allow_ai:true,user_id:41,blog_id:42,metricool_token:'fake'}}:null})})}
 const env={Deno:{serve:cb=>handler=cb,env:{get:()=> 'test'}},createClient:()=>db,
   readJsonObject:async req=>req.json(),cleanCopy,makePrompt,normalizeSchedule,
   json:(_req,body,status=200)=>({body,status}),options:()=>({status:204}),
   fetch:async(url,init)=>{requests.push({url:String(url),init});return {ok:true,json:async()=>String(url).includes('metricool')?{data:[post]}:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Reflexão'}]}]}}}}
 new Function(...Object.keys(env),js)(...Object.values(env))
 const invoke=(body,auth=true)=>handler(new Request('https://example.org/',{method:'POST',headers:auth?{Authorization:'Bearer test'}:{},body:JSON.stringify(body)}))
 const s={operation:'schedule',blog_id:111}
 assert.equal((await invoke(s,false)).status,401)
 assert.equal((await invoke(s)).status,403)
 active=true
 assert.equal((await invoke(s)).status,409)
 configured=true;quota=false
 assert.equal((await invoke(s)).status,429)
 assert.equal(requests.length,0)
 quota=true
 assert.equal((await invoke(s)).body.events.length,1)
 assert.equal(new URL(requests[0].url).searchParams.get('blogId'),'42')
 assert.ok(filters.some(([key,value])=>key==='key'&&value==='helena:owner'))
 assert.equal((await invoke({operation:'copy',theme:'area_love',goal:'Atrair',network:'facebook',slug:'a-lua',private:'omitido'})).body.caption,'Reflexão')
 assert.equal(JSON.parse(requests[1].init.body).store,false)
 assert.ok(!requests[1].init.body.includes('omitido'))
})
