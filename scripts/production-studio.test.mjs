import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
function source(name,dep){
  const text=fs.readFileSync('src/marketing/'+name+'.ts','utf8').replaceAll("'./editorial'","'"+dep+"'")
  return 'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64')
}
const lib=source('editorial')
const {plan,contentKey,retime}=await import(lib)
const {prepare,audit,total,guidance,personalize}=await import(source('strategy',lib))
const {campaignFields}=await import(source('attribution'))
const brand={name:'QA',theme:'area_love',service:'Consulta',hour:'12:00',url:'https://example.org',goal:900,price:100}
const cards=fs.readdirSync('public/cards').filter(x=>x.endsWith('.webp')).map(x=>({slug:x.slice(0,-5),name:x.slice(0,-5),light_short:'Reflexão'}))
const make=(list=cards,history=[],b=brand)=>prepare(plan(b,list,'2030-01-01',7,[],'facebook'),list,b,history,[],()=>crypto.randomUUID())
test('com uma carta o período de proteção não é ignorado',()=>assert.equal(make(cards.slice(0,1)).length,1))
test('com 78 cartas cria sete datas e roteiros exclusivos',()=>{
  const items=make()
  assert.equal(items.length,7)
  for(const field of ['id','title','slug','when','script'])assert.equal(new Set(items.map(d=>d[field])).size,7)
})
test('nova campanha evita cartas e aberturas recentes',()=>{
  const first=make()
  assert.ok(make(cards,first).every(d=>!first.some(h=>h.slug===d.slug||h.title===d.title)))
})
test('tom e saudação pertencem ao perfil',()=>{
  assert.notEqual(personalize('Teste',{tone:'Direto'}),personalize('Teste',{tone:'Educativo'}))
  assert.equal(personalize('Teste',brand),'Teste')
  assert.match(personalize('Teste',{audience:'Boa tarde'}),/^Boa tarde/)
})
test('revisão alerta para duplicações, promessas, conflitos e falta de vagas',()=>{
  const d={...make()[0],goal:'Agendar',caption:'Seu amor voltará'}
  const issues=audit(d,[{...d,id:'outra'}],[{scheduled_at:d.when,status:'scheduled',title:'A',caption:'B',networks:[d.network]}],0)
  for(const word of ['promessa','usados','conflito','vagas'])assert.ok(issues.some(x=>x.includes(word)))
})
test('link de consulta reúne identificador da peça, origem e nova data',()=>{
  const r=make().find(d=>d.goal==='Agendar')
  const d=retime(r,'2030-02-11T13:10')
  const params=campaignFields(new URL(d.caption.match(/https:\/\/\S+/)[0]).search)
  assert.equal(params.marketing_content,contentKey(r)+'-2030-02-11')
  assert.equal(params.marketing_source,'facebook')
})
const row={channel:'instagram',requests:4,paid:2,refunds:1,canceled:1,hits:9,gross:20000}
test('soma em centavos e mantém reembolso distinto de cancelamento',()=>{
  const result=total([row,row])
  assert.equal(result.gross,40000);assert.equal(result.refunds,2);assert.equal(result.canceled,2)
})
test('meta usa arredondamento para cima e capacidade da agenda',()=>{
  const result=guidance({rows:[row],slots:2},{...brand,price:130})
  assert.equal(result.count,6);assert.equal(result.remaining,70000)
  assert.match(result.tips.join(' '),/capacidade/)
})
test('meta alcançada não resulta em projeção negativa',()=>assert.equal(guidance({rows:[row],slots:0},{...brand,goal:10}).count,0))
test('preço zero não produz divisão inválida',()=>assert.equal(guidance({rows:[],slots:0},{...brand,price:0}).count,null))
test('desempenho do planejamento com mil registros',t=>{
  const p=Array.from({length:1000},(_,i)=>({title:'Post '+i,networks:['facebook'],status:'scheduled',scheduled_at:'2029-12-01T14:00'}))
  const start=performance.now()
  const rows=prepare(plan(brand,cards,'2030-01-01',30,p,'facebook'),cards,brand,[],p,()=>crypto.randomUUID())
  assert.equal(rows.length,30)
  const ms=performance.now()-start
  t.diagnostic('30 dias com 1.000 registros em '+ms.toFixed(1)+' ms')
  assert.ok(ms<2500)
})
const {recommendChannel,overlap}=await import(source('strategy',lib))
test('Helena evita sugerir um vencedor com poucos dados ou empate',()=>{
  assert.equal(recommendChannel([row,{...row,channel:'facebook',paid:1}]),null)
  assert.equal(recommendChannel([{...row,requests:20},{...row,requests:20,channel:'facebook'}]),null)
})
test('recomendação usa pagamentos por reserva e ignora vendas diretas',()=>{
  const choice=recommendChannel([{...row,requests:15,paid:11},{...row,channel:'facebook',requests:20,paid:4},{...row,channel:'direto',requests:99,paid:99}])
  assert.equal(choice.channel,'instagram')
})
test('similaridade desconsidera diferenças de pontuação, acentuação e links',()=>{
 const text='Um convite para pensar na sua decisão com calma hoje. Respire e reflita'
 assert.equal(overlap(text+' https://a.example',text.toUpperCase().replace('DECISÃO','DECISAO')+' #taro'),1)
 assert.equal(overlap(text,'outra pergunta'),0)
})

