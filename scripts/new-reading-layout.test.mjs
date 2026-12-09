import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('new reading places scheduling immediately after modality and before client details',()=>{
 const page=readFileSync('src/pages/NewReadingPage.tsx','utf8')
 const type=page.indexOf('Tipo de leitura')
 const schedule=page.indexOf('<h3>Agendamento da consulta</h3>')
 const client=page.indexOf('>Consulente principal<')
 assert.ok(type>=0&&type<schedule&&schedule<client)
 assert.doesNotMatch(page,/O cliente nunca recebe dados internos|<PublicDescription/)
 assert.match(page,/<ConsultationCalendar/)
 assert.match(page,/<BirthDetailsFields/)
 assert.match(page,/create_reading_with_schedule/)
 assert.match(page,/directConsultationMessage/)
 assert.match(page,/<PixPreview/)
})
