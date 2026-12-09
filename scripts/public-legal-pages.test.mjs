import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('institutional pages are static public HTML with direct routes before the SPA fallback',()=>{
 const config=JSON.parse(readFileSync('vercel.json','utf8'))
 const footer=readFileSync('src/components/PublicBrand.tsx','utf8')
 for(const [slug,title] of [['atendimento','Atendimento ao cliente'],['politica-de-privacidade','Política de Privacidade'],['termos-de-servico','Termos de Serviço']]){
  const html=readFileSync('public/'+slug+'.html','utf8')
  assert.ok(html.includes('<h1>'+title+'</h1>'))
  assert.ok(html.includes('mailto:id377585@gmail.com'))
  assert.ok(html.includes('https://taro-leituras.vercel.app/'+slug))
  assert.ok(footer.includes('href="/'+slug+'"'))
  const index=config.rewrites.findIndex(r=>r.source==='/'+slug&&r.destination==='/'+slug+'.html')
  assert.ok(index>=0&&index<config.rewrites.findIndex(r=>r.source==='/(.*)'))
  assert.doesNotMatch(html,/<script\b|<form\b/)
 }
})
