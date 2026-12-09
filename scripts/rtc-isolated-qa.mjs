import {spawn} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import ts from 'typescript'
const dir=await mkdtemp(join(tmpdir(),'taro-rtc-qa-'))
const browser=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let ws
try{
 let port
 for(let i=0;i<60;i++){try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break}catch{}await sleep(250)}
 if(!port)throw Error('isolated browser unavailable')
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl)
 await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej})
 const source=(await readFile('src/services/webrtc.ts','utf8')).replace(/^import .*from ['"].*['"]$/gm,'').replace(/const ICE_SERVERS:[\s\S]*?= \[[\s\S]*?\n\]/,'const ICE_SERVERS: RTCIceServer[] = []')
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^export /gm,'')
 const mock=`
 const channels=new Map()
 class Channel{
  constructor(room,config){this.room=room;this.key=config.config.presence.key;this.handlers=[];this.meta=null}
  on(kind,filter,fn){this.handlers.push({kind,filter,fn});return this}
  subscribe(cb){queueMicrotask(()=>cb('SUBSCRIBED'))}
  presenceState(){return Object.fromEntries((channels.get(this.room)||[]).filter(c=>c.meta).map(c=>[c.key,[c.meta]]))}
  sync(){for(const c of channels.get(this.room)||[])for(const h of c.handlers)if(h.kind==='presence'&&h.filter.event==='sync')queueMicrotask(h.fn)}
  async track(meta){this.meta=meta;this.sync();return 'ok'}
  async send(msg){for(const c of channels.get(this.room)||[])if(c!==this)for(const h of c.handlers)if(h.kind==='broadcast'&&h.filter.event===msg.event)queueMicrotask(()=>h.fn({payload:msg.payload}));return 'ok'}
 }
 const supabase={channel(room,config){const c=new Channel(room,config);channels.set(room,[...(channels.get(room)||[]),c]);return c},async removeChannel(c){channels.set(c.room,(channels.get(c.room)||[]).filter(x=>x!==c));c.sync();return 'ok'}}
 `
 const qa=`
 (async()=>{
  const rooms=[],tracks=[],timers=[],videos=[]
  try{
   for(let i=0;i<5;i++){
    const endpoints=[]
    for(const role of ['host','guest']){
     const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;const ctx=canvas.getContext('2d');let n=0
     const draw=()=>{ctx.fillStyle=role==='host'?'#775533':'#335577';ctx.fillRect(0,0,160,90);ctx.fillStyle='white';ctx.fillText(String(i)+' '+String(n++),10,30)}
     draw();timers.push(setInterval(draw,100));const stream=canvas.captureStream(10);tracks.push(...stream.getTracks())
     const video=document.createElement('video');video.muted=true;video.playsInline=true;document.body.append(video);videos.push(video)
     const rec={role,connected:false,remote:false,events:[]}
     rec.rtc=new RtcSession('isolated-qa-'+i,role,{onState:s=>{if(s==='connected')rec.connected=true},onRemoteStream:s=>{rec.remote=true;video.srcObject=s;video.play().catch(()=>{})}})
     rec.rtc.onEvent('reading-card',p=>rec.events.push(p.room));rec.stream=stream;rec.video=video;endpoints.push(rec)
    }
    rooms.push(endpoints)
   }
   await Promise.all(rooms.flat().map(r=>r.rtc.start(r.stream)))
   const deadline=Date.now()+22000
   while(Date.now()<deadline&&!rooms.flat().every(r=>r.connected&&r.remote&&r.video.readyState>=2))await new Promise(r=>setTimeout(r,200))
   rooms.forEach((pair,i)=>pair[0].rtc.notify('reading-card',{room:i}))
   await new Promise(r=>setTimeout(r,250))
   const passed=rooms.filter((pair,i)=>pair.every(r=>r.connected&&r.remote&&r.video.readyState>=2)&&pair[1].events.length===1&&pair[1].events[0]===i&&pair[0].events.length===0).length
   return {rooms:rooms.length,passed,videoEndpoints:rooms.flat().filter(r=>r.connected&&r.remote&&r.video.readyState>=2).length,isolatedReadingSignals:rooms.filter((p,i)=>p[1].events.length===1&&p[1].events[0]===i).length,network:'local mock signaling; no TURN or live clients'}
  }finally{await Promise.allSettled(rooms.flat().map(r=>r.rtc.stop()));tracks.forEach(t=>t.stop());timers.forEach(clearInterval);videos.forEach(v=>v.remove())}
 })()
 `
 const result=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('RTC timeout')),35000)
  ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id===1){clearTimeout(timer);if(x.error||x.result?.exceptionDetails)reject(Error('Browser QA failed'));else resolve(x.result.result.value)}}
  ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:mock+'\n'+compiled+'\n'+qa,awaitPromise:true,returnByValue:true}}))
 })
 console.log(JSON.stringify(result));if(result.passed!==5)process.exitCode=1
}finally{ws?.close();browser.kill('SIGTERM');await sleep(500);await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:150})}
