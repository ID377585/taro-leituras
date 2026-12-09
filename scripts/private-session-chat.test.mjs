import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const read=p=>readFileSync(p,'utf8')
const source=read('src/services/privateSessionChat.ts')
const code=source.slice(source.indexOf('export const formatConsultationDuration'),source.indexOf('export function usePrivateSessionChat'))
const {consultationClock,formatConsultationDuration}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'))
test('shared consultation timer counts down 10 seconds and highlights at exactly 45 minutes',()=>{
 const start='2026-12-09T15:00:10.000Z',t=Date.parse(start)
 assert.equal(consultationClock(null,t),null)
 assert.equal(consultationClock(start,t-10000).label,'10')
 assert.equal(consultationClock(start,t-1000).label,'1')
 assert.equal(consultationClock(start,t).label,'0:00:00')
 assert.equal(consultationClock(start,t+2699999).highlight,false)
 assert.equal(consultationClock(start,t+2700000).label,'0:45:00')
 assert.equal(consultationClock(start,t+2700000).highlight,true)
 assert.equal(formatConsultationDuration(3601),'1:00:01')
})
test('both participants use persisted chat and unread counter',()=>{
 for(const path of ['src/pages/GuestRoomPage.tsx','src/pages/HostRoomPage.tsx']){
  const c=read(path)
  assert.match(c,/usePrivateSessionChat/)
  assert.match(c,/ConsultationTimer/)
  assert.match(c,/chat-unread/)
  assert.match(c,/notify\('chat-updated'/)
 }
 assert.match(read('src/components/SessionChat.tsx'),/m.sender===side\?'Eu'/)
 assert.match(read('src/components/SessionChat.tsx'),/type="file"/)
 assert.match(source,/10485760/)
 assert.match(source,/session-chat-private/)
})
test('guest location is opt-in and historical data is kept private',()=>{
 const g=read('src/components/GuestLocationCapture.tsx')
 const guest=read('src/pages/GuestRoomPage.tsx')
 const api=read('supabase/functions/session-chat-private/index.ts')
 assert.match(g,/await new Promise<GeolocationPosition>/)
 assert.ok(g.indexOf('getCurrentPosition')<g.indexOf('consent:true'))
 assert.match(g,/getCurrentPosition/)
 assert.doesNotMatch(g,/watchPosition/)
 assert.match(guest,/testDevices\(true\)/)
 assert.match(guest,/testDevices\(false\)/)
 assert.match(guest,/shareLocation&&!locationAttempt.current/)
 assert.doesNotMatch(guest,/<GuestLocationCapture|Autorizo compartilhar minha localização/)
 assert.match(guest,/Entrar sem compartilhar localização/)
 assert.match(api,/get_guest_session/)
 assert.match(api,/user.id===s.created_by/)
 assert.match(api,/b.consent!==true/)
 assert.match(api,/createSignedUrl\(m.file_path,60/)
 assert.match(api,/eq\('session_id',id\)/)
 assert.match(read('src/pages/SessionDetailPage.tsx'),/<ConsultationHistory/)
 const v=JSON.parse(read('vercel.json'))
 assert.match(v.headers.find(h=>h.source==='/sala/(.*)').headers.find(h=>h.key==='Permissions-Policy').value,/geolocation=\(self\)/)
})

test('native location denial never sends coordinates; successful permission saves only once per call',async()=>{
 const source=read('src/components/GuestLocationCapture.tsx').replace("import {sessionChatApi} from '../services/privateSessionChat'","")
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace('export async function','async function')
 const calls=[]
 const run=new Function('navigator','sessionChatApi',js+'\nreturn captureGuestLocation')
 const api=async(...args)=>{calls.push(args)}
 const denied=run({geolocation:{getCurrentPosition:(_ok,fail)=>fail({code:1})}},api)
 assert.match(await denied('session','token'),/não compartilhada/)
 assert.equal(calls.length,0)
 const granted=run({geolocation:{getCurrentPosition:ok=>ok({coords:{latitude:1,longitude:2,accuracy:10}})}},api)
 assert.match(await granted('session','token'),/registrada/)
 assert.equal(calls.length,1)
 assert.deepEqual(calls[0][3],{consent:true,latitude:1,longitude:2,accuracy_m:10,address:'',house_number:'',postal_code:''})
})
