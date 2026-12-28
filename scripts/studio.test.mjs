import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const js=ts.transpileModule(readFileSync('src/marketing/editorial.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {summary,windowDays,retime,replan,compose,freeDays,shift,day}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const now=new Date('2026-12-27T23:16')
const dates=windowDays(day(now))
const post=(i,status='scheduled')=>({networks:['instagram'],status,scheduled_at:shift(day(now),i)+'T23:30'})
const draft={title:'Edição',caption:'Texto manual',script:'Roteiro manual',when:'2026-12-21T12:00',approved:true}
test('janela começa amanhã e vira o ano',()=>{
  assert.deepEqual(dates,['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'])
})
test('exclui hoje e o oitavo dia da contagem',()=>{
  assert.equal(summary([post(0),post(1),post(7),post(8)],now).pending,2)
})
test('conta duas publicações no mesmo dia como uma única data coberta',()=>{
  const stats=summary([post(3),post(3)],now)
  assert.equal(stats.pending,2);assert.equal(stats.gaps.length,6)
})
test('rascunho não é entrega nem cobertura',()=>{
  assert.equal(summary([post(1,'draft')],now).gaps.length,7)
})
test('sem falhas ou lembretes indevidamente contabilizados',()=>{
  const stats=summary([post(1,'failed'),post(2,'partial'),post(3,'published'),{...post(4,'published'),results:{instagram:'ok:12'}}],now)
  assert.equal(stats.published,1);assert.equal(stats.alerts.length,2)
})
test('planejador e resumo usam as mesmas datas agendadas',()=>{
  const rows=[post(0),post(1),post(7),post(8)]
  assert.deepEqual(summary(rows,now).gaps,freeDays(dates,rows,'',day(now)))
})
test('reprogramação preserva conteúdo manual e pula agendamentos',()=>{
  const [r]=replan([draft],[post(1)],now,dates[0])
  assert.deepEqual(r,{...draft,when:'2026-12-29T12:00',approved:false})
})
test('reprogramação preserva rascunho futuro e lixeira',()=>{
  const future={...draft,when:dates[0]+'T08:00'},trash={...draft,trash:true}
  const rows=replan([draft,future,trash],[],now,dates[0])
  assert.equal(rows[0].when,dates[1]+'T12:00');assert.equal(rows[1],future);assert.equal(rows[2],trash)
})
test('mover tudo distribui horários sem interferir na fila',()=>{
  const posts=[post(1)], before=structuredClone(posts)
  const rows=replan([draft,draft],posts,now,dates[0],true)
  assert.deepEqual(rows.map(d=>d.when),[dates[1]+'T12:00',dates[2]+'T12:00'])
  assert.deepEqual(posts,before)
})
test('tema do rascunho permanece mesmo ao mudar a próxima campanha',()=>{
  const brand={theme:'area_love',hour:'14:00',name:'A',service:'Consulta',url:''}
  const r=compose(brand,{slug:'a-lua',name:'A Lua'},dates[0],'instagram',0)
  brand.theme='area_career'
  assert.equal(r.theme,'area_love');assert.match(r.caption,/Relacionamentos/)
})
test('troca de mês atualiza link atribuído e preserva link manual',()=>{
  const item=compose({theme:'area_love',hour:'12:00',url:'https://example.org/?id=123',name:'A',service:'Consulta'},{slug:'a-lua',name:'A Lua'},dates[0],'facebook',0,'Agendar')
  item.caption+=' https://manual.example/teste'
  const r=retime(item,'2027-01-01T10:00')
  assert.match(r.caption,/utm_content=a-lua-2027-01-01/);assert.match(r.caption,/utm_campaign=leitura-2027-01/)
  assert.match(r.caption,/https:\/\/manual.example\/teste/);assert.match(r.caption,/id=123/)
})
test('semana de fevereiro bissexto usa dias locais',()=>{
  assert.equal(windowDays('2028-02-28')[0],'2028-02-29')
})
