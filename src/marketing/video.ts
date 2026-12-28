import {exerciseFor} from './editorial'
import type {Brand,Draft} from './editorial'
import {renderCover} from './art'

export function slides(d:Draft){
  if(d.pages?.length)return d.pages.filter(x=>x.trim())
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
export function boundaries(d:Draft,n:number){
  const marks=[0]
  for(let i=0;i<n;i++)marks.push(marks[i]+Math.min(8,Math.max(1,d.weights?.[i]||1)))
  return marks.map(x=>x/marks[n])
}
export async function video(b:Brand,d:Draft,voice?:File,progress?:(value:number)=>void){
  const mime=[voice?'video/mp4;codecs=avc1.42E028,mp4a.40.2':'video/mp4;codecs=avc1.42E028','video/mp4',voice?'video/webm;codecs=vp9,opus':'video/webm;codecs=vp9','video/webm']
    .find(t=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(t))
  if(!mime)throw Error('Navegador sem suporte à gravação.')
  if(voice&&voice.size>15000000)throw Error('A narração deve ter até 15 MB.')
  if(!slides(d).length||d.pages?.some(p=>!p.trim()))throw Error('Preencha as páginas antes de gravar.')
  const audio=voice?new AudioContext():null
  let stream:MediaStream|undefined
  try{
  if(audio)await audio.resume()
  const frames:HTMLCanvasElement[]=[]
  for(const [i,title] of slides(d).entries()){
    const canvas=document.createElement('canvas')
    await renderCover(canvas,b,{...d,title},true,i)
    frames.push(canvas)
  }
  const screen=document.createElement('canvas')
  screen.width=1080;screen.height=1920
  const ctx=screen.getContext('2d')!
  const duration=[15,30,60,90].includes(d.duration||0)?d.duration!:30
  stream=screen.captureStream(25)
  let source:AudioBufferSourceNode|undefined
  let offset=0,length=0
  if(audio&&voice){
    const buffer=await audio.decodeAudioData(await voice.arrayBuffer())
    offset=Math.max(0,d.voiceStart||0)
    length=Math.min(buffer.duration,d.voiceEnd||buffer.duration)-offset
    const rate=Math.min(1.5,Math.max(.75,d.voiceRate||1))
    if(length<=0)throw Error('Confira os tempos de entrada e saída da narração.')
    if(length/rate>duration+.05)throw Error('A narração excede a duração selecionada. Ajuste o trecho ou a velocidade.')
    source=audio.createBufferSource()
    source.buffer=buffer;source.playbackRate.value=rate
    const output=audio.createMediaStreamDestination()
    const gain=audio.createGain();gain.gain.value=d.volume??1;source.connect(gain);gain.connect(output)
    stream.addTrack(output.stream.getAudioTracks()[0])
  }
    const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:duration>60?3200000:4200000})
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
      const marks=boundaries(d,frames.length)
      const start=performance.now()
      ctx.drawImage(frames[0],0,0)
      rec.start()
      source?.start(0,offset,length)
      timer=window.setInterval(()=>{
        const fraction=(performance.now()-start)/(duration*1000)
        const frame=marks.findIndex(x=>x>fraction)-1
        const elapsed=frame<0?frames.length:frame+(fraction-marks[frame])/(marks[frame+1]-marks[frame])
        progress?.(Math.min(100,Math.floor(fraction*100)))
        hidden=hidden||document.hidden
        if(hidden||elapsed>=frames.length){clearInterval(timer);if(rec.state==='recording')rec.stop();return}
        const pad=d.transition==='static'?0:16*(d.transition==='out'?1-elapsed%1:elapsed%1)
        ctx.drawImage(frames[Math.floor(elapsed)],-pad,-pad*16/9,1080+2*pad,1920+2*pad*16/9)
        if(d.fade&&elapsed%1>.82&&Math.floor(elapsed)+1<frames.length){
          ctx.globalAlpha=(elapsed%1-.82)/.18
          ctx.drawImage(frames[Math.floor(elapsed)+1],0,0)
          ctx.globalAlpha=1
        }
      },40)
    })
  }finally{stream?.getTracks().forEach(t=>t.stop());await audio?.close()}
}

// Check the exported bytes on the device that recorded them, before sharing.
export async function inspectMovie(file:File,narrated:boolean,expected?:number){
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
    if(el.videoWidth<1||el.videoHeight<=el.videoWidth||(expected&&(el.videoWidth!==1080||el.videoHeight!==1920)))throw Error('Confira a resolução antes de publicar.')
    const details=[el.videoWidth+' × '+el.videoHeight,file.type==='video/mp4'?'MP4':'WebM']
    if(Number.isFinite(el.duration)){
      if(expected?Math.abs(el.duration-expected)>1.5:(el.duration<1||el.duration>92))throw Error('Confira a duração do arquivo antes de publicar.')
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

export function sceneCaptions(d:Draft){
  const frames=slides(d)
  const marks=boundaries(d,frames.length)
  const stamp=(i:number)=>new Date(Math.round(marks[i]*(d.duration||30)*1000)).toISOString().slice(11,23).replace('.',',')
  return frames.map((text,i)=>[i+1,stamp(i)+' --> '+stamp(i+1),text.trim().replace(/\s+/g,' ')].join('\r\n')).join('\r\n\r\n')+'\r\n'
}
