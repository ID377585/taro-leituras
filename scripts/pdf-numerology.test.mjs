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
