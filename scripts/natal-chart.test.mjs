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
const {appendNatalPdf}=await import(compile(readFileSync('src/services/natalPdf.ts','utf8').replace("from './natalChart'","from '"+chartUrl+"'")))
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
test('actual jsPDF output includes natal chart after reading and numerology',()=>{
 const doc=new jsPDF()
 doc.text('LEITURA DE TARO',18,20)
 doc.addPage()
 doc.text('NUMEROLOGIA PERSONALIZADA',18,20)
 appendNatalPdf(doc,{client_name:'Pessoa ficticia',client_birth_date:'2024-03-20',client_birth_details:details})
 const pdf=Buffer.from(doc.output('arraybuffer')).toString('latin1')
 assert.ok(doc.getNumberOfPages()>=3)
 assert.ok(pdf.indexOf('MAPA ASTRAL DO CONSULENTE')>pdf.indexOf('NUMEROLOGIA PERSONALIZADA'))
 assert.match(pdf,/POSI/)
 assert.match(pdf,/Ascendente:/)
 const missing=new jsPDF()
 appendNatalPdf(missing,{client_name:'Pessoa ficticia',client_birth_date:'1990-01-01'})
 const incomplete=Buffer.from(missing.output('arraybuffer')).toString('latin1')
 assert.match(incomplete,/Mapa n.o calculado/)
 assert.doesNotMatch(incomplete,/Ascendente:/)
})
test('report and forms are wired to stored birth data',()=>{
 const source=readFileSync('src/services/report.ts','utf8')
 assert.ok(source.indexOf('appendNatalPdf(doc,s)')>source.indexOf('const numerology = numerologySection(s)'))
 assert.ok(source.indexOf('doc.save(')>source.indexOf('appendNatalPdf(doc,s)'))
 assert.match(readFileSync('src/pages/NewReadingPage.tsx','utf8'),/client_birth_details: birthDetails/)
 assert.match(readFileSync('src/pages/SessionDetailPage.tsx','utf8'),/Salvar dados para o PDF/)
})
