import {ResourceArcanaArt} from './ResourceArcanaArt'
import {useEffect,useRef,useState,type CSSProperties} from 'react'

type Feature=readonly [string,string] | readonly string[]
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x))
export function featureCardPose(index:number,progress:number){
 const elapsed=progress-index
 const direction=index%2===0?-1:1
 if(elapsed<0||elapsed>4)return {visible:false,x:0,y:0,rotation:0,scale:1,opacity:0}
 const t=clamp(elapsed/0.76,0,1)
 const eased=1-Math.pow(1-t,3)
 const behind=clamp(elapsed-0.76,0,3)
 return {visible:true,x:t===1?0:(1-eased)*direction*68,y:Math.min(behind,3)*-7,rotation:direction*(1-eased)*17+(behind?direction*Math.min(behind,3)*2:0),scale:1-Math.min(behind,3)*0.035,opacity:Math.min(1,t*4)}
}

export default function TarotFeatureDeck({features}:{features:readonly Feature[]}){
 const section=useRef<HTMLDivElement>(null),stage=useRef<HTMLDivElement>(null),list=useRef<HTMLDivElement>(null)
 const [canAnimate,setCanAnimate]=useState(false),[showAll,setShowAll]=useState(false),[progress,setProgress]=useState(0)
 const animated=canAnimate&&!showAll
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce), (max-height: 520px)')
  const update=()=>setCanAnimate(!media.matches)
  update();media.addEventListener('change',update)
  return()=>media.removeEventListener('change',update)
 },[])
 useEffect(()=>{
  if(!animated||!section.current||!stage.current)return
  let frame=0
  const update=()=>{
   frame=0
   const root=section.current,sticky=stage.current
   if(!root||!sticky)return
   const header=document.querySelector<HTMLElement>('.pf-header')
   const top=(header?.getBoundingClientRect().height??76)+8
   root.style.setProperty('--deck-top',top+'px')
   const bounds=root.getBoundingClientRect(),height=sticky.offsetHeight
   const distance=Math.max(1,bounds.height-height)
   const next=clamp((top-bounds.top)/distance*features.length,0,features.length)
   setProgress(old=>Math.abs(old-next)<0.001?old:next)
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)}
  window.addEventListener('scroll',schedule,{passive:true})
  window.addEventListener('resize',schedule)
  schedule()
  return()=>{window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);if(frame)cancelAnimationFrame(frame)}
 },[animated,features.length])
 const openList=()=>{setShowAll(true);requestAnimationFrame(()=>{list.current?.scrollIntoView({block:'start'});list.current?.focus({preventScroll:true})})}
 const active=Math.min(features.length,Math.max(1,Math.floor(progress)+1))
 return <div className="pf-feature-deck">
  {animated&&<div ref={section} className="pf-deck-runway" style={{'--deck-count':features.length} as CSSProperties}>
   <div className="pf-deck-sticky" ref={stage}>
    <div className="pf-deck-toolbar"><span className="pf-deck-counter" aria-hidden="true">{String(active).padStart(2,'0')} / {features.length}</span><button className="pf-btn pf-btn-outline pf-deck-list-button" type="button" onClick={openList}>Ver todos os recursos</button></div>
    <div className="pf-deck-visual" aria-hidden="true">

     {progress<0.12&&<div className="pf-deck-intro"><div className="pf-deck-back">✦</div><span>Role a página para revelar as cartas</span></div>}
     {features.map(([title,description],index)=>{
      const pose=featureCardPose(index,progress)
      if(!pose.visible)return null
      return <article className="pf-tarot-feature-card" key={title} data-side={index%2===0?'left':'right'} style={{zIndex:index+1,opacity:pose.opacity,transform:`translate(-50%, -50%) translateX(${pose.x}vw) translateY(${pose.y}px) rotate(${pose.rotation}deg) scale(${pose.scale})`}}>
       <div className="pf-tarot-corner">{String(index+1).padStart(2,'0')}</div>
       <div className="pf-tarot-illustration"><ResourceArcanaArt index={index}/></div>
       <h3>{title}</h3><div className="pf-resource-divider" aria-hidden="true">✧</div><p>{description}</p>
       <div className="pf-tarot-caption">Recurso do ambiente profissional</div>
      </article>
     })}
    </div>
    <div className="pf-deck-bottom"><div className="pf-deck-progress" aria-hidden="true"><span style={{width:`${progress/features.length*100}%`}}/></div><span>{progress>=features.length-0.01?'Todos os recursos revelados':'Role para revelar a próxima carta'}</span></div>
   </div>
  </div>}
  <div ref={list} tabIndex={showAll?-1:undefined} className={animated?'pf-hide-visually':'pf-services-grid pf-deck-list'} aria-label="Lista completa dos recursos">
   {features.map(([title,description],index)=><article className="pf-service-card pf-deck-static-card" key={title}><span className="pf-service-card-icon" aria-hidden="true">{String(index+1).padStart(2,'0')} · ✧</span><div className="pf-static-illustration"><ResourceArcanaArt index={index}/></div><h3>{title}</h3><div className="pf-resource-divider" aria-hidden="true">✧</div><p>{description}</p><div className="pf-service-meta">Recurso do ambiente profissional</div></article>)}
  </div>
  {showAll&&canAnimate&&<button type="button" className="pf-btn pf-btn-outline pf-deck-return" onClick={()=>{setShowAll(false);requestAnimationFrame(()=>section.current?.scrollIntoView({block:'start'}))}}>Voltar à apresentação em cartas</button>}
 </div>
}
