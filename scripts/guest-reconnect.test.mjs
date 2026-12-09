import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/webrtc.ts','utf8').replace("import { supabase } from '../lib/supabase'","const supabase=globalThis.__rtcTestSupabase")
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
test('guest presence survives professional reload and event listeners precede subscribe',async()=>{
 const channels=[]
 globalThis.__rtcTestSupabase={channel:()=>{
  const c={handlers:new Map(),subscribed:false,state:{},tracks:0,
   on(kind,{event},handler){assert.equal(this.subscribed,false,'late event registration');this.handlers.set(kind+':'+event,handler);return this},
   subscribe(fn){this.subscribed=true;this.status=fn;fn('SUBSCRIBED');return this},
   async track(){this.tracks++;return 'ok'},
   presenceState(){return this.state},
   send(){return Promise.resolve('ok')},
   sync(state){this.state=state;this.handlers.get('presence:sync')()},
   emit(event,payload){this.handlers.get('broadcast:'+event)?.({payload})}}
  channels.push(c);return c},removeChannel:async()=>{}}
 const {RtcSession}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'))
 let joins=0,leaves=0,admissions=0
 const guest=new RtcSession('fixture','guest',{onRemoteStream:()=>{},onPeerJoined:()=>joins++,onPeerLeft:()=>leaves++})
 guest.onEvent('admitted',()=>admissions++)
 await guest.start({getTracks:()=>[]})
 const c=channels[0]
 c.sync({guest2:[{role:'guest'}]})
 assert.equal(joins,0)
 c.sync({host1:[{role:'host'}]})
 assert.equal(joins,1)
 c.emit('admitted',{senderRole:'guest'})
 c.emit('admitted',{senderRole:'host'})
 assert.equal(admissions,1)
 c.sync({})
 assert.equal(leaves,1)
 c.sync({host2:[{role:'host'}]})
 assert.equal(joins,2)
 c.sync({host3:[{role:'host'}]})
 assert.equal(leaves,2);assert.equal(joins,3)
 c.status('CHANNEL_ERROR')
 assert.equal(leaves,3)
 c.status('SUBSCRIBED')
 await Promise.resolve()
 assert.equal(c.tracks,2)
 c.sync({host3:[{role:'host'}]})
 assert.equal(joins,4)
 await guest.stop()
 delete globalThis.__rtcTestSupabase
})
test('one-click guest entry keeps media behind admission and professional can retry',()=>{
 const guest=readFileSync('src/pages/GuestRoomPage.tsx','utf8')
 const host=readFileSync('src/pages/HostRoomPage.tsx','utf8')
 assert.match(guest,/setPreflight\('ready'\)\s+await join\(stream,shareLocation\)/)
 assert.doesNotMatch(guest,/Solicitar entrada na consulta/)
 assert.ok(guest.indexOf("rtc.onEvent('admitted'")<guest.indexOf('await rtc.start(new MediaStream())'))
 assert.match(guest,/onPeerLeft: \(\) => \{ setPeerHere\(false\); setAdmitted\(false\)/)
 assert.match(guest,/muted=\{!admitted\}/)
 assert.ok(host.indexOf("rtc.onEvent('guest-ready'")<host.indexOf('await rtc.start(stream)'))
 assert.match(host,/Reconectar vídeo/)
 assert.match(host,/setLoadAttempt\(v=>v\+1\)/)
})
