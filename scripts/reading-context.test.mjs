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

test('script variants preserve all themes and respect symbolic context',()=>{
  const base=engine.defaultScriptConfig
  const config=engine.normalizeScriptConfig({opening_style:'acolhedor',card_style:'dialogo',closing_style:'pratico',theme_order:'familia',zodiac_enabled:false})
  assert.equal(engine.orderedTopics(config)[0][0],'Família')
  for(const order of ['standard','afetivo','familia','pratico']){
    const cfg={...config,theme_order:order}
    for(const count of [1,3,5,7,10,15,78]){
      const all=Array.from({length:count},(_,i)=>engine.topicsForPosition(i+1,count,cfg)).flat()
      assert.equal(new Set(all.map(t=>t[0])).size,26)
      assert.equal(all.length,26)
    }
  }
  const s={client_name:'Mariana Exemplo',client_birth_date:'1990-03-21'}
  const card={name:'A Estrela',arcana:'maior',extra:{}}
  assert.match(engine.openingText(s,'',3,50,base),/Áries/)
  assert.doesNotMatch(engine.openingText(s,'',3,50,config),/Áries/)
  assert.match(engine.openingText(s,'',3,50,config),/seja bem-vindo/)
  assert.match(engine.cardNarration(s,card,false,null,3,50,config),/Qual associação/)
  assert.match(engine.closingText(s,config),/pequeno passo/)
  assert.deepEqual(engine.normalizeScriptConfig({opening_style:'free text',theme_order:'invalid'}),base)
})
test('library routes, history and host integration are restricted and wired',()=>{
  const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
  const layout=readFileSync(new URL('../src/components/Layout.tsx',import.meta.url),'utf8')
  const host=readFileSync(new URL('../src/pages/HostRoomPage.tsx',import.meta.url),'utf8')
  const report=readFileSync(new URL('../src/services/report.ts',import.meta.url),'utf8')
  const library=readFileSync(new URL('../src/services/scriptLibrary.ts',import.meta.url),'utf8')
  const admin=readFileSync(new URL('../src/pages/ScriptLibraryAdminPage.tsx',import.meta.url),'utf8')
  assert.match(app,/path="\/biblioteca-de-roteiros" element=\{<AdminOnly>/)
  assert.match(layout,/isAdmin && <><NavLink to="\/biblioteca-de-roteiros"/)
  assert.match(host,/getActiveScript\(\)/)
  assert.match(host,/buildSessionReport\(s, drawn, cardById, rt, scriptConfig\)/)
  assert.match(report,/closingText\(s, config\)/)
  assert.match(library,/\.insert\(\{\.\.\.normalizeScriptConfig\(config\),card_count:cardCount\}\)/)
  assert.doesNotMatch(library,/\.update\(|\.delete\(/)
  assert.match(admin,/Mariana Exemplo/)
  assert.match(admin,/profile\?\.role !== 'admin'/)
})

test('editable fictitious preview persists separately from live script',()=>{
  const admin=readFileSync(new URL('../src/pages/ScriptLibraryAdminPage.tsx',import.meta.url),'utf8')
  const storage=readFileSync(new URL('../src/services/previewDrafts.ts',import.meta.url),'utf8')
  const host=readFileSync(new URL('../src/pages/HostRoomPage.tsx',import.meta.url),'utf8')
  const library=readFileSync(new URL('../src/services/scriptLibrary.ts',import.meta.url),'utf8')
  const sql=readFileSync(new URL('../supabase/migrations/20261208050045_reading_preview_drafts.sql',import.meta.url),'utf8')
  for(const field of ['opening_text','closing_text']){
    assert.ok(admin.includes('value={preview.'+field+'}'))
    assert.ok(admin.includes("editPreview('"+field+"'"))
    assert.ok(storage.includes(field+': draft.'+field))
  }
  assert.match(admin,/Salvar alterações/)
  assert.match(admin,/await savePreviewDraft\(preview\)/)
  assert.match(admin,/await loadPreviewDraft\(size\)/)
  assert.match(admin,/preview\.card_texts\.map/)
  assert.match(admin,/editCard\(index,e\.target\.value\)/)
  assert.match(storage,/card_texts: draft\.card_texts/)
  assert.match(storage,/query\.eq\('card_count', count\)/)
  assert.match(storage,/\.insert\(payload\)\.select\(fields\)\.single\(\)/)
  assert.match(sql,/enable row level security/)
  assert.match(sql,/owner_id=\(select auth.uid\(\)\)/)
  assert.match(sql,/p.role='admin'/)
  assert.doesNotMatch(host+library,/reading_preview_drafts|previewDrafts/)
})

const positionsSource = readFileSync(new URL('../src/services/previewPositions.ts', import.meta.url), 'utf8')
const positionsCompiled = ts.transpileModule(positionsSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const positions = await import('data:text/javascript;base64,'+Buffer.from(positionsCompiled).toString('base64'))
test('all 15 card positions can be stored and recovered without replacing independent edits',()=>{
  assert.deepEqual(positions.previewCardCounts,Array.from({length:15},(_,i)=>i+1))
  for(const count of positions.previewCardCounts){
    const generated=Array.from({length:count},(_,i)=>'Generated '+(i+1))
    assert.equal(positions.completePreviewCards(null,'Legacy first',generated).length,count)
    assert.equal(positions.completePreviewCards(null,'Legacy first',generated)[0],'Legacy first')
    const edited=generated.map((_,i)=>i===0?'':('Edited '+(i+1)))
    assert.deepEqual(positions.completePreviewCards(edited,'legacy',generated),edited)
    assert.deepEqual(positions.completePreviewCards(null,null,generated),generated)
  }
})
test('database supports 15 positions without rewriting legacy drafts',()=>{
  const sql=readFileSync(new URL('../supabase/migrations/20261208050754_reading_preview_positions.sql',import.meta.url),'utf8')
  assert.match(sql,/card_count between 1 and 15/)
  assert.match(sql,/cardinality\(card_texts\)=card_count/)
  assert.match(sql,/card_texts is null or/)
  assert.doesNotMatch(sql,/update public\.reading_preview_drafts/i)
})

test('catalogue allows independent count and positions from 1 to 15',()=>{
  const page=readFileSync(new URL('../src/pages/ReadingTypesAdminPage.tsx',import.meta.url),'utf8')
  assert.match(page,/length:15/)
  assert.match(page,/card_count: editCount/)
  assert.match(page,/positions: sizedPositions\(editPositions,editCount\)/)
})
test('session uses frozen spread and approved script, and refuses incomplete completion',()=>{
  const host=readFileSync(new URL('../src/pages/HostRoomPage.tsx',import.meta.url),'utf8')
  const migration=readFileSync(new URL('../supabase/migrations/20261208051744_freeze_reading_spread_progress.sql',import.meta.url),'utf8')
  const scoped=readFileSync(new URL('../supabase/migrations/20261208051807_reviewed_script_by_spread_count.sql',import.meta.url),'utf8')
  assert.match(host,/sessionRow\.spread_card_count/)
  assert.match(host,/normalizeScriptConfig\(sessionRow\.spread_script_config\)/)
  assert.match(host,/if \(!positions.length \|\| nextPosition\)/)
  assert.match(migration,/generate_series\(1,v_total\)/)
  assert.match(migration,/Ainda existem cartas pendentes/)
  assert.match(migration,/v_next_pos is null/)
  assert.match(scoped,/card_count is null or card_count=t.card_count/)
  assert.doesNotMatch(migration+scoped,/reading_preview_drafts/)
})

test('reviewed interludes appear only at the assigned stage and do not use arbitrary drafts',()=>{
  const c=engine.normalizeScriptConfig({interlude_ids:['deck','humor_hermit','kindness','pause']})
  const s={client_name:'Exemplo',client_birth_date:'1990-03-21'}
  const card={name:'A Estrela',arcana:'maior',extra:{}}
  assert.match(engine.openingText(s,'',2,50,c),/78 cartas/)
  assert.match(engine.cardNarration(s,card,false,{index:1,name:'Carta 1'},2,50,c),/modo não perturbe/)
  assert.doesNotMatch(engine.cardNarration(s,card,false,{index:2,name:'Carta 2'},2,50,c),/modo não perturbe/)
  assert.match(engine.closingText(s,c),/beber água/)
  assert.deepEqual(engine.normalizeScriptConfig({interlude_ids:['texto arbitrário','deck']}).interlude_ids,['','deck'])
  assert.doesNotMatch(engine.openingText(s,'',2,50,engine.defaultScriptConfig),/78 cartas/)
})
test('interludes are persisted by spread and snapshotted without publishing private drafts',()=>{
  const admin=readFileSync(new URL('../src/pages/ScriptLibraryAdminPage.tsx',import.meta.url),'utf8')
  const lib=readFileSync(new URL('../src/services/scriptLibrary.ts',import.meta.url),'utf8')
  const sql=readFileSync(new URL('../supabase/migrations/20261208053523_reviewed_reading_interludes.sql',import.meta.url),'utf8')
  assert.match(admin,/interludeOptions\.map/)
  assert.match(lib,/card_count,interlude_ids/)
  assert.match(sql,/cardinality\(interlude_ids\)=card_count\+2/)
  assert.match(sql,/to_jsonb\(v.interlude_ids\)/)
  assert.doesNotMatch(sql,/reading_preview_drafts/)
})
