import {useEffect,useRef,useState} from 'react'
import {download} from './Collections'

export default function Recorder({script,narrate,upload,notify}:{script:string,narrate:(f:File)=>void,upload:(f:File)=>Promise<void>,notify:(s:string)=>void}){
  const [camera,setCamera]=useState(true)
  const [rear,flip]=useState(false)
  const [mirror,reflect]=useState(false)
  const [size,font]=useState(26)
  const [speed,rate]=useState(28)
  const [phase,set]=useState('idle')
  const [report,reportTake]=useState('')
  const [confirmed,confirmTake]=useState(false)
  const [secs,elapsed]=useState(0)
  const [take,save]=useState<File>()
  const [url,show]=useState('')
  const rec=useRef<MediaRecorder>()
  const stream=useRef<MediaStream>()
  const screen=useRef<HTMLVideoElement>(null)
  const words=useRef<HTMLDivElement>(null)
  const epoch=useRef(0)
  const startTime=useRef(0)
  const live=phase!=='idle'
  function close(){
    stream.current?.getTracks().forEach(t=>t.stop())
    if(screen.current)screen.current.srcObject=null
    stream.current=undefined
  }
  function end(){
    if(rec.current&&rec.current.state!=='inactive')rec.current.stop()
    else{epoch.current++;close();set('idle')}
  }
  useEffect(()=>()=>{epoch.current++;close()},[])
  useEffect(()=>{
    reportTake('');confirmTake(false)
    const u=take?URL.createObjectURL(take):''
    show(u)
    return ()=>{if(u)URL.revokeObjectURL(u)}
  },[take])
  useEffect(()=>{
    if(phase!=='recording')return
    const timer=setInterval(()=>{
      const seconds=Math.floor((Date.now()-startTime.current)/1000)
      elapsed(seconds)
      if(words.current)words.current.scrollTop=(Date.now()-startTime.current)*speed/1000
      if(seconds>=90)end()
    },60)
    const hidden=()=>{if(document.hidden)end()}
    document.addEventListener('visibilitychange',hidden)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',hidden)}
  },[phase,speed])
  async function begin(){
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){notify('Gravação indisponível. Anexe o áudio ou vídeo da câmera pela biblioteca.');return}
    const id=++epoch.current
    try{
      set('permission');elapsed(0)
      const input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:camera?{facingMode:rear?'environment':'user',width:{ideal:1080},height:{ideal:1920}}:false})
      if(id!==epoch.current){input.getTracks().forEach(t=>t.stop());return}
      stream.current=input
      if(camera&&screen.current){screen.current.srcObject=input;await screen.current.play()}
      const types=camera?['video/mp4','video/webm']:['audio/mp4','audio/webm']
      const mimeType=types.find(x=>MediaRecorder.isTypeSupported(x))
      if(!mimeType)throw Error()
      const r=rec.current=new MediaRecorder(input,{mimeType,videoBitsPerSecond:3000000})
      const chunks:Blob[]=[]
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      r.onstop=()=>{
        if(epoch.current!==id)return
        close();set('idle')
        if(!chunks.length){notify('Gravação vazia. Tente novamente.');return}
        const ext=mimeType==='audio/mp4'?'m4a':mimeType.split('/')[1]
        const file=new File(chunks, (camera?'camera':'voz')+'-'+Date.now()+'.'+ext,{type:mimeType})
        save(file)
        if(!camera)narrate(file)
      }
      r.onerror=()=>{if(epoch.current===id){epoch.current++;close();set('idle');notify('Gravação interrompida. Confira as permissões.')}}
      for(let n=3;n>0;n--){
        if(id!==epoch.current)return
        set(String(n));await new Promise(ok=>setTimeout(ok,1000))
      }
      if(id!==epoch.current)return
      if(words.current)words.current.scrollTop=0
      startTime.current=Date.now();r.start(1000);set('recording')
    }catch{
      if(epoch.current!==id)return
      close();set('idle');notify('Não foi possível iniciar. Confira câmera, microfone e permissões neste navegador.')
    }
  }
  return <section className="stack">
    <div className="mk-row">
      <button disabled={live} className="btn ghost sm" onClick={()=>setCamera(!camera)}>{camera?'Usar somente voz':'Usar câmera'}</button>
      {camera&&<button disabled={live} className="btn sm ghost" onClick={()=>flip(!rear)}>{rear?'Câmera traseira':'Câmera frontal'}</button>}
      <button className="btn sm ghost" onClick={()=>reflect(!mirror)}>Espelhar texto</button>
    </div>
    <div className="mk-fields">
      <label className="field">Fonte · {size}px<input type="range" min="16" max="48" value={size} onChange={e=>font(+e.target.value)}/></label>
      <label className="field">Rolagem · {speed}px/s<input type="range" min="0" max="65" disabled={live} value={speed} onChange={e=>rate(+e.target.value)}/></label>
    </div>
    <small>{script.trim().split(/\s+/).length} palavras · cerca de {Math.ceil(script.trim().split(/\s+/).length*60/135)} s a 135 palavras/minuto.</small>
    <div className="mk-capture">
      <video muted playsInline ref={screen} style={{transform:rear?'':'scaleX(-1)'}}/>
      <div ref={words} style={{fontSize:size,transform:mirror?'scaleX(-1)':''}}>{script}</div>
    </div>
    <small>Até 90 segundos. O texto serve de guia e fica fora da gravação. Mantenha esta tela aberta. Salve a tomada antes de sair.</small>
    <button className="btn gold" onClick={()=>live?end():begin()}>{live?(phase==='recording'?'Parar · '+secs+' s':phase==='permission'?'Cancelar':'Cancelar · '+phase):camera?'Gravar com câmera':'Gravar minha voz'}</button>
    {url&&take&&<div className="stack">{take.type.startsWith('audio')?<audio controls src={url}/>:<video style={{maxHeight:340,width:'100%'}} controls playsInline src={url}/>}
      <button className="btn ghost sm" onClick={async()=>{
        reportTake('Analisando localmente…');confirmTake(false)
        const player=document.createElement(take.type.startsWith('video')?'video':'audio')
        player.preload='metadata';player.muted=true
        try{
          await new Promise<void>((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(),8000)
            player.onloadedmetadata=()=>{clearTimeout(timeout);resolve()}
            player.onerror=()=>{clearTimeout(timeout);reject()}
            player.src=url
          })
          const result=[take.type,Math.ceil(take.size/1024)+' KB']
          if(player instanceof HTMLVideoElement)result.push(player.videoWidth+' × '+player.videoHeight,player.videoHeight>player.videoWidth?'Vertical':'Confira a orientação')
          if(Number.isFinite(player.duration))result.push(player.duration.toFixed(1)+' s')
          try{
            const ctx=new AudioContext()
            try{
              const decoded=await ctx.decodeAudioData(await take.arrayBuffer())
              result.push(decoded.getChannelData(0).some(v=>Math.abs(v)>.002)?'Som detectado':'Possível silêncio')
            }finally{await ctx.close()}
          }catch{result.push('Confira a voz na reprodução')}
          reportTake(result.join(' · '))
        }catch{reportTake('Não foi possível verificar o arquivo. Confira a reprodução.')}
        finally{player.removeAttribute('src');player.load()}
      }}>Verificar tomada neste aparelho</button>
      {report&&<small role="status">{report}</small>}
      <label><input type="checkbox" checked={confirmed} onChange={e=>confirmTake(e.target.checked)}/> Reproduzi esta tomada e conferi o áudio e o enquadramento.</label>
      <div className="mk-row"><button className="btn sm" onClick={()=>download(take,take.name)}>Baixar tomada</button>
      <button className="btn ghost sm" onClick={()=>upload(take)}>Guardar na biblioteca</button>
      {navigator.canShare?.({files:[take]})&&<button className="btn ghost sm" onClick={()=>navigator.share({files:[take]}).catch(()=>notify('Compartilhamento cancelado.'))}>Compartilhar</button>}</div>
    </div>}
  </section>
}
