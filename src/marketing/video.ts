import type {Brand,Draft} from './editorial'
import {renderCover} from './art'

export function slides(d:Draft){
  const segments=d.script.replace(/https?:\/\/\S+/g,'').split(/\n+|(?<=[.!?])\s+/).map(x=>x.trim()).filter(x=>x&&x!==d.title)
  const middle=segments.slice(0,-1).filter(s=>s.length<=100)
  return [...new Set([d.title,...middle.slice(0,2),segments[segments.length-1]||'Salve para reler.'])]
}
export async function video(b:Brand,d:Draft){
  const mime=['video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp9','video/webm']
    .find(t=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(t))
  if(!mime)throw Error('Navegador sem suporte à gravação.')
  const frames=await Promise.all(slides(d).map(async title=>{
    const canvas=document.createElement('canvas')
    await renderCover(canvas,b,{...d,title},true)
    return canvas
  }))
  const screen=document.createElement('canvas')
  screen.width=1080;screen.height=1920
  const ctx=screen.getContext('2d')!
  const stream=screen.captureStream(25)
  try{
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
      timer=window.setInterval(()=>{
        const elapsed=(performance.now()-start)/5000
        hidden=hidden||document.hidden
        if(hidden||elapsed>=frames.length){clearInterval(timer);if(rec.state==='recording')rec.stop();return}
        const pad=16*(elapsed%1)
        ctx.drawImage(frames[Math.floor(elapsed)],-pad,-pad*16/9,1080+2*pad,1920+2*pad*16/9)
      },40)
    })
  }finally{stream.getTracks().forEach(t=>t.stop())}
}
