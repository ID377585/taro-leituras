import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
const host=readFileSync('src/pages/HostRoomPage.tsx','utf8')
const rtc=readFileSync('src/services/webrtc.ts','utf8')

test('sala de espera mostra horario profissional e contagem regressiva',()=>{
  assert.match(guest,/practitioner_name/)
  assert.match(guest,/O atendimento começa em/)
  assert.match(guest,/formatRemaining/)
})
test('preflight verifica camera microfone som e conexao',()=>{
  assert.match(guest,/Iniciar minha Consulta/)
  assert.match(guest,/Ao clicar no botão acima você entrará automaticamente na sala de espera\. A consulta de Tarot só iniciará quando seu áudio e vídeo forem aceitos para o uso na Video Chamada\./)
  assert.match(guest,/await getCamera\(\)/)
  assert.match(guest,/AudioContext/)
  assert.match(guest,/fetch\('\/index\.html\?preflight='/)
})
test('entrada do consulente exige admissao do profissional',()=>{
  assert.match(guest,/guest-ready/)
  assert.match(guest,/onEvent\('admitted'/)
  assert.match(host,/Iniciar Consulta/)
  assert.match(host,/notify\('admitted'/)
})
test('chat de suporte existe nos dois lados',()=>{
  assert.match(guest,/usePrivateSessionChat/)
  assert.match(host,/usePrivateSessionChat/)
  assert.match(guest,/SessionChat/)
  assert.match(host,/SessionChat/)
})
test('reconexao continua automatica e adiciona tracks apos admissao',()=>{
  assert.match(rtc,/scheduleReconnect/)
  assert.match(rtc,/this\.pc\.addTrack\(track, stream\)/)
})
test('cartas continuam visiveis ao consulente sem teleprompter',()=>{
  assert.match(guest,/<GuestCardDrawer/)
  assert.match(readFileSync('src/components/GuestCardDrawer.tsx','utf8'),/Expandir cartas reveladas/)
  assert.match(host,/notify\('cards-state'/)
})
