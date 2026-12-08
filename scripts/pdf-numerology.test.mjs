import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/report.ts','utf8')
const fragment=source.slice(source.indexOf('const numerologyThemes'),source.indexOf('export interface ReportCard'))+'\nexport { numerologySection }'
const js=ts.transpileModule(fragment,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const {numerologySection}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
test('numerology calculates name and birth date for each supplied person',()=>{
 const report=numerologySection({client_name:'Ana Silva',client_birth_date:'1990-01-01',second_person_name:'João Costa',second_person_birth_date:'1989-04-15',interest_names:['Maria Luz','ANA SILVA']}).join('\n')
 assert.match(report,/Ana Silva — Consulente/)
 assert.match(report,/João Costa — Segunda pessoa/)
 assert.match(report,/Maria Luz — Pessoa de interesse/)
 assert.equal((report.match(/Número do Caminho de Vida:/g)||[]).length,2)
 assert.equal((report.match(/Número de Expressão:/g)||[]).length,3)
 assert.match(report,/Número do Caminho de Vida: 3/)
 assert.match(report,/sem caráter científico ou preditivo/)
})
test('missing or impossible birth dates never generate a life path',()=>{
 const report=numerologySection({client_name:'Pessoa Exemplo',client_birth_date:'2001-02-31',interest_names:[]}).join('\n')
 assert.doesNotMatch(report,/Número do Caminho de Vida:/)
})
test('export appends numerology after the reading and before saving the single PDF',()=>{
 const start=source.indexOf('const numerology=numerologySection(s)')
 const reading=source.indexOf("for(const raw of reportText.split")
 assert.ok(reading>=0 && start>reading)
 assert.ok(source.indexOf("flow.heading('02  /  Numerologia personalizada'",start)>start)
 assert.ok(source.indexOf('appendNatalPdf(doc,s,flow)',start)>start)
 assert.ok(source.indexOf('doc.save(',start)>start)
 assert.doesNotMatch(source.slice(start,source.indexOf('appendNatalPdf(doc,s,flow)')),/doc\.addPage\(/)
})

test('calculation trace agrees with the result, including master numbers and accents',()=>{
 const report=numerologySection({client_name:'Ána',client_birth_date:'1990-01-01',interest_names:[]}).join('\n')
 assert.match(report,/Número de Expressão: 7/)
 assert.match(report,/A\(1\) \+ N\(5\) \+ A\(1\)/)
 assert.match(report,/Passo 2 — Soma: 1 \+ 5 \+ 1 = 7/)
 assert.match(report,/Resultado: 7/)
 assert.match(report,/Número do Caminho de Vida: 3/)
 assert.match(report,/2 \+ 1 = 3/)
 const master=numerologySection({client_name:'IR',interest_names:[]}).join('\n')
 assert.match(master,/Número de Expressão: 9/)
 const eleven=numerologySection({client_name:'KAQ',interest_names:[]}).join('\n')
 assert.match(eleven,/Número de Expressão: 11/)
 assert.match(eleven,/Resultado: 11/)
})
