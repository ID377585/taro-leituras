import test from 'node:test'
import assert from 'node:assert/strict'
import handler,{speak} from '../api/narracao.mjs'
test('voz em português gera WAV com dados e rejeita texto excessivo ou links',()=>{
 const wav=speak('A carta da Lua. Faça uma pausa. O que você sabe?')
 assert.equal(wav.subarray(0,4).toString(),'RIFF')
 assert.equal(wav.subarray(8,12).toString(),'WAVE')
 assert.ok(wav.length>44000)
 assert.throws(()=>speak('x'.repeat(321)))
 assert.throws(()=>speak('https://example.com'))
})
test('narrador exige autenticação e POST',async()=>{
 const res={setHeader(){},status(code){this.code=code;return this},end(){return this.code}}
 assert.equal(await handler({method:'GET'},res),405)
 assert.equal(await handler({method:'POST',headers:{}},res),401)
})

import {longSpeech,allowedVoice} from '../api/narracao.mjs'
test('une vários segmentos em um WAV com cabeçalho íntegro',()=>{
  const out=longSpeech('Hoje vamos observar a carta e refletir em silêncio. '.repeat(8))
  assert.equal(out.readUInt32LE(4),out.length-8)
  assert.equal(out.readUInt32LE(40),out.length-44)
  assert.equal(out.toString('ascii',36,40),'data')
})
test('voz externa depende de vínculo explícito por perfil',()=>{
  const map=JSON.stringify({userA:'test_voice_01'})
  assert.equal(allowedVoice('userB',map),null)
  assert.equal(allowedVoice('userA',map),'test_voice_01')
  assert.equal(allowedVoice('userA','bad'),null)
})