const {copyDraft,repeatDates,pageDesign,tracked}=await import(lib)
test('recorrência respeita ocupação, limite e virada de ano',()=>{
  const d={when:'2026-12-28T12:00'}
  const dates=repeatDates(d,'2026-12-29',7,3,new Set(['2027-01-05']),0)
  assert.deepEqual(dates.filter(x=>x.free).map(x=>x.when),['2026-12-29T12:00','2027-01-12T12:00'])
  assert.deepEqual(repeatDates(d,'2026-12-29',1,13,new Set()),[])
})
test('cópia tem seu próprio link de conversão e preserva outros links',()=>{
  const d=make()[0]
  d.caption='Texto https://example.org/x '+tracked(brand.url,d.network,contentKey(d),d.when.slice(0,10))
  const copy=copyDraft({...d,approved:true},crypto.randomUUID(),'2031-01-02T13:00')
  assert.ok(copy.caption.startsWith('Texto https://example.org/x '))
  assert.ok(copy.caption.includes('p-'+copy.id+'-2031-01-02'))
  assert.ok(!copy.approved&&d.caption.includes(d.id))
})
test('estilo de página mantém o formato global',()=>{
  const item={design:{layout:'orbit',format:'square'},pageStyles:[null,{layout:'arch',format:'story'}]}
  assert.equal(pageDesign(item,0).layout,'orbit')
  assert.deepEqual(pageDesign(item,1),{layout:'arch',format:'square'})
})

test('recorrência mensal mantém a âncora depois do mês curto',()=>{
  const items=repeatDates({when:'2032-01-31T10:30'},'2032-01-31',30,3,new Set(),0)
  assert.deepEqual(items.map(x=>x.when),['2032-01-31T10:30','2032-02-29T10:30','2032-03-31T10:30'])
})
test('plano estendido tem datas independentes e identidades únicas',()=>{
  for(const days of [15,60,90]){
    const list=prepare(plan(brand,cards,'2031-12-01',days,[],'instagram'),cards,brand,[],[],()=>crypto.randomUUID())
    assert.equal(new Set(list.map(x=>x.id)).size,days)
    assert.equal(new Set(list.map(x=>x.when)).size,days)
  }
})

test('horários personalizados excluem dias pausados e mantêm duas opções distintas',async()=>{
  const {timeSlots}=await import(lib)
  const times=Array.from({length:7},()=>({active:true,first:'',second:'12:00'}))
  const dates=make().slice(0,3)
  times[new Date(dates[0].when).getDay()].active=false
  times[new Date(dates[1].when).getDay()].first='09:00'
  const list=timeSlots(dates,times,'12:00')
  assert.deepEqual(list.map(x=>x.when.slice(11)),['09:00','12:00','12:00'])
})

const {simplify,addTags,contrast,calendarFile}=await import(source('organize'))
test('busca sem acentos e etiquetas em lote preservam as existentes sem duplicar',()=>{
  assert.equal(simplify('  INTUIÇÃO '),'intuicao')
  assert.equal(addTags('Verão, Áries','aries, Lua, lua, , '),'Verão, Áries, Lua')
})
test('contraste entre cores extremas, intermediárias e iguais',()=>{
  assert.equal(contrast('#000000','#ffffff'),21)
  assert.equal(contrast('#888888','#888888'),1)
  assert.ok(contrast('#ffe6b5','#45305d')>4.5)
})
test('agenda exporta o instante certo, mantém linhas curtas e não expõe a legenda',()=>{
  const row={id:'a',title:'A; B,\nBEGIN:VEVENT '+ '☾'.repeat(55),caption:'privado',networks:['facebook'],scheduled_at:'2030-01-01T22:15:00-03:00',status:'draft'}
  const out=calendarFile([row,{...row,scheduled_at:'inválido'}],{draft:{txt:'Rascunho'}})
  assert.ok(out.includes('DTSTART:20300102T011500Z'))
  assert.ok(out.includes('A\\; B\\,\\nBEGIN:VEVENT'))
  assert.ok(!out.includes('privado'))
  assert.ok(out.split('\r\n').every(l=>Buffer.byteLength(l)<=75))
  assert.equal(out.split('\r\nBEGIN:VEVENT\r\n').length,2)
})
