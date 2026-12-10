import type {CSSProperties} from 'react'

export const featureArcana = [
 'o-mago','a-sacerdotisa','a-imperatriz','o-imperador','o-hierofante-papa',
 'os-enamorados','o-carro','a-forca','o-eremita','a-roda-da-fortuna',
 'a-justica','o-enforcado','a-morte','a-temperanca','o-diabo',
 'a-torre','a-estrela','a-lua','o-sol','o-julgamento',
 'o-mundo','o-louco','as-de-copas','as-de-ouros','as-de-paus'
] as const
export function ArcanaArt({index,hero=false}:{index:number;hero?:boolean}){
 return <img className="pf-arcana-art" src={'/cards/'+featureArcana[index%featureArcana.length]+'.webp'} alt="" aria-hidden="true" loading={hero?'eager':'lazy'} decoding="async" draggable={false}/>
}
export function TarotHeroArt(){
 return <div className="pf-mystic-hero-art" aria-hidden="true">
  <div className="pf-celestial-halo"/><div className="pf-moon-phases">☽ ◐ ● ◑ ☾</div>
  {[17,16,18].map((index,i)=><div className={'pf-hero-tarot pf-hero-tarot-'+i} key={index}><span className="pf-hero-card-ornament">✧</span><ArcanaArt index={index} hero/><span className="pf-hero-card-ornament">✦</span></div>)}
  {['✦','✧','✦','✧','✧'].map((s,i)=><span key={i} className="pf-hero-spark" style={{'--spark-x':[13,83,91,8,73][i]+'%','--spark-y':[27,19,67,70,87][i]+'%'} as CSSProperties}>{s}</span>)}
 </div>
}
export function IndependenceArt(){
 return <svg className="pf-independence-art" viewBox="0 0 180 150" aria-hidden="true" fill="none">
  <circle cx="90" cy="75" r="60" stroke="#b8955c" opacity=".35"/><circle cx="90" cy="75" r="49" stroke="#b8955c" opacity=".35" strokeDasharray="2 5"/>
  <g transform="rotate(-13 90 75)"><rect x="58" y="15" width="64" height="120" rx="11" fill="#fff8e9" stroke="#ad8548" strokeWidth="2"/><rect x="64" y="22" width="52" height="106" rx="7" fill="#eee5f1" stroke="#c4a979"/><path d="M82 28h16M85 119h10" stroke="#a67d42" strokeLinecap="round" strokeWidth="2"/><path d="M90 48a23 23 0 0 0-19 36l-4 11 12-4a23 23 0 1 0 11-43Z" stroke="#8d6e40" strokeWidth="2.5"/><path d="M81 64c-6 8 12 24 19 17l4-5-9-5-4 4-8-8 2-4-5-6" stroke="#8d6e40" strokeWidth="2.4" strokeLinejoin="round"/><path d="M55 110 125 39" stroke="#6b4675" strokeWidth="5" strokeLinecap="round"/></g>
  <path d="M22 105q10-32 20-13M18 116q16-5 23 7M155 103q-10-32-20-13M160 116q-17-5-24 7" stroke="#b8955c" strokeWidth="1.5"/><path d="M29 36v12m-6-6h12M151 27v12m-6-6h12" stroke="#b8955c" strokeWidth="1.5"/>
 </svg>
}
