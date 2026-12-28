import {useEffect,useState,useRef} from 'react'
import {zipSync} from 'fflate'
import {renderCover,jpeg} from './art'
import {slides} from './video'
import {download} from './Collections'
import {pageDesign,type Draft,type Brand,type Design,type Layer} from './editorial'

const looks=[
 ['Ametista','#593361','#ffeece'],['Petróleo','#104d59','#bce7e1'],['Cobre','#642d2b','#ffce94'],
 ['Safira','#1d336a','#c3d6ff'],['Bosque','#163d31','#e5c98a'],['Ônix','#1b1724','#f0d2a0']
]
const layouts=['Clássico','Órbita','Arco','Contraste','Essencial']
const formats={feed:'Feed · 1080 × 1350',square:'Quadrado · 1080 × 1080',story:'Vertical · 1080 × 1920'}
const base:Layer={x:0,y:0,scale:1,angle:0,opacity:1}
const clamp=(n:number,max:number)=>Math.max(-max,Math.min(max,n))
export default function Editor({b,d,update,notify,upload}:{b:Brand,d:Draft,update:(x:Partial<Draft>)=>void,notify:(s:string)=>void,upload:(file:File)=>Promise<void>}){
  const [index,choose]=useState(0)
  const [layer,pick]=useState<'card'|'text'>('card')
  const [single,only]=useState(false)
  const [pending,wait]=useState(false)
  const [ready,show]=useState(false)
  const view=useRef<HTMLCanvasElement>(null)
  const origin=useRef<{x:number,y:number}|null>(null)
  const [movement,move]=useState<Layer>()
  const pages=d.pages?.length?d.pages:[d.title]
  const i=Math.min(index,pages.length-1)
  const design=pageDesign(d,i)
  const keys=['classic','orbit','arch','split','minimal']
  const layout=Math.max(0,keys.indexOf(design.layout||'classic'))
  const local=single||!!d.pageStyles?.[i]
  const styles=pages.map((_,n)=>d.pageStyles?.[n]||null)
  const layerValue=design[layer]||base
  function style(part:Design){
    if(!local||part.format){update({design:{...d.design,...part}});return}
    update({pageStyles:styles.map((a,n)=>n===i?{...a,...part}:a)})
  }
  function transform(part:Partial<Layer>){style({[layer]:{...layerValue,...part}})}
  function change(next:string[],at:number,pageStyles=styles){choose(Math.max(0,at));update({pages:next,pageStyles})}
  const preview={...d,title:pages[i],pageStyles:movement?styles.map((a,n)=>n===i?{...a,[layer]:movement}:a):styles}
  useEffect(()=>{
    let live=true
    show(false)
    const off=document.createElement('canvas')
    const id=setTimeout(()=>renderCover(off,b,preview,design.format==='story',i).then(()=>{
      if(!live||!view.current)return
      const c=view.current;c.width=off.width;c.height=off.height
      c.getContext('2d')!.drawImage(off,0,0);show(true)
    }).catch(()=>{if(live)notify('Imagem indisponível. Confira os arquivos da marca.')}),movement?20:100)
    return ()=>{live=false;clearTimeout(id)}
  },[d,b,i,movement])
  async function save(mode:string){
    wait(true)
    try{
      if(mode==='zip'||mode==='pdf'){
        if(pages.some(x=>!x.trim()))throw Error('Preencha todas as páginas.')
        const files:Record<string,Uint8Array>={}
        const c=document.createElement('canvas')
        const pdf=mode==='pdf'?new (await import('jspdf')).jsPDF({unit:'px',format:[view.current!.width,view.current!.height]}):null
        for(const [n,title] of pages.entries()){
          await renderCover(c,b,{...d,title},design.format==='story',n)
          const data=new Uint8Array(await (await jpeg(c)).arrayBuffer())
          if(pdf){
            if(n)pdf.addPage([c.width,c.height])
            pdf.addImage(data,'JPEG',0,0,c.width,c.height)
          }else files[String(n+1).padStart(2,'0')+'.jpg']=data
        }
        if(pdf)pdf.save(d.slug+'.pdf')
        else download(new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:'application/zip'}),d.slug+'.zip')
        return
      }
      const c=view.current!
      const img=mode==='png'?await new Promise<Blob>((ok,fail)=>c.toBlob(x=>x?ok(x):fail(),'image/png')):await jpeg(c)
      const file=new File([img],d.slug+'-'+(i+1)+(mode==='png'?'.png':'.jpg'),{type:img.type})
      if(mode==='store')await upload(file)
      else download(file,file.name)
    }catch(e){notify(e instanceof Error?e.message:'Falha na exportação.')}finally{wait(false)}
  }
  return <div className="mk-editor">
    <div className="stack">
      <div className="kicker">Composição · {d.network}</div>
      <canvas ref={view} aria-label="Arraste a camada selecionada" style={{touchAction:'none',cursor:'move'}}
        onPointerDown={e=>{if(pending)return;e.currentTarget.setPointerCapture(e.pointerId);origin.current={x:e.clientX,y:e.clientY}}}
        onPointerMove={e=>{
          if(!origin.current)return
          const box=e.currentTarget.getBoundingClientRect()
          move({...layerValue,x:clamp(layerValue.x+(e.clientX-origin.current.x)/box.width,.5),y:clamp(layerValue.y+(e.clientY-origin.current.y)/box.height,.65)})
        }}
        onPointerUp={()=>{if(movement)transform(movement);origin.current=null;move(undefined)}}
        onPointerCancel={()=>{origin.current=null;move(undefined)}}/>
      <small>Arraste a carta ou o texto na prévia. Confira as margens antes de exportar.</small>
      <div className="mk-row">{['jpg','png','zip','pdf','store'].map((m,j)=><button key={m} className="btn sm ghost" disabled={!ready||pending||!pages[i].trim()} onClick={()=>save(m)}>{['JPG','PNG','ZIP completo','PDF','Guardar página'][j]}</button>)}</div>
    </div>
    <fieldset disabled={pending} className="stack">
      <div className="mk-fields">
        <label className="field">Formato<select value={design.format||'feed'} onChange={e=>style({format:e.target.value})}>{Object.entries(formats).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="field">Modelos · 30 combinações<select value={layout} onChange={e=>{style({layout:['classic','orbit','arch','split','minimal'][+e.target.value]})}}>{layouts.map((name,k)=><option key={name} value={k}>{name}</option>)}</select></label>
      </div>
      <div className="mk-row">
        <label><input type="checkbox" checked={local} onChange={e=>{
          only(e.target.checked)
          if(!e.target.checked&&styles[i])update({pageStyles:styles.map((a,n)=>n===i?null:a)})
        }}/> Estilo próprio da página {i+1}</label>
        {local&&<button className="btn sm ghost" onClick={()=>{if(confirm('Usar o estilo atual em todas as páginas?')){only(false);update({design,pageStyles:[]})}}}>Aplicar a todas</button>}
      </div>
      <small>{local?'Desmarque para voltar ao estilo geral.':'Alterações afetam as páginas sem estilo próprio.'} O formato é comum a todas.</small>
      <div className="mk-row">{looks.map(([name,color,accent])=><button key={name} className="btn sm" style={{background:color,color:accent}} onClick={()=>style({color,accent,layout:['classic','orbit','arch','split','minimal'][layout]})}>{name}</button>)}</div>
      <div className="mk-fields">
        <label className="field">Selo superior<input maxLength={40} value={design.badge||''} placeholder="Ex. Carta do dia" onChange={e=>style({badge:e.target.value})}/></label>
        <label className="field">Alinhamento<select value={design.align||'center'} onChange={e=>style({align:e.target.value as Design['align']})}><option value="center">Centralizado</option><option value="left">Esquerda</option><option value="right">Direita</option></select></label>
        <label className="field">Escurecer fundo<input type="range" min="0" max=".9" step=".01" value={design.shade??.34} onChange={e=>style({shade:+e.target.value})}/></label>
        <label><input type="checkbox" checked={!!design.numbered} onChange={e=>style({numbered:e.target.checked})}/> Numerar páginas</label>
        <label className="field">Camada<select value={layer} onChange={e=>pick(e.target.value as 'card'|'text')}><option value="card">Carta</option><option value="text">Texto</option></select></label>
        <label className="field">Fonte<select value={design.font||b.font||'Georgia'} onChange={e=>style({font:e.target.value})}>{['Georgia','Arial','Verdana','Times New Roman'].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="field">Texto<input type="color" value={design.ink||'#fff9ee'} onChange={e=>style({ink:e.target.value})}/></label>
        {(['scale','angle','opacity','x','y'] as const).map((k,j)=><label className="field" key={k}>{['Tamanho','Rotação','Opacidade','Horizontal','Vertical'][j]}<input type="range" min={[.25,-180,0,-.5,-.65][j]} max={[1.8,180,1,.5,.65][j]} step={j===1?1:.01} value={layerValue[k]} onChange={e=>transform({[k]:+e.target.value})}/></label>)}
      </div>
      <div className="mk-row"><button className="btn sm ghost" onClick={()=>style({front:!design.front})}>{design.front?'Carta para trás':'Carta para frente'}</button>
        <button className="btn sm ghost" onClick={()=>transform(base)}>Centralizar camada</button>
        <button className="btn sm ghost" onClick={()=>{if(confirm('Remover os estilos de todas as páginas?')){only(false);update({design:{},pageStyles:[]})}}}>Voltar à marca</button></div>
      <div className="mk-row"><strong>Carrossel · {pages.length}/10</strong>
        <button className="btn sm" onClick={()=>{if(!d.pages||confirm('Substituir as páginas pelo roteiro?'))change(slides({...d,pages:undefined}).map(t=>t.slice(0,160)),0,[])}}>Criar pelo roteiro</button>
      </div>
      <div className="mk-row">{pages.map((_,n)=><button key={n} className={'btn sm '+(i===n?'':'ghost')} onClick={()=>choose(n)}>{n+1}</button>)}</div>
      <label className="field">Página {i+1}<textarea rows={3} maxLength={160} value={pages[i]} onChange={e=>{
        if(!d.pages||i===0)update({title:e.target.value,pages:d.pages?.map((x,n)=>n?x:e.target.value)})
        else change(pages.map((x,n)=>n===i?e.target.value:x),i)
      }}/></label>
      <div className="mk-row">
        <button className="btn sm" disabled={pages.length>=10} onClick={()=>change([...pages,''],pages.length)}>Adicionar</button>
        <button className="btn sm ghost" disabled={pages.length>=10} onClick={()=>change([...pages,pages[i]],pages.length,[...styles,styles[i]])}>Duplicar página</button>
        {[-1,1].map(step=><button key={step} className="btn sm ghost" disabled={!pages[i+step]&&pages[i+step]!==''} onClick={()=>{const a=[...pages];a.splice(i+step,0,...a.splice(i,1));styles.splice(i+step,0,...styles.splice(i,1));change(a,i+step,styles)}}>{step===1?'Avançar':'Recuar'}</button>)}
        <button className="btn sm ghost" disabled={pages.length===1} onClick={()=>change(pages.filter((_,n)=>n!==i),i-1,styles.filter((_,n)=>n!==i))}>Excluir página</button>
      </div>
    </fieldset>
  </div>
}
