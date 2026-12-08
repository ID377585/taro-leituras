import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/services/readingText.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const engine = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))
test('all themes are distributed exactly once', () => {
  for (const count of [1,2,3,5,7,10,12,21,30,78]) {
    const topics = Array.from({length:count},(_,i)=>engine.topicsForPosition(i+1,count)).flat()
    assert.equal(topics.length,26)
    assert.equal(new Set(topics.map(t=>t[0])).size,26)
    const b=engine.consultationBudget(count,50)
    assert.ok(Math.abs(b.opening+b.perCard*count+b.closing-50)<0.001)
  }
})
test('zodiac boundaries and invalid dates', () => {
  assert.equal(engine.zodiacTheme('1990-03-20').name,'Peixes')
  assert.equal(engine.zodiacTheme('1990-03-21').name,'Áries')
  assert.equal(engine.zodiacTheme('1990-12-22').name,'Capricórnio')
  assert.equal(engine.zodiacTheme('1990-02-31'),null)
  assert.equal(engine.zodiacTheme(null),null)
})
test('card interpretation and reversal remain distinct', () => {
  const card={name:'A Lua',arcana:'maior',suit:null,number:18,script_text:'UNTRUSTED_SCRIPT'}
  const s={client_name:'Mariana',client_birth_date:'1990-03-21',second_person_name:'Pessoa fictícia'}
  const position={index:1,name:'Situação',description:'Contexto'}
  const normal=engine.cardNarration(s,card,false,position,3,50)
  const reversed=engine.cardNarration(s,card,true,position,3,50)
  assert.match(normal,/incerteza e imaginação/)
  assert.match(reversed,/invertida/)
  assert.doesNotMatch(normal,/UNTRUSTED_SCRIPT/)
  assert.notEqual(normal,reversed)
  assert.match(engine.openingText(s,''),/Mariana/)
})
test('all host paths and report use the configured count',()=>{
  const host=readFileSync(new URL('../src/pages/HostRoomPage.tsx',import.meta.url),'utf8')
  const report=readFileSync(new URL('../src/services/report.ts',import.meta.url),'utf8')
  assert.equal((host.match(/cardNarration\([^\n]+card_count/g)||[]).length,3)
  assert.match(report,/cardNarration\([^\n]+card_count/)
})

const contextSource = readFileSync(new URL('../src/services/readingContext.ts', import.meta.url), 'utf8')
const contextCompiled = ts.transpileModule(contextSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const ctx = await import('data:text/javascript;base64,' + Buffer.from(contextCompiled).toString('base64'))
test('declared relationships only; no names, arbitrary claims or guessed relationships', () => {
  const data = [{name:'Cliente fictício',relationships:['Pai','Pai','Amiga','Ex-namorado','texto não reconhecido']},null,{relationships:'Mãe'}]
  const groups = ctx.relationshipContext(data)
  assert.deepEqual(groups.map(g=>g.relationships),[['Pai'],['Ex-namorado'],['Amiga']])
  assert.doesNotMatch(JSON.stringify(groups), /Cliente fictício|texto não reconhecido/)
  assert.deepEqual(ctx.relationshipContext(null),[])
})
test('admin library accepts only reviewed topics', () => {
  assert.equal(engine.reflectionTopics.length,26)
  assert.equal(engine.approvedReflection({reflection_topic:'Família'})[0],'Família')
  assert.equal(engine.approvedReflection({reflection_topic:'invalid arbitrary content'}),null)
  const card = {name:'A Lua',arcana:'maior',extra:{reflection_topic:'Família'}}
  const s={client_name:'Teste'}
  const text = engine.cardNarration(s,card,false,{index:1,name:'Situação'},5,50)
  assert.match(text,/Reflexão complementar \(opcional\) — Família/)
  assert.doesNotMatch(engine.cardNarration(s,{...card,extra:{reflection_topic:'invalid arbitrary content'}},false,null),/invalid arbitrary content/)
})
test('bookmarks are independent and store only numeric offsets', () => {
  const data=new Map()
  const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
  const a=ctx.bookmarkKey('owner-a','session-a')
  const b=ctx.bookmarkKey('owner-a','session-b')
  const c=ctx.bookmarkKey('owner-b','session-a')
  ctx.saveBookmark(store,a,123.6)
  assert.equal(ctx.readBookmark(store,a),124)
  assert.equal(ctx.readBookmark(store,b),0)
  assert.equal(ctx.readBookmark(store,c),0)
  ctx.saveBookmark(store,a,NaN)
  assert.equal(ctx.readBookmark(store,a),124)
  store.setItem(b,'Infinity')
  assert.equal(ctx.readBookmark(store,b),0)
  ctx.clearBookmark(store,a)
  assert.equal(ctx.readBookmark(store,a),0)
})
test('bookmark wiring and declared context remain in the host room',()=>{
  const host=readFileSync(new URL('../src/pages/HostRoomPage.tsx',import.meta.url),'utf8')
  const guest=readFileSync(new URL('../src/pages/GuestRoomPage.tsx',import.meta.url),'utf8')
  assert.match(host,/readBookmark\(store, key\)/)
  assert.match(host,/saveBookmark\(store, key, el\.scrollTop\)/)
  assert.match(host,/clearBookmark\(window\.localStorage, key\)/)
  assert.match(host,/\.eq\('created_by', sessionRow\.created_by\)/)
  assert.doesNotMatch(guest,/declaredRelationships|readBookmark/)
})
