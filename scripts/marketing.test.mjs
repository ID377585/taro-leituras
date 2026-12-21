import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import ts from 'typescript'
async function load(path){
 const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
}
const {shift,tracked,plan,summary,warning,themes}=await load('src/marketing/editorial.ts')
const {dispatch,claim}=await load('supabase/functions/publish-posts/queue.ts')
const cards=readdirSync('public/cards').filter(x=>x.endsWith('.webp')).map(x=>({name:x,slug:x.slice(0,-5),light_short:'Exercício de reflexão'}))
const b={name:'Ana',service:'Consulta',hour:'12:00',url:'https://example.org/reservar?prof=ana',theme:'area_love'}
test('três campanhas de 30 dias com cartas distintas e virada do ano',()=>{
 assert.equal(cards.length,78)
 for(const theme of Object.keys(themes)){
  const drafts=plan({...b,theme},cards,'2026-12-21',30,[],'')
  assert.equal(drafts.length,30)
  assert.equal(new Set(drafts.map(d=>d.slug)).size,30)
  assert.equal(drafts[11].when,'2027-01-01T12:00')
  assert.equal(drafts.filter(d=>d.network==='instagram').length,10)
  assert.ok(drafts.slice(0,10).every(d=>!d.caption.includes('Exercício de reflexão')))
  assert.ok(drafts.every(d=>!warning(d.caption)&&d.caption.includes('Ana')))
 }
 assert.equal(shift('2028-02-28',1),'2028-02-29')
})
test('planner respeita agendamentos na mesma rede e data',()=>{
 const posts=[{networks:['instagram'],scheduled_at:'2026-12-21T10:00',status:'scheduled'}]
 assert.equal(plan(b,cards,'2026-12-21',7,posts,'instagram').length,6)
 assert.equal(plan(b,cards,'2026-12-21',7,posts,'facebook').length,7)
 assert.deepEqual(plan(b,[],'2026-12-21',7,posts,''),[])
})
test('preserva link profissional, separa origem e barra promessas',()=>{
 const u=new URL(tracked(b.url,'facebook','a-lua','2026-12-24'))
 assert.equal(u.searchParams.get('prof'),'ana')
 assert.equal(u.searchParams.get('utm_source'),'facebook')
 assert.equal(tracked('javascript:void(0)','','',''),'')
 assert.ok(warning('Seu amor voltará'))
 assert.ok(warning('resultado garantido'))
})
test('fila atrasada e lembrete antigo não contam como entrega',()=>{
 const p={networks:['tiktok'],scheduled_at:'2026-12-20T01:00',results:{tiktok:'lembrete'}}
 const stats=summary([{...p,status:'published'},{...p,status:'scheduled'},{...p,status:'partial'}],new Date('2026-12-20T02:00'))
 assert.equal(stats.published,0);assert.equal(stats.alerts.length,2);assert.equal(stats.gaps.length,7)
})
test('duas execuções disputam o mesmo envio, apenas uma assume',async()=>{
 const row={id:'1',scheduled_at:'2026-12-21',created_by:'a',status:'scheduled'}
 const db={from(){const filters={};return {update(){return this},eq(k,v){filters[k]=v;return this},select(){return this},async maybeSingle(){
  await Promise.resolve()
  if(Object.keys(filters).some(k=>filters[k]!==row[k]))return {data:null}
  row.status='publishing';return {data:row}
 }}}}
 const results=await Promise.all([claim(db,row),claim(db,row)])
 assert.equal(results.filter(Boolean).length,1)
})
const meta={page_id:'x',page_token:'test',ig_user_id:'y'}
const noop=async()=>{}
test('sem vínculo individual nenhum envio. TikTok fica manual',async()=>{
 let count=0
 const send=async()=>{count++;return '123'}
 const a=await dispatch({networks:['instagram']},null,send,noop)
 const b=await dispatch({networks:['tiktok']},meta,send,noop)
 assert.equal(count,0);assert.equal(a.status,'failed');assert.equal(b.status,'draft')
})
test('falha parcial preserva confirmação anterior e evita duplicação',async()=>{
 const networks=['facebook','instagram','instagram']
 const checkpoints=[]
 const r=await dispatch({networks},meta,async n=>{if(n==='instagram')throw Error('private');return '12_45'},async x=>checkpoints.push(x))
 assert.equal(r.status,'partial');assert.equal(checkpoints.length,2)
 assert.ok(!JSON.stringify(r).includes('private'))
 const sent=[]
 const retry=await dispatch({networks,results:r.results},meta,async n=>{sent.push(n);return '18'},noop)
 assert.deepEqual(sent,['instagram']);assert.equal(retry.status,'published')
})
test('sem identificador ou com erro de persistência não confirma',async()=>{
 const p={networks:['instagram']}
 assert.equal((await dispatch(p,meta,async()=>'',noop)).status,'failed')
 await assert.rejects(dispatch(p,meta,async()=>'42',async()=>{throw Error('gravação')}))
})
test('cópia externa não duplica, não marca sucesso ou falha e bloqueia sobreposição',async()=>{
 const {importSchedule}=await load('src/marketing/editorial.ts')
 const e={id:'12',network:'instagram',title:'Carta',when:'2026-12-21T12:00:00-03:00'}
 const rows=importSchedule({origin:'Metricool',events:[e,e]},'a')
 assert.equal(rows.length,1)
 assert.equal(rows[0].created_by,'a')
 const past=summary(rows,new Date('2027-01-01'))
 assert.equal(past.published,0);assert.equal(past.alerts.length,0)
 assert.equal(plan(b,cards,'2026-12-21',1,rows,'instagram').length,0)
 assert.throws(()=>importSchedule({origin:'Metricool',events:[{...e,when:'2026-12-21'}]},'a'))
})
test('dias livres do botão excluem espelho externo e respeitam o canal',async()=>{
 const {freeDays}=await load('src/marketing/editorial.ts')
 const dates=Array.from({length:7},(_,i)=>shift('2026-12-21',i+1))
 const posts=dates.slice(0,6).map(k=>({status:'scheduled',networks:['instagram'],scheduled_at:k+'T12:00'}))
 assert.deepEqual(freeDays(dates,posts,'','2026-12-21'),['2026-12-28'])
 assert.deepEqual(freeDays(dates,posts,'facebook','2026-12-21'),dates)
 assert.deepEqual(freeDays(dates,[],'','2026-12-27'),['2026-12-28'])
})
test('alternativas locais e exercícios funcionam sem API e preservam o original',async()=>{
 const {editorialSuggestion,exerciseFor}=await load('src/marketing/editorial.ts')
 const unique=new Set()
 for(const theme of Object.keys(themes))for(const d of plan({...b,theme},cards,'2026-12-28',10,[])){
   const c=cards.find(x=>x.slug===d.slug)
   const before=JSON.stringify(d)
   const x=editorialSuggestion(d,c,theme,0),y=editorialSuggestion(d,c,theme,1)
   assert.ok(x.includes(d.title)&&x.includes(c.name)&&x.includes(exerciseFor(d)))
   assert.notEqual(x,y);assert.equal(JSON.stringify(d),before)
   assert.equal(editorialSuggestion({...d,title:'https://example.com'},c,theme,0),'')
   assert.equal(editorialSuggestion({...d,title:'Cura garantida'},c,theme,0),'')
   unique.add(exerciseFor(d))
 }
 assert.equal(unique.size,30)
})
