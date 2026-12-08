import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import ts from 'typescript'
import {jsPDF} from 'jspdf'
const compile=(source)=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64')
const chartUrl=compile(readFileSync('src/services/natalChart.ts','utf8').replace('../vendor/astronomy/astronomy.js',pathToFileURL(resolve('src/vendor/astronomy/astronomy.js')).href))
const {natalChart,birthInstant,placement}=await import(chartUrl)
const natalUrl=compile(readFileSync('src/services/natalPdf.ts','utf8').replace("from './natalChart'","from '"+chartUrl+"'"))
const reportSource=readFileSync('src/services/report.ts','utf8')
const reportUrl=compile(reportSource
 .replace("import jsPDF from 'jspdf'","import {jsPDF} from '"+import.meta.resolve('jspdf')+"'")
 .replace(/^import .* from '.\/readingText'$/m,"const defaultScriptConfig={}; const cardNarration=()=>''; const closingText=()=>''; const openingText=()=>''")
 .replace("import('./natalPdf')","import('"+natalUrl+"')")
 .replace('compress: true','compress: false')
 .replace(/doc\.save\('leitura-taro-'[^\n]+\)/,'return doc'))
const {exportReportPdf}=await import(reportUrl)
const details={time:'09:00',utcOffset:'-03:00',city:'São Paulo',state:'SP',country:'Brasil',latitude:'-23.55',longitude:'-46.63'}
test('birth date validates local time and historical UTC offset without assuming a time',()=>{
 assert.equal(birthInstant('2024-03-20',details).toISOString(),'2024-03-20T12:00:00.000Z')
 assert.equal(birthInstant('2024-02-31',details),null)
 assert.equal(birthInstant('2024-03-20',{time:'09:00'}),null)
 assert.equal(birthInstant('2024-03-20',{...details,utcOffset:'+14:30'}),null)
 assert.equal(placement(360).sign,'Áries')
})
test('Astronomy Engine returns geocentric tropical placements at March equinox',()=>{
 const chart=natalChart('2024-03-20',details)
 assert.equal(chart.planets.length,10)
 assert.equal(chart.planets[0].sign,'Áries')
 assert.ok(chart.planets[0].longitude>0&&chart.planets[0].longitude<1)
 assert.equal(chart.houses.length,12)
 assert.equal(chart.houses[0].longitude,chart.ascendant.longitude)
 assert.ok(chart.aspects.length>0)
 const incomplete=natalChart('2024-03-20',{time:'09:00',utcOffset:'-03:00'})
 assert.equal(incomplete.ascendant,null)
 assert.equal(incomplete.houses.length,0)
})
test('actual jsPDF output includes cover, reading, numerology, natal chart and repeated footer',async()=>{
 const session={client_name:'Pessoa Ficticia',started_at:'2026-12-08T12:00:00Z',client_birth_date:'2024-03-20',client_birth_details:details,interest_names:[]}
 const doc=await exportReportPdf(session,'DADOS DO ATENDIMENTO\nReflexao de teste',[],{name:'Profissional Exemplo',phone:'11900000000'})
 const pdf=Buffer.from(doc.output('arraybuffer')).toString('latin1')
 assert.ok(doc.getNumberOfPages()>=2)
 assert.match(pdf,/Autoconhecimento/)
 assert.match(pdf,/Manual de/)
 assert.match(pdf,/Casa 12/)
 assert.match(pdf,/11900000000/)
 assert.ok(pdf.indexOf('Numerologia personalizada')>pdf.indexOf('Reflexao de teste'))
 assert.ok(pdf.indexOf('Mapa astral do consulente')>pdf.indexOf('Numerologia personalizada'))
 assert.match(pdf,/POSI/)
 assert.match(pdf,/Ascendente:/)
 assert.match(pdf,/Os quatro pilares do seu mapa/)
 assert.match(pdf,/Sol em/)
 assert.match(pdf,/Ascendente em/)
 assert.match(pdf,/Lua em/)
 assert.match(pdf,/V.nus em/)
 assert.match(pdf,/Passo 2/)
 assert.match(pdf,/Resultado:/)
 assert.match(pdf,/Pergunta de autoconhecimento/)
 assert.match(pdf,/Seu perfil de autoconhecimento/)
 assert.match(pdf,/Seu signo solar:/)
 assert.match(pdf,/Trabalho, talentos e projetos/)
 assert.match(pdf,/O c.u no momento da sua consulta/)
 assert.match(pdf,/Seu espa.o de reflex.o/)
 assert.ok(pdf.indexOf('Seu perfil de autoconhecimento')>pdf.indexOf('Casa 12'))
 assert.ok((pdf.match(/11900000000/g)||[]).length>=doc.getNumberOfPages())
 assert.match(pdf,/01 \/ 0[2-9]/)
 const missing=await exportReportPdf({...session,client_birth_details:{}},'Leitura de teste')
 const incomplete=Buffer.from(missing.output('arraybuffer')).toString('latin1')
 assert.match(incomplete,/Mapa n.o calculado/)
 assert.doesNotMatch(incomplete,/Ascendente:/)
})
test('report and forms are wired to stored birth data',()=>{
 const source=readFileSync('src/services/report.ts','utf8')
 assert.ok(source.indexOf('appendNatalPdf(doc,s,flow)')>source.indexOf('const numerology=numerologySection(s)'))
 assert.ok(source.indexOf('doc.save(')>source.indexOf('appendNatalPdf(doc,s,flow)'))
 assert.match(readFileSync('src/pages/NewReadingPage.tsx','utf8'),/client_birth_details: birthDetails/)
 assert.match(readFileSync('src/pages/SessionDetailPage.tsx','utf8'),/Salvar dados para o PDF/)
})

test('no ascendant interpretation is fabricated without coordinates',async()=>{
 const session={client_name:'Pessoa Ficticia',started_at:'2026-12-08T12:00:00Z',client_birth_date:'2024-03-20',client_birth_details:{time:'09:00',utcOffset:'-03:00'},interest_names:[]}
 const doc=await exportReportPdf(session,'Leitura de teste')
 const pdf=Buffer.from(doc.output('arraybuffer')).toString('latin1')
 assert.match(pdf,/Ascendente.*n.o calculado/)
 assert.doesNotMatch(pdf,/Ascendente em /)
 assert.match(pdf,/Sol em/)
})
