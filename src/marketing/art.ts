import type {Brand,Draft} from './editorial'

export async function renderCover(canvas:HTMLCanvasElement,b:Brand,d:Draft,vertical:boolean){
  const image=new Image()
  image.src='/cards/'+encodeURIComponent(d.slug)+'.webp'
  await image.decode()
  canvas.width=1080
  const h=canvas.height=vertical?1920:1350
  const ctx=canvas.getContext('2d')!
  const bg=ctx.createRadialGradient(540,420,100,540,500,1400)
  bg.addColorStop(0,b.color)
  bg.addColorStop(1,'#100e20')
  ctx.fillStyle=bg
  ctx.fillRect(0,0,1080,h)
  ctx.strokeStyle='#e7ca87'
  ctx.lineWidth=2
  ctx.strokeRect(42,42,996,h-84)
  ctx.textAlign='center'
  ctx.fillStyle='#ffe6b5'
  ctx.font='32px Georgia'
  const y=vertical?205:125
  ctx.fillText('✦     '+b.name.toUpperCase()+'     ✦',540,y,870)
  const height=vertical?840:615
  const width=Math.min(620,height*image.width/image.height)
  ctx.save()
  ctx.shadowBlur=45
  ctx.shadowColor='#100e20'
  ctx.drawImage(image,540-width/2,y+65,width,height)
  ctx.restore()
  ctx.fillStyle='#fff9ee'
  let lines:string[]=[]
  for(let size=72;size>=24;size-=2){
    ctx.font=size+'px Georgia'
    lines=['']
    for(const word of d.title.split(/\s+/)){
      const i=lines.length-1, next=(lines[i]+' '+word).trim()
      if(lines[i]&&ctx.measureText(next).width>875) lines.push(word)
      else lines[i]=next
    }
    if(lines.length<=4) break
  }
  lines.forEach((line,i)=>ctx.fillText(line,540,y+height+260+(i-(lines.length-1)/2)*83,875))
  ctx.fillStyle='#ffe6b5'
  ctx.font='30px Georgia'
  ctx.fillText(b.service,540,h-(vertical?225:105),880)
}
export function jpeg(canvas:HTMLCanvasElement){
  return new Promise<File>((resolve,reject)=>canvas.toBlob(blob=>blob?
    resolve(new File([blob],'leitura.jpg',{type:'image/jpeg'})):reject(Error('Erro na arte')), 'image/jpeg',0.93))
}
