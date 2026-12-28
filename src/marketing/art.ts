import qrCode from '../vendor/pix/qrcode.mjs'
import {supabase} from '../lib/supabase'
import {tracked,contentKey,pageDesign} from './editorial'
async function picture(id?:string){
  if(!id)return
  if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Arquivo inválido')
  const owner=(await supabase.auth.getSession()).data.session?.user.id
  if(!owner)throw Error('Perfil desconectado')
  const {data,error}=await supabase.storage.from('studio-assets').download(owner+'/'+id)
  if(error||!data)throw Error('Imagem privada indisponível')
  const url=URL.createObjectURL(data)
  try{const im=new Image();im.src=url;await im.decode();return im}finally{URL.revokeObjectURL(url)}
}
import type {Brand,Draft} from './editorial'

export async function renderCover(canvas:HTMLCanvasElement,b:Brand,d:Draft,vertical:boolean,page=0){
  const style=pageDesign(d,page)
  const slug=style.slug||d.slug
  const wide=style.format==='horizontal'&&!vertical
  vertical=vertical||style.format==='story'
  b={...b,color:style.color||b.color,font:style.font||b.font,accent:style.accent||b.accent}
  const [logo,photo,wall,custom]=await Promise.all([b.logo,b.portrait,b.background,b.cardArt?.[slug]].map(picture))
  const image=custom||new Image()
  if(!custom){image.src='/cards/'+encodeURIComponent(slug)+'.webp';await image.decode()}
  const font=['Arial','Verdana','Georgia','Times New Roman'].includes(b.font||'')?b.font:'Georgia'
  const accent=b.accent||'#ffe6b5'
  canvas.width=1080
  const h=vertical?1920:1350
  canvas.height=vertical?1920:style.format==='square'?1080:wide?1080:1350
  if(wide)canvas.width=1920
  const ctx=canvas.getContext('2d')!
  const ratio=canvas.height/h
  const origin=(canvas.width-1080)/2
  ctx.translate(origin,0)
  ctx.scale(1,ratio)
  const bg=ctx.createRadialGradient(540,420,100,540,500,1400)
  bg.addColorStop(0,b.color)
  bg.addColorStop(1,b.gradient||'#100e20')
  ctx.fillStyle=bg
  ctx.fillRect(-origin,0,canvas.width,h)
  if(wall){
    const scale=Math.max(canvas.width/wall.width,h/wall.height)
    ctx.save()
    ctx.filter='brightness('+(style.brightness??1)+') contrast('+(style.contrast??1)+')'
    ctx.drawImage(wall,(1080-wall.width*scale)/2,(h-wall.height*scale)/2,wall.width*scale,wall.height*scale)
    ctx.restore()
  }
  ctx.fillStyle='rgba(10,7,24,'+(style.shade??.34)+')'
  ctx.fillRect(-origin,0,canvas.width,h)
  if(style.layout==='orbit'){
    ctx.save();ctx.strokeStyle=accent;ctx.globalAlpha=.4
    for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(540,h*.39,338+i*42,0,Math.PI*2);ctx.stroke()}
    for(let i=0;i<38;i++){ctx.fillStyle=accent;ctx.fillRect((i*373)%998+40,(i*217)%(h-120)+60,4,4)}
    ctx.restore()
  }
  if(style.layout==='arch'){
    ctx.fillStyle=accent+'33';ctx.beginPath();ctx.arc(540,h*.36,331,Math.PI,2*Math.PI);ctx.lineTo(871,h*.66);ctx.lineTo(209,h*.66);ctx.fill()
  }
  if(style.layout==='split'){ctx.fillStyle=accent+'35';ctx.fillRect(-origin,0,canvas.width*.45,h)}
  if(style.layout==='minimal'){ctx.fillStyle=accent;ctx.fillRect(340,h*.65,400,3)}
  ctx.strokeStyle=accent
  ctx.lineWidth=2
  if(b.frame!==false)ctx.strokeRect(42-origin,42,canvas.width-84,h-84)
  ctx.textAlign='center'
  ctx.fillStyle=accent
  ctx.font='32px '+font
  const y=vertical?205:125
  ctx.fillText('✦     '+b.name.toUpperCase()+'     ✦',540,y,640)
  if(logo){const scale=Math.min(120/logo.width,100/logo.height);ctx.drawImage(logo,(b.position==='right'?940:b.position==='center'?540:140)-logo.width*scale/2,(b.position==='center'?y+106:y-16)-logo.height*scale/2,logo.width*scale,logo.height*scale)}
  const centered=!!logo&&b.position==='center'
  const height=(vertical?840:615)-(centered?110:0)
  const width=Math.min(620,height*image.width/image.height)
  function transform(layer:'text'|'card',cx:number,cy:number){
    const t=style[layer]
    ctx.save()
    ctx.translate(cx+(t?.x||0)*canvas.width,cy+(t?.y||0)*h)
    ctx.globalAlpha=t?.opacity??1
    ctx.rotate((t?.angle||0)*Math.PI/180)
    const z=t?.scale??1
    ctx.scale(z,z)
    ctx.translate(-cx,-cy)
  }
  function drawCard(){
  transform('card',540,y+(centered?175:65)+height/2)
  if(wide)ctx.translate(-490,155)
  ctx.filter='brightness('+(style.brightness??1)+') contrast('+(style.contrast??1)+')'
  ctx.shadowBlur=45
  ctx.shadowColor='#100e20'
  ctx.drawImage(image,540-width/2,y+(centered?175:65),width,height)
  ctx.restore()
  }
  if(!style.front)drawCard()
  transform('text',540,y+(vertical?840:615)+242)
  if(wide)ctx.translate(310,-330)
  ctx.fillStyle=style.ink||b.ink||'#fff9ee'
  let lines:string[]=[]
  for(let size=72;size>=24;size-=2){
    ctx.font=size+'px '+font
    lines=['']
    for(const word of d.title.split(/\s+/)){
      const i=lines.length-1, next=(lines[i]+' '+word).trim()
      if(lines[i]&&ctx.measureText(next).width>875) lines.push(word)
      else lines[i]=next
    }
    if(lines.length<=4) break
  }
  ctx.textAlign=style.align||'center'
  const textX=style.align==='left'?104:style.align==='right'?976:540
  lines.forEach((line,i)=>ctx.fillText(line,textX,y+(vertical?840:615)+242+(i-(lines.length-1)/2)*83,875))
  ctx.restore()
  if(style.front)drawCard()
  ctx.fillStyle=accent
  ctx.font='26px '+font
  if(style.badge)ctx.fillText(style.badge,540,y-44,580)
  if(style.numbered&&d.pages?.length)ctx.fillText((page+1)+' / '+d.pages.length,540,h-57,240)
  if(style.swipe&&d.pages&&page<d.pages.length-1)ctx.fillText('Deslize →',765,h-57,150)
  ctx.font='30px '+font
  const footer=h-(vertical?220:112)
  ctx.fillText(b.service,540,footer,580)
  ctx.font='24px '+font
  ctx.fillText([b.slogan,b.specialty,b.whatsapp].filter(Boolean).join(' · '),540,footer+40,580)
  if(photo){
    ctx.save();ctx.beginPath();ctx.arc(142,footer,65,0,Math.PI*2);ctx.clip()
    const size=Math.min(photo.width,photo.height)
    ctx.drawImage(photo,(photo.width-size)/2,(photo.height-size)/2,size,size,77,footer-65,130,130);ctx.restore()
  }
  if(b.watermark){ctx.save();ctx.globalAlpha=.65;ctx.translate(95,h/2);ctx.rotate(-Math.PI/2);ctx.fillText(b.watermark,0,0,570);ctx.restore()}
  for(const layer of (style.layers||[]).slice(0,8)){
    ctx.save()
    ctx.translate(540+layer.x*canvas.width,(.5+layer.y)*h)
    ctx.scale(1,1/ratio)
    ctx.rotate(layer.angle*Math.PI/180)
    ctx.scale(layer.scale,layer.scale)
    ctx.globalAlpha=layer.opacity
    if(layer.src){
      const im=await picture(layer.src)
      if(im){
        const z=Math.min(440/im.width,440/im.height)
        ctx.drawImage(im,-im.width*z/2,-im.height*z/2,im.width*z,im.height*z)
      }
    }else{
      ctx.font=(layer.italic?'italic ':'')+(layer.bold?'bold ':'')+'54px '+font
      const rows=layer.label.split('\n').slice(0,5)
      if(layer.backdrop){
        const width=Math.min(880,Math.max(...rows.map(v=>ctx.measureText(v).width)))+48
        ctx.fillStyle=layer.backdrop
        ctx.fillRect(-width/2,-rows.length*32-28,width,rows.length*64+20)
      }
      ctx.fillStyle=layer.ink
      rows.forEach((v,n)=>ctx.fillText(v,0,(n-(rows.length-1)/2)*64,880))
    }
    ctx.restore()
  }
  const url=tracked(b.url,d.network,contentKey(d),d.when.slice(0,10))
  if(b.qr&&url){
    ctx.save()
    ctx.scale(1,1/ratio)
    const qr=qrCode(0,'M');qr.addData(url);qr.make()
    const n=qr.getModuleCount(), pixel=Math.floor(190/(n+8))
    if(pixel<1)throw Error('Link longo demais')
    const side=(n+8)*pixel,x=925-Math.floor(side/2),top=canvas.height-side-33
    ctx.fillStyle='white';ctx.fillRect(x,top,side,side);ctx.fillStyle='black'
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))ctx.fillRect(x+(c+4)*pixel,top+(r+4)*pixel,pixel,pixel)
    ctx.restore()
  }
}
export function jpeg(canvas:HTMLCanvasElement){
  return new Promise<File>((resolve,reject)=>canvas.toBlob(blob=>blob?
    resolve(new File([blob],'leitura.jpg',{type:'image/jpeg'})):reject(Error('Erro na arte')), 'image/jpeg',0.93))
}
