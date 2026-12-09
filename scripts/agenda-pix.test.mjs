import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import ts from 'typescript'
const source=readFileSync('src/services/pix.ts','utf8').replace('../vendor/pix/qrcode.mjs',pathToFileURL(resolve('src/vendor/pix/qrcode.mjs')).href)
const lib=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'))
const {default:qrcode}=await import('../src/vendor/pix/qrcode.mjs')
test('Pix supports three key types and validates CRC16 standard vector',()=>{
 assert.equal(lib.crc16('123456789'),'29B1')
 assert.equal(lib.normalizePixKey('random','123E4567-E12B-12D1-A456-426655440000'),'123e4567-e12b-12d1-a456-426655440000')
 assert.equal(lib.normalizePixKey('phone','(11) 99999-9999'),'+5511999999999')
 assert.equal(lib.normalizePixKey('cpf','529.982.247-25'),'52998224725')
 assert.equal(lib.normalizePixKey('cpf','11111111111'),null)
 assert.equal(lib.normalizePixKey('cpf','52998224726'),null)
 assert.equal(lib.normalizePixKey('random','invalid'),null)
})
test('static BR Code is generated locally and includes recipient and valid QR matrix',()=>{
 const key='123e4567-e12b-12d1-a456-426655440000'
 const payload=lib.pixPayload({key_type:'random',pix_key:key,recipient_name:'João de Teste',recipient_city:'São Paulo'})
 assert.ok(payload.startsWith('00020126580014br.gov.bcb.pix0136'+key))
 assert.match(payload,/59013|5913JOAO DE TESTE/)
 assert.match(payload,/6009SAO PAULO/)
 assert.equal(payload.slice(-4),lib.crc16(payload.slice(0,-4)))
 const qr=qrcode(0,'M');qr.addData(payload,'Byte');qr.make()
 assert.ok(qr.getModuleCount()>21)
 assert.equal(qr.isDark(0,0),true)
})
test('WhatsApp opens only after successful publication with actual Guest invitation and simplified card',()=>{
 const c=readFileSync('src/components/ConsultationCalendar.tsx','utf8')
 assert.ok(c.indexOf('const result=await onPublish(')<c.indexOf('tab.location.href=url'))
 assert.match(c,/if\(!result\)\{tab\?\.close\(\);return\}/)
 assert.match(c,/directConsultationMessage\(day,selectedTime,result/)
 assert.doesNotMatch(c,/Envio ao cliente|Enviar somente a chave Pix|Enviar Pix Copia e Cola/)
 assert.ok(c.indexOf('WhatsApp do cliente (opcional)')<c.indexOf('<form onSubmit={publish}>'))
 assert.doesNotMatch(c,/>Compartilhar no WhatsApp<|>Copiar data e horário</)
 assert.equal(lib.whatsappTarget('(11) 99999-9999'),'5511999999999')
 assert.equal(lib.whatsappTarget('123'),null)
 assert.match(readFileSync('src/pages/AccountSettingsPage.tsx','utf8'),/<ProfessionalPixForm/)
 assert.doesNotMatch(readFileSync('src/components/ProfessionalDirectory.tsx','utf8'),/pix_key|professional_pix_settings/)
})
