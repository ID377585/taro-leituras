import {useEffect,useState,type FormEvent,type CSSProperties} from 'react'
import {supabase} from '../lib/supabase'
type Review={owner_id:string;display_name:string;rating:number;comment:string;approved:boolean}
const fields='owner_id,display_name,rating,comment,approved'
const empty=(owner_id:string,name:string):Review=>({owner_id,display_name:name.slice(0,80),rating:5,comment:'',approved:false})
export function PlatformReviewForm({ownerId,name}:{ownerId:string;name:string}){
 const [review,setReview]=useState(()=>empty(ownerId,name)),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[consent,setConsent]=useState(false),[status,setStatus]=useState('')
 useEffect(()=>{let live=true;setReady(false);void supabase.from('platform_testimonials').select(fields).eq('owner_id',ownerId).maybeSingle().then(({data,error})=>{if(!live)return;if(error){setStatus('Não foi possível carregar sua avaliação.');return}setReview(data as Review??empty(ownerId,name));setConsent(!!data);setReady(true)});return()=>{live=false}},[ownerId,name])
 const save=async(e:FormEvent)=>{e.preventDefault();if(!ready||busy||!consent)return;setBusy(true);setStatus('');try{const {error}=await supabase.from('platform_testimonials').upsert({...review,owner_id:ownerId,display_name:review.display_name.trim(),comment:review.comment.trim(),approved:false,updated_at:new Date().toISOString()},{onConflict:'owner_id'});if(error)throw error;setReview(r=>({...r,approved:false}));window.dispatchEvent(new Event('platform-testimonials-changed'));setStatus('Avaliação enviada para revisão editorial. Obrigado por compartilhar sua experiência.')}catch{setStatus('Não foi possível enviar a avaliação. Confira os campos.')}finally{setBusy(false)}}
 const remove=async()=>{
  if(!ready||busy||!window.confirm('Retirar seu depoimento da página pública? Seu perfil profissional continuará como está.'))return
  setBusy(true);setStatus('')
  try{
   const {error}=await supabase.from('platform_testimonials').delete().eq('owner_id',ownerId).select('owner_id')
   if(error)throw error
   const {data:remaining,error:checkError}=await supabase.from('platform_testimonials').select('owner_id').eq('owner_id',ownerId).maybeSingle()
   if(checkError||remaining)throw Error('Retirada não confirmada')
   setReview(empty(ownerId,name));setConsent(false);setStatus('Avaliação retirada da página pública. Seu perfil profissional não foi alterado.')
   window.dispatchEvent(new Event('platform-testimonials-changed'))
  }catch{setStatus('Não foi possível confirmar a retirada. Atualize a página e confira sua avaliação antes de tentar novamente.')}finally{setBusy(false)}
 }
 return <form className="card stack" onSubmit={save}><div><div className="kicker">Sua experiência</div><h2>Avalie a plataforma</h2><p className="muted">Conte como o Tarô Leituras funciona para você, com pontos positivos e sugestões. Não inclua dados de consulentes.</p><p className="muted">Seu depoimento é independente do perfil com sua foto e biografia. Para ocultar o perfil, desmarque a autorização em Dados de apresentação e contato e salve.</p></div><fieldset className="stack" disabled={!ready||busy} style={{border:0,padding:0,minWidth:0}}>
 <label className="field">Nome de exibição público<input required maxLength={80} value={review.display_name} onChange={e=>setReview(r=>({...r,display_name:e.target.value}))}/></label>
 <label className="field">Nota<select value={review.rating} onChange={e=>setReview(r=>({...r,rating:Number(e.target.value)}))}>{[1,2,3,4,5].map(n=><option value={n} key={n}>{n} de 5 estrelas</option>)}</select></label>
 <label className="field">Seu depoimento<textarea required minLength={20} maxLength={1200} rows={5} value={review.comment} onChange={e=>setReview(r=>({...r,comment:e.target.value}))}/></label>
 <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={consent} onChange={e=>setConsent(e.target.checked)}/> Autorizo a publicação do nome de exibição, nota e comentário.</label>
 </fieldset>{status&&<p role="status" className="alert info">{status}</p>}<p className="muted">{review.approved?'Publicado. Alterações passam por nova revisão.':'Depoimentos são revisados antes da publicação, independentemente da nota.'}</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="btn gold" disabled={!ready||busy||!consent}>Enviar avaliação</button><button type="button" className="btn ghost" disabled={!ready||busy} onClick={()=>void remove()}>Retirar avaliação</button></div></form>
}
export function PlatformReviewModeration(){
 const [rows,setRows]=useState<Review[]>([]),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
 const load=async()=>{const {data,error}=await supabase.from('platform_testimonials').select(fields).order('updated_at',{ascending:false}).limit(200);if(error)setStatus('Não foi possível carregar avaliações.');else setRows((data??[]) as Review[])}
 useEffect(()=>{void load()},[])
 const approve=async(r:Review)=>{setBusy(true);setStatus('');const {error}=await supabase.from('platform_testimonials').update({approved:!r.approved}).eq('owner_id',r.owner_id).select('owner_id').single();if(error)setStatus('Não foi possível atualizar a publicação.');else{window.dispatchEvent(new Event('platform-testimonials-changed'));await load()}setBusy(false)}
 return <section className="card stack"><h2>Depoimentos sobre a plataforma</h2><p className="muted">Revise apenas autenticidade, privacidade e conteúdo impróprio. Não descarte avaliações por terem notas baixas. Não altere o texto de terceiros.</p>{status&&<p role="status">{status}</p>}{!rows.length&&<p>Nenhuma avaliação recebida.</p>}{rows.map(r=><article key={r.owner_id} className="card stack"><strong>{r.display_name} · {r.rating}/5</strong><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.comment}</p><button type="button" className="btn ghost sm" disabled={busy} onClick={()=>void approve(r)}>{r.approved?'Retirar publicação':'Aprovar publicação'}</button></article>)}</section>
}
function ReviewCard({review:r}:{review:Review}){
 return <article className="pf-service-card pf-review-card"><div className="pf-review-stars" aria-label={r.rating+' de 5 estrelas'}>{'★'.repeat(r.rating)+'☆'.repeat(5-r.rating)}</div><p>{r.comment}</p><footer><strong>{r.display_name}</strong><small>Profissional cadastrado</small></footer></article>
}
export function PlatformTestimonials(){
 const [reviews,setReviews]=useState<Review[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[page,setPage]=useState(0),[paused,setPaused]=useState(false)
 useEffect(()=>{
  let live=true,request=0
  const refresh=async(hidePrevious=false)=>{
   const current=++request
   if(hidePrevious){setReviews([]);setLoading(true);setFailed(false)}
   try{
    const {data,error}=await supabase.from('platform_testimonials').select(fields).eq('approved',true).order('updated_at',{ascending:false}).order('owner_id').range(page*25,page*25+24)
    if(!live||current!==request)return
    if(error)throw error
    setReviews((data??[]) as Review[]);setFailed(false)
   }catch{
    if(!live||current!==request)return
    setReviews([]);setFailed(true)
   }finally{if(live&&current===request)setLoading(false)}
  }
  const revalidate=()=>{if(document.visibilityState==='visible')void refresh(true)}
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},30000)
  void refresh(true)
  window.addEventListener('focus',revalidate)
  window.addEventListener('pageshow',revalidate)
  window.addEventListener('platform-testimonials-changed',revalidate)
  document.addEventListener('visibilitychange',revalidate)
  return()=>{
   live=false;window.clearInterval(timer)
   window.removeEventListener('focus',revalidate)
   window.removeEventListener('pageshow',revalidate)
   window.removeEventListener('platform-testimonials-changed',revalidate)
   document.removeEventListener('visibilitychange',revalidate)
  }
 },[page])
 const moving=reviews.length>1
 return <section className="pf-section pf-section-soft" id="depoimentos">
  <div className="pf-container"><span className="pf-overline">EXPERIÊNCIAS DA COMUNIDADE</span><h2 className="pf-section-title">Depoimentos de quem utiliza a plataforma</h2><p className="pf-section-lead">Avaliações enviadas por profissionais cadastrados e autorizadas para publicação.</p>
   {loading?<p>Carregando avaliações…</p>:failed?<p>Avaliações temporariamente indisponíveis.</p>:!reviews.length?<p>{page===0?'Ainda não há depoimentos autorizados. Seja uma das primeiras pessoas a compartilhar sua experiência em Minha conta.':'Não há mais avaliações nesta página.'}</p>:<div className={'pf-review-carousel'+(moving?' pf-review-moving':'')+(paused?' pf-review-paused':'')} aria-label="Depoimentos da comunidade">
    <div className="pf-review-viewport" tabIndex={moving?0:undefined} aria-label="Avaliações">
     <div className="pf-review-track" style={{'--review-duration':Math.max(48,reviews.length*24)+'s'} as CSSProperties} key={page}>
      <div className="pf-review-group">{reviews.map(r=><ReviewCard key={r.owner_id} review={r}/>)}</div>
      {moving&&<div className="pf-review-group pf-review-copy" aria-hidden="true">{reviews.map(r=><ReviewCard key={r.owner_id} review={r}/>)}</div>}
     </div>
    </div>
    {moving&&<button type="button" className="pf-btn pf-btn-outline pf-review-toggle" aria-pressed={paused} onClick={()=>setPaused(p=>!p)}>{paused?'Retomar movimento':'Pausar movimento'}</button>}
   </div>}
   <div className="pf-buttons">{page>0&&<button className="pf-btn pf-btn-outline" onClick={()=>setPage(p=>p-1)} disabled={loading}>Anterior</button>}{reviews.length===25&&<button className="pf-btn pf-btn-outline" onClick={()=>setPage(p=>p+1)} disabled={loading}>Mais depoimentos</button>}</div>
  </div>
 </section>
}
