import '../styles/public-mystic.css'
import '../styles/client-mystic.css'
import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import {
  PublicBrandFooter, PublicBrandHeader,
  usePublicScrollEffects,
} from '../components/PublicBrand'

type CalendarRequest = {
  id:string; starts_at:string; duration_minutes:number; client_name:string; status:string; created_at:string;
  reading_type_id:string|null; client_question:string; client_context:string; reading_types:{name:string}|null
}
type BookingEvent = { id:string; event_type:string; created_at:string }
type Feedback = { booking_id:string; rating:number; comment:string; testimonial_consent:boolean }
type Booking = {
  id:string; client_name:string; status:string; payment_status:string; created_at:string;
  reading_type_id:string|null; client_question:string; client_context:string; session_id:string|null;
  shared_summary:string; shared_at:string|null; recording_consent_at:string|null; recording_consent_revoked_at:string|null;
  consultation_slots:{starts_at:string;ends_at:string;price_cents:number}|null;
  reading_types:{name:string;duration_minutes:number;price_cents:number}|null;
  consultation_booking_events?:BookingEvent[]
}
const formatDate=(date:string)=>new Intl.DateTimeFormat('pt-BR',{
  dateStyle:'full',timeStyle:'short',timeZone:'America/Sao_Paulo',
}).format(new Date(date))
const money=(cents:number)=>cents>0
 ?(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
 :'Valor a confirmar'
const eventLabel=(event:string)=>({
 requested:'Solicitação criada',confirmed:'Consulta confirmada',canceled:'Consulta cancelada',
 completed:'Consulta concluída',payment_pending:'Pagamento iniciado',paid:'Pagamento confirmado',refunded:'Pagamento estornado',
} as Record<string,string>)[event]||event
const statusLabel=(status:string)=>({
 requested:'Aguardando confirmação',confirmed:'Confirmada',canceled:'Cancelada',completed:'Concluída',
} as Record<string,string>)[status]||status

export default function ClientPortalPage(){
 const {session,signOut}=useAuth()
 const nav=useNavigate()
 const [items,setItems]=useState<Booking[]>([])
 const [dateRequests,setDateRequests]=useState<CalendarRequest[]>([])
 const [feedback,setFeedback]=useState<Feedback[]>([])
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')
 const [email,setEmail]=useState('')
 const [sent,setSent]=useState(false)
 const [payingId,setPayingId]=useState('')
 const [rating,setRating]=useState<Record<string,number>>({})
 const [comments,setComments]=useState<Record<string,string>>({})
 const [testimonial,setTestimonial]=useState<Record<string,boolean>>({})
 usePublicScrollEffects()

 const load=async(userId:string)=>{
  const [bookings,requests,reviews]=await Promise.all([
   supabase.from('consultation_bookings')
    .select('id,client_name,status,payment_status,created_at,reading_type_id,client_question,client_context,session_id,shared_summary,shared_at,recording_consent_at,recording_consent_revoked_at,consultation_slots(starts_at,ends_at,price_cents),reading_types(name,duration_minutes,price_cents),consultation_booking_events(id,event_type,created_at)')
    .eq('client_user_id',userId).order('created_at',{ascending:false}),
   supabase.from('consultation_date_requests')
    .select('id,client_name,starts_at,duration_minutes,status,created_at,reading_type_id,client_question,client_context,reading_types(name)')
    .eq('client_user_id',userId).order('created_at',{ascending:false}),
   supabase.from('consultation_feedback').select('booking_id,rating,comment,testimonial_consent')
    .eq('client_user_id',userId),
  ])
  if(bookings.error||requests.error||reviews.error){setError('Não foi possível carregar todas as informações da sua área.');return}
  setItems((bookings.data??[]) as unknown as Booking[])
  setDateRequests((requests.data??[]) as unknown as CalendarRequest[])
  setFeedback((reviews.data??[]) as Feedback[])
 }

 useEffect(()=>{
  if(!session)return
  let alive=true
  const reload=()=>{if(alive)void load(session.user.id)}
  reload()
  const channel=supabase.channel('consultation-client-'+session.user.id)
   .on('postgres_changes',{event:'*',schema:'public',table:'consultation_bookings',filter:'client_user_id=eq.'+session.user.id},reload)
   .on('postgres_changes',{event:'*',schema:'public',table:'consultation_date_requests',filter:'client_user_id=eq.'+session.user.id},reload)
   .subscribe()
  const onFocus=()=>reload()
  window.addEventListener('focus',onFocus)
  return()=>{alive=false;window.removeEventListener('focus',onFocus);void supabase.removeChannel(channel)}
 },[session?.user.id])

 const downloadCalendar=(booking:Booking)=>{
  const starts=booking.consultation_slots?.starts_at
  const ends=booking.consultation_slots?.ends_at
  if(!starts)return
  const start=new Date(starts),end=ends?new Date(ends):new Date(start.getTime()+60*60*1000)
  const fmt=(d:Date)=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
  const calendar=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Taro Leituras//pt-BR','BEGIN:VEVENT',
   'UID:'+booking.id+'@taro-leituras.vercel.app','DTSTAMP:'+fmt(new Date()),'DTSTART:'+fmt(start),'DTEND:'+fmt(end),
   'SUMMARY:Consulta de Tarô','DESCRIPTION:Acesse sua área do consulente para entrar na sala.',
   'END:VEVENT','END:VCALENDAR'].join('\r\n')
  const file=new Blob([calendar],{type:'text/calendar;charset=utf-8'})
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='consulta-taro.ics';a.click();URL.revokeObjectURL(url)
 }

 const openRoom=async(booking:Booking)=>{
  setBusy(true);setError('');setMessage('')
  const {data,error:roomError}=await supabase.rpc('get_client_booking_room',{p_booking_id:booking.id})
  setBusy(false)
  if(roomError){setError('Não foi possível liberar o acesso à sala.');return}
  if(!data?.ok){
   if(data?.reason==='early'&&data?.scheduled_at)setMessage('A sala será liberada 30 minutos antes da consulta: '+formatDate(data.scheduled_at))
   else setMessage('A sala ainda não está disponível para esta consulta.')
   return
  }
  nav('/sala/'+data.session_id+'?t='+encodeURIComponent(data.token))
 }

 const setRecording=async(booking:Booking,consent:boolean)=>{
  setBusy(true);setError('')
  const {error:consentError}=await supabase.rpc('set_recording_consent',{p_booking_id:booking.id,p_consent:consent})
  setBusy(false)
  if(consentError)setError('Não foi possível atualizar sua preferência de gravação.')
  else{setMessage(consent?'Autorização de gravação registrada.':'Autorização de gravação revogada.');if(session)await load(session.user.id)}
 }

 const checkoutTest=async(id:string)=>{
  setPayingId(id);setError('')
  const {data,error:paymentError}=await supabase.functions.invoke('consultation-checkout',{body:{booking_id:id}})
  setPayingId('')
  if(paymentError||!data?.url){setError('Checkout de testes indisponível. Nenhuma cobrança foi realizada.');return}
  try{
   const url=new URL(String(data.url))
   if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw new Error('invalid')
   window.location.assign(url.toString())
  }catch{setError('A página de pagamento retornada é inválida.')}
 }

 const cancelBooking=async(booking:Booking)=>{
  if(!window.confirm('Cancelar esta consulta? Essa ação não confirma estorno de pagamentos.'))return
  setBusy(true);setError('')
  const {error:cancelError}=await supabase.from('consultation_bookings').update({status:'canceled'}).eq('id',booking.id)
  setBusy(false)
  if(cancelError)setError('Não foi possível cancelar. Consulte o profissional, especialmente se houver pagamento confirmado.')
 }

 const cancelSuggestedDate=async(request:CalendarRequest)=>{
  if(!window.confirm('Cancelar a solicitação dessa data?'))return
  setBusy(true);setError('')
  const {error:cancelError}=await supabase.from('consultation_date_requests').update({status:'canceled'}).eq('id',request.id)
  setBusy(false)
  if(cancelError)setError('Não foi possível cancelar a data solicitada.')
 }

 const submitFeedback=async(bookingId:string)=>{
  if(!session)return
  const score=rating[bookingId]||0
  if(score<1||score>5){setError('Escolha uma nota de 1 a 5 estrelas.');return}
  setBusy(true);setError('')
  const {error:feedbackError}=await supabase.from('consultation_feedback').insert({
   booking_id:bookingId,client_user_id:session.user.id,rating:score,
   comment:(comments[bookingId]||'').trim(),testimonial_consent:Boolean(testimonial[bookingId]),
  })
  setBusy(false)
  if(feedbackError)setError('Não foi possível enviar sua avaliação.')
  else{setMessage('Obrigado pela avaliação.');await load(session.user.id)}
 }

 const signIn=async(event:FormEvent)=>{
  event.preventDefault();setBusy(true);setError('')
  const {error:loginError}=await supabase.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:window.location.origin+'/consulente'}})
  setBusy(false)
  if(loginError)setError('Não foi possível enviar o link de acesso.');else setSent(true)
 }

 const visibleDateRequests=dateRequests.filter(req=>req.status!=='confirmed')
 const feedbackByBooking=new Map(feedback.map(item=>[item.booking_id,item]))

 return <main className="pf-site pf-mystic-home pf-mystic-client">
  <PublicBrandHeader compact/>
  <section className="pf-page-banner pf-client-mystic-banner">
   <div className="pf-container pf-page-banner-grid">
    <div data-reveal>
     <span className="pf-overline">ÁREA PRIVADA DO CONSULENTE</span>
     <h1>Da reserva ao pós-consulta, <em>tudo em um só lugar.</em></h1>
     <p>Acompanhe aprovação, pagamento, acesso à sala, consentimento de gravação e os materiais que forem compartilhados com você.</p>
     <div className="pf-banner-meta"><span>Reservas</span><span>Sala segura</span><span>Histórico</span></div>
    </div>
    <div className="pf-client-hero-art" aria-hidden="true">
     <div className="pf-client-hero-halo"/>
     <div className="pf-client-hero-photo"><img src="/branding/platform/professional-reading-photo.webp" alt="" width={1000} height={1000} decoding="async"/></div>
     <div className="pf-client-hero-phases">☽ ◐ ✦ ◑ ☾</div>
    </div>
   </div>
  </section>

  <section className="pf-portal-main"><div className="pf-container">
   {!session?<div className="pf-portal-grid">
    <div className="pf-portal-intro" data-reveal>
     <span className="pf-overline">SUA EXPERIÊNCIA CONTINUA AQUI</span><h2>Um espaço só seu, com todo cuidado.</h2>
     <p>Entre com seu e-mail para acompanhar solicitações, consultas confirmadas e materiais compartilhados.</p>
     <div className="pf-feature-points"><span>Acesso sem senha</span><span>Privacidade</span><span>Informações organizadas</span></div>
     <div className="pf-client-journey" aria-label="Etapas da sua consulta">
      {[
       {art:'priestess-arcana.webp',title:'Antes da consulta',description:'Acompanhe suas solicitações e horários.'},
       {art:'magician-arcana.webp',title:'Durante a consulta',description:'Acesse a sala quando estiver disponível.'},
       {art:'star-arcana.webp',title:'Após a consulta',description:'Revisite os materiais compartilhados.'}
      ].map((step,index)=><article className="pf-client-journey-card" key={step.title}>
       <span className="pf-client-journey-number">{String(index+1).padStart(2,'0')}</span>
       <img src={'/branding/platform/resource-art/'+step.art} alt="" loading="lazy" decoding="async" width={600} height={520}/>
       <h3>{step.title}</h3><p>{step.description}</p>
      </article>)}
     </div>
    </div>
    <div className="pf-portal-auth" data-reveal data-delay="1">
     <div className="pf-client-auth-emblem" aria-hidden="true">✧</div><div className="pf-step-tag"><span>✦</span> ACESSO SEGURO</div><h2>Entre na sua área.</h2>
     <p>Enviamos um link ao seu e-mail. Você não precisa memorizar senha.</p>
     <form className="pf-form" onSubmit={signIn}>
      <label className="field">Seu e-mail<input required type="email" autoComplete="email" placeholder="voce@exemplo.com" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <button className="pf-btn pf-btn-primary" disabled={busy}>{busy?'Enviando link…':'Receber meu link de acesso'}{!busy&&<span className="pf-btn-arrow" aria-hidden="true">↗</span>}</button>
      {sent&&<div role="status" className="pf-notice">Link enviado. Confira a caixa de entrada.</div>}
     </form>
    </div>
   </div>:<div className="pf-portal-logged">
    <div className="pf-portal-welcome" data-reveal>
     <div><span className="pf-overline">BEM-VINDO À SUA ÁREA</span><h2>Meu espaço de consultas</h2><p className="pf-muted-small">Conectado como {session.user.email}</p></div>
     <div className="pf-buttons"><Link className="pf-btn pf-btn-primary" to="/reservar">Agendar outra leitura <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link><button className="pf-btn pf-btn-outline" type="button" onClick={()=>void signOut()}>Sair</button></div>
    </div>
    {message&&<div className="pf-notice" role="status">{message}</div>}
    {items.length===0&&visibleDateRequests.length===0&&<div className="pf-client-empty" data-reveal>
     <img src="/branding/platform/resource-art/star-arcana.webp" width={104} height={90} alt="" aria-hidden="true"/>
     <div><span className="pf-overline">SUA JORNADA COMEÇA AQUI</span><h3>Ainda não há consultas registradas.</h3><p>Escolha uma modalidade e uma data para sua primeira leitura.</p><Link className="pf-btn pf-btn-outline" to="/reservar">Escolher uma consulta</Link></div>
    </div>}

    {visibleDateRequests.map((request,index)=><article className="pf-client-card pf-client-date-request" key={request.id} data-reveal data-delay={String((index%3)+1)}>
     <div>
      <span className="pf-client-status" data-state={request.status==='requested'?'requested':'canceled'}>{request.status==='requested'?'Aguardando confirmação':request.status==='declined'?'Data não confirmada':'Solicitação cancelada'}</span>
      <h3>{request.reading_types?.name||'Leitura'} · {formatDate(request.starts_at)}</h3>
      <div className="pf-client-meta"><span>Duração: {request.duration_minutes} min</span>{request.client_question&&<span>Pergunta: <strong>{request.client_question}</strong></span>}<span>{request.status==='requested'?'A data está aguardando análise; ainda não há cobrança ou sala confirmada.':request.status==='declined'?'O horário não foi confirmado. Você pode solicitar outra data.':'Essa solicitação foi cancelada.'}</span></div>
     </div>
     <div className="pf-client-actions">
      {request.status==='requested'&&<button className="pf-btn pf-btn-quiet pf-btn-sm" type="button" disabled={busy} onClick={()=>void cancelSuggestedDate(request)}>Cancelar solicitação</button>}
      <Link className="pf-btn pf-btn-outline pf-btn-sm" to="/reservar">Escolher outra data</Link>
     </div>
    </article>)}

    {items.map((item,index)=>{
     const consent=Boolean(item.recording_consent_at&&!item.recording_consent_revoked_at)
     const review=feedbackByBooking.get(item.id)
     return <article className="pf-client-card" key={item.id} data-reveal data-delay={String((index%3)+1)}>
      <div>
       <span className="pf-client-status" data-state={item.status}>{statusLabel(item.status)}</span>
       <h3>{item.reading_types?.name||'Leitura'} · {item.consultation_slots?.starts_at?formatDate(item.consultation_slots.starts_at):'Horário a confirmar'}</h3>
       <div className="pf-client-meta">
        <span>Duração: <strong>{item.reading_types?.duration_minutes||'—'} min</strong> · Valor: <strong>{money(item.consultation_slots?.price_cents??item.reading_types?.price_cents??0)}</strong></span>
        <span>Pagamento: <strong>{item.payment_status==='paid'?'Confirmado':'Ainda não realizado'}</strong></span>
        {item.client_question&&<span>Sua pergunta: <strong>{item.client_question}</strong></span>}
       </div>
      </div>
      <div className="pf-client-actions">
       {item.status==='confirmed'&&<button className="pf-btn pf-btn-primary pf-btn-sm" type="button" disabled={busy} onClick={()=>void openRoom(item)}>Entrar na sala</button>}
       {item.status==='confirmed'&&<button className="pf-btn pf-btn-outline pf-btn-sm" type="button" onClick={()=>downloadCalendar(item)}>Adicionar à agenda</button>}
       {item.status==='confirmed'&&<button className="pf-btn pf-btn-quiet pf-btn-sm" type="button" disabled={busy} onClick={()=>void setRecording(item,!consent)}>{consent?'Revogar gravação':'Autorizar gravação'}</button>}
       {(item.status==='requested'||item.status==='confirmed')&&item.payment_status!=='paid'&&item.consultation_slots?.starts_at&&new Date(item.consultation_slots.starts_at).getTime()-Date.now()>2*60*60*1000&&<button className="pf-btn pf-btn-quiet pf-btn-sm" type="button" disabled={busy} onClick={()=>void cancelBooking(item)}>Cancelar consulta</button>}
       {item.status==='confirmed'&&item.payment_status!=='paid'&&import.meta.env.VITE_TARO_STRIPE_TEST_CHECKOUT_ENABLED==='true'&&<button className="pf-btn pf-btn-primary pf-btn-sm" type="button" disabled={payingId===item.id} onClick={()=>void checkoutTest(item.id)}>{payingId===item.id?'Abrindo Stripe…':'Pagar no Stripe — TESTE'}</button>}
      </div>
      <div className="pf-client-timeline">
       <h4>Privacidade e acompanhamento</h4>
       <div className="pf-timeline-items">
        <div className="pf-timeline-item"><i aria-hidden="true"/><strong>Gravação:</strong><small>{consent?'autorizada por você':'não autorizada'}</small></div>
        {[...(item.consultation_booking_events??[])].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(event=><div className="pf-timeline-item" key={event.id}><i aria-hidden="true"/><strong>{eventLabel(event.event_type)}</strong><small>{formatDate(event.created_at)}</small></div>)}
       </div>
      </div>
      {item.shared_at&&item.shared_summary&&<div className="pf-client-timeline"><h4>Resumo compartilhado pelo profissional</h4><p style={{whiteSpace:'pre-wrap'}}>{item.shared_summary}</p></div>}
      {item.status==='completed'&&!review&&<div className="pf-client-timeline">
       <h4>Como foi sua experiência?</h4>
       <div className="pf-review-stars" role="group" aria-label="Avaliação de 1 a 5 estrelas">
        {[1,2,3,4,5].map(star=><button type="button" key={star} className={star<=(rating[item.id]||0)?'selected':''} onClick={()=>setRating(prev=>({...prev,[item.id]:star}))}>{star}★</button>)}
       </div>
       <textarea className="pf-review-comment" maxLength={2000} placeholder="Comentário opcional" value={comments[item.id]||''} onChange={e=>setComments(prev=>({...prev,[item.id]:e.target.value}))}/>
       <label className="pf-consent"><input type="checkbox" checked={Boolean(testimonial[item.id])} onChange={e=>setTestimonial(prev=>({...prev,[item.id]:e.target.checked}))}/><span>Autorizo que este comentário seja avaliado para uso como depoimento público. Meu nome não deve ser publicado automaticamente.</span></label>
       <button className="pf-btn pf-btn-primary pf-btn-sm" type="button" disabled={busy} onClick={()=>void submitFeedback(item.id)}>Enviar avaliação</button>
      </div>}
      {review&&<div className="pf-client-timeline"><h4>Sua avaliação</h4><p>{review.rating}★ {review.comment&&'· '+review.comment}</p></div>}
     </article>
    })}
   </div>}
   {error&&<div className="pf-notice pf-notice-error" role="alert" style={{marginTop:24}}>{error}</div>}
  </div></section>
  <PublicBrandFooter/>
 </main>
}
