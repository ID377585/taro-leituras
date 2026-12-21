import {exerciseFor} from './editorial'
import type {Brand,Draft} from './editorial'
import {renderCover} from './art'

export function slides(d:Draft){
  const parts=d.script.split(/\n\s*\n/).map(x=>x.trim())
  if(parts.length===5&&parts[0]===d.title&&parts[1].startsWith('Hoje eu trouxe a carta ')){
    const exercise=parts[3].startsWith('Leve essa pergunta para uma leitura individual.')?exerciseFor(d):
      parts[3].split(/(?<=[.!?])\s+/).slice(0,2).join(' ')
    return [d.title,parts[1],exercise,'Conheça a consulta pelo perfil.']
  }
  const segments=d.script.replace(/https?:\/\/\S+/g,'').split(/\n+|(?<=[.!?])\s+/).map(x=>x.trim()).filter(x=>x&&x!==d.title)
  const middle=segments.slice(0,-1).filter(s=>s.length<=100)
  return [...new Set([d.title,...middle.slice(0,2),segments[segments.length-1]||'Salve para reler.'])]
}
export async function video(b:Brand,d:Draft,voice?:File){
  const mime=[voice?'video/mp4;codecs=avc1.42E028,mp4a.40.2':'video/mp4;codecs=avc1.42E028','video/mp4',voice?'video/webm;codecs=vp9,opus':'video/webm;codecs=vp9','video/webm']
    .find(t=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(t))
  if(!mime)throw Error('Navegador sem suporte à gravação.')
  if(voice&&voice.size>15000000)throw Error('A narração deve ter até 15 MB.')
  const audio=voice?new AudioContext():null
  let stream:MediaStream|undefined
  try{
  if(audio)await audio.resume()
  const frames=await Promise.all(slides(d).map(async title=>{
    const canvas=document.createElement('canvas')
    await renderCover(canvas,b,{...d,title},true)
    return canvas
  }))
  const screen=document.createElement('canvas')
  screen.width=1080;screen.height=1920
  const ctx=screen.getContext('2d')!
  let duration=Math.max(16,frames.length*5)
  stream=screen.captureStream(25)
  let source:AudioBufferSourceNode|undefined
  if(audio&&voice){
    const buffer=await audio.decodeAudioData(await voice.arrayBuffer())
    if(buffer.duration>29)throw Error('A narração deve durar até 29 segundos.')
    duration=Math.max(duration,Math.min(29.6,buffer.duration+0.5))
    source=audio.createBufferSource()
    source.buffer=buffer
    const output=audio.createMediaStreamDestination()
    source.connect(output)
    stream.addTrack(output.stream.getAudioTracks()[0])
  }
    const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4200000})
    return await new Promise<File>((resolve,reject)=>{
      const chunks:Blob[]=[]
      let timer=0
      let hidden=false
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      rec.onerror=()=>{clearInterval(timer);reject(Error('Não foi possível gravar.'))}
      rec.onstop=()=>{
        clearInterval(timer)
        if(!chunks.length||hidden)return reject(Error('Durante a gravação mantenha a aba visível.'))
        resolve(new File(chunks,d.slug+(mime.startsWith('video/mp4')?'.mp4':'.webm'),{type:mime.split(';')[0]}))
      }
      const start=performance.now()
      ctx.drawImage(frames[0],0,0)
      rec.start()
      source?.start()
      timer=window.setInterval(()=>{
        const elapsed=(performance.now()-start)*frames.length/(duration*1000)
        hidden=hidden||document.hidden
        if(hidden||elapsed>=frames.length){clearInterval(timer);if(rec.state==='recording')rec.stop();return}
        const pad=16*(elapsed%1)
        ctx.drawImage(frames[Math.floor(elapsed)],-pad,-pad*16/9,1080+2*pad,1920+2*pad*16/9)
      },40)
    })
  }finally{stream?.getTracks().forEach(t=>t.stop());await audio?.close()}
}

// Check the exported bytes on the device that recorded them, before sharing.
export async function inspectMovie(file:File,narrated:boolean){
  const el=document.createElement('video')
  el.muted=true
  el.playsInline=true
  el.preload='auto'
  const url=URL.createObjectURL(file)
  try{
    await new Promise<void>((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('A prévia não carregou neste dispositivo.')),12000)
      el.onloadeddata=()=>{clearTimeout(timeout);resolve()}
      el.onerror=()=>{clearTimeout(timeout);reject(Error('Não foi possível reproduzir neste dispositivo.'))}
      el.src=url
    })
    if(el.videoWidth!==1080||el.videoHeight!==1920)throw Error('Confira a resolução antes de publicar.')
    const details=['1080 × 1920',file.type==='video/mp4'?'MP4':'WebM']
    if(Number.isFinite(el.duration)){
      if(el.duration<15||el.duration>30)throw Error('O arquivo está fora da faixa de 15 a 30 segundos.')
      details.push(el.duration.toFixed(1).replace('.',',')+' s')
    }else details.push('duração não confirmada')
    if(narrated){
      const audio=new AudioContext()
      try{
        const track=await audio.decodeAudioData(await file.arrayBuffer())
        if(!track.getChannelData(0).some(v=>Math.abs(v)>0.001))throw Error('silence')
        details.push('áudio detectado')
      }catch{details.push('confira o som na prévia')}
      finally{await audio.close()}
    }
    return details.join(' · ')
  }finally{el.removeAttribute('src');el.load();URL.revokeObjectURL(url)}
}
