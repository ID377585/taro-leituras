import {useEffect,useRef,useState} from 'react'
export type GuestCard={id:string;position:number;name:string;isReversed:boolean;imageUrl:string}
export default function GuestCardDrawer({cards}:{cards:GuestCard[]}){
 const [mode,setMode]=useState<'closed'|'preview'|'history'>('closed')
 const [preview,setPreview]=useState<GuestCard|null>(null)
 const seen=useRef(new Set<string>()),timer=useRef<number|undefined>(undefined)
 const signature=cards.map(c=>c.position+':'+c.id+':'+c.isReversed).join('|')
 const stop=()=>window.clearTimeout(timer.current)
 useEffect(()=>{
  const keys=cards.map(c=>c.position+':'+c.id+':'+c.isReversed)
  const fresh=cards.filter((_,i)=>!seen.current.has(keys[i]))
  seen.current=new Set(keys)
  if(!cards.length){stop();setMode('closed');setPreview(null);return}
  if(!fresh.length)return
  setPreview(fresh[fresh.length-1]);setMode('preview');stop()
  timer.current=window.setTimeout(()=>setMode(m=>m==='preview'?'closed':m),3250)
 },[signature])
 useEffect(()=>()=>stop(),[])
 const toggle=()=>{stop();setMode(m=>m==='closed'?'history':'closed')}
 if(!cards.length)return null
 const visible=mode==='preview'&&preview?[preview]:cards
 return <aside className="guest-reveal-drawer" data-open={mode!=='closed'}>
   <button type="button" className="guest-reveal-tab" aria-expanded={mode!=='closed'} aria-label={mode==='closed'?'Expandir cartas reveladas':'Retrair cartas reveladas'} title={mode==='closed'?'Ver cartas reveladas':'Retrair cartas'} onClick={toggle}><span aria-hidden="true">{mode==='closed'?'‹':'›'}</span>{mode==='closed'&&<small>{cards.length}</small>}</button>
   <div className="guest-reveal-panel" data-mode={mode} aria-hidden={mode==='closed'} >
     {mode!=='closed'&&<div className="guest-reveal-scroll" aria-live="polite">{visible.map(card=><figure key={card.position+':'+card.id} className="guest-reveal-single"><img src={card.imageUrl} alt={card.name} style={card.isReversed?{transform:'rotate(180deg)'}:undefined}/><figcaption>{card.position}. {card.name}{card.isReversed?' · invertida':''}</figcaption></figure>)}</div>}
   </div>
 </aside>
}
