import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import type { ReadingType } from '../types'

type Slot = {
  id:string; practitioner_id:string; starts_at:string; ends_at:string;
  price_cents:number; is_active:boolean; is_bookable:boolean; reading_type_id:string|null
}
type Booking = {
  id:string; slot_id:string; client_name:string; client_email:string; client_phone:string;
  status:string; payment_status:string; reading_type_id:string|null; client_question:string; client_context:string;
  session_id:string|null; shared_at:string|null;
  consultation_slots:{starts_at:string}|null;
  reading_types:{name:string}|null;
}
type CalendarRequest = {
  id:string; client_name:string; client_email:string; client_phone:string; starts_at:string;
  duration_minutes:number; status:string; booking_id:string|null; reading_type_id:string|null;
  client_question:string; client_context:string; reading_types:{name:string}|null
}
type Feedback = { rating:number; comment:string; testimonial_consent:boolean; created_at:string }

const fmt = (d:string) => new Intl.DateTimeFormat('pt-BR',{
  dateStyle:'medium',timeStyle:'short',timeZone:'America/Sao_Paulo',
}).format(new Date(d))
const money=(cents:number)=>cents>0
  ?(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
  :'Valor a confirmar'

export default function ConsultationsAdminPage(){
 const {session,profile}=useAuth()
 const [owners,setOwners]=useState<{id:string;full_name:string}[]>([])
 const [ownerFilter,setOwnerFilter]=useState('')
 const owner=profile?.role==='admin' ? ownerFilter : session?.user.id||''
 useEffect(()=>{if(profile?.role==='admin')void supabase.from('profiles').select('id,full_name').in('role',['admin','tarologist']).order('full_name').then(({data})=>setOwners(data??[]))},[profile?.id,profile?.role])
 const [types,setTypes]=useState<(ReadingType & {practitioner_id:string})[]>([])
 const [slots,setSlots]=useState<Slot[]>([])
 const [bookings,setBookings]=useState<Booking[]>([])
 const [calendarRequests,setCalendarRequests]=useState<CalendarRequest[]>([])
 const [feedback,setFeedback]=useState<Feedback[]>([])
 const [when,setWhen]=useState('')
 const [readingTypeId,setReadingTypeId]=useState('')
 const [requestPrices,setRequestPrices]=useState<Record<string,string>>({})
 const [message,setMessage]=useState('')
 const [busy,setBusy]=useState(false)

 const requestSequence=useRef(0)
 const load=async()=>{
  const sequence=++requestSequence.current
  const scope=owner
  const typeQuery=supabase.from('reading_types').select('*').eq('active',true)
  const slotQuery=supabase.from('consultation_slots').select('*')
  const bookingQuery=supabase.from('consultation_bookings').select('id,slot_id,client_name,client_email,client_phone,status,payment_status,reading_type_id,client_question,client_context,session_id,shared_at,consultation_slots!inner(starts_at,practitioner_id),reading_types(name)')
  const requestQuery=supabase.from('consultation_date_requests').select('id,client_name,client_email,client_phone,starts_at,duration_minutes,status,booking_id,reading_type_id,client_question,client_context,reading_types(name)')
  const feedbackQuery=supabase.from('consultation_feedback').select('rating,comment,testimonial_consent,created_at,consultation_bookings!inner(consultation_slots!inner(practitioner_id))')
  const [t,a,b,c,f]=await Promise.all([
   (scope?typeQuery.eq('practitioner_id',scope):typeQuery).order('sort'),
   (scope?slotQuery.eq('practitioner_id',scope):slotQuery).order('starts_at',{ascending:true}).limit(150),
   (scope?bookingQuery.eq('consultation_slots.practitioner_id',scope):bookingQuery).order('created_at',{ascending:false}).limit(150),
   (scope?requestQuery.eq('practitioner_id',scope):requestQuery).order('created_at',{ascending:false}).limit(150),
   (scope?feedbackQuery.eq('consultation_bookings.consultation_slots.practitioner_id',scope):feedbackQuery).order('created_at',{ascending:false}).limit(100),
  ])
  if(sequence!==requestSequence.current)return
  if(t.error||a.error||b.error||c.error||f.error){
   setMessage('Não foi possível carregar toda a central de atendimento.')
   return
  }
  const list=(t.data??[]) as (ReadingType & {practitioner_id:string})[]
  setTypes(list)
  setReadingTypeId(previous=>list.some(t=>t.id===previous)?previous:list[0]?.id||'')
  setSlots((a.data??[]) as Slot[])
  setBookings((b.data??[]) as unknown as Booking[])
  setCalendarRequests((c.data??[]) as unknown as CalendarRequest[])
  setFeedback((f.data??[]) as Feedback[])
 }

 useEffect(()=>{
  void load()
  const channel=supabase.channel('consultation-admin')
   .on('postgres_changes',{event:'*',schema:'public',table:'consultation_bookings'},()=>void load())
   .on('postgres_changes',{event:'*',schema:'public',table:'consultation_date_requests'},()=>void load())
   .subscribe()
  return()=>{requestSequence.current++;void supabase.removeChannel(channel)}
 },[owner,profile?.id])

 const service=useMemo(()=>types.find(t=>t.id===readingTypeId)??null,[types,readingTypeId])
 const pendingCalendarRequests=calendarRequests.filter(r=>r.status==='requested')
 const pendingBookings=bookings.filter(b=>b.status==='requested')
 const confirmedBookings=bookings.filter(b=>b.status==='confirmed')
 const paidCount=bookings.filter(b=>b.payment_status==='paid').length
 const avgRating=feedback.length?feedback.reduce((sum,item)=>sum+item.rating,0)/feedback.length:0

 const createSlot=async(e:FormEvent)=>{
  e.preventDefault()
  if(!session?.user||!when||!service||service.practitioner_id!==(owner||session.user.id))return
  const start=new Date(when)
  if(!Number.isFinite(start.valueOf())||start<=new Date()){setMessage('Escolha uma data futura válida.');return}
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_slots').insert({
   practitioner_id:owner||session.user.id,
   starts_at:start.toISOString(),
   ends_at:new Date(start.getTime()+(service.duration_minutes||60)*60000).toISOString(),
   price_cents:service.price_cents||0,
   reading_type_id:service.id,
  })
  setBusy(false)
  if(error)setMessage(error.code==='23505'?'Já existe um horário iniciando nesse momento.':'Não foi possível publicar o horário.')
  else{setMessage('Horário publicado no calendário público.');setWhen('');await load()}
 }

 const updateStatus=async(b:Booking,status:'confirmed'|'canceled'|'completed')=>{
  setBusy(true);setMessage('')
  const {error,data}=await supabase.from('consultation_bookings').update({status}).eq('id',b.id).select('id').maybeSingle()
  setBusy(false)
  if(error||!data)setMessage('Não foi possível atualizar a reserva.')
  else{
   setMessage(status==='confirmed'
    ?'Consulta confirmada. A sala segura e a ficha do cliente foram preparadas automaticamente.'
    :status==='completed'?'Consulta marcada como concluída.':'Consulta cancelada.')
   await load()
  }
 }

 const approveCalendarRequest=async(request:CalendarRequest)=>{
  const raw=requestPrices[request.id]?.trim()||''
  const cents=raw?Math.round(Number(raw.replace(',','.'))*100):0
  if(!Number.isInteger(cents)||cents<0||cents>5000000){setMessage('Informe um valor válido ou deixe vazio para usar o valor da modalidade.');return}
  setBusy(true);setMessage('')
  const {error}=await supabase.rpc('confirm_calendar_request',{p_request_id:request.id,p_price_cents:cents})
  setBusy(false)
  if(error)setMessage(error.message.includes('Horarios sobrepostos')?'Já existe atendimento nesse período.':'Não foi possível confirmar. Confira a disponibilidade.')
  else{setMessage('Data confirmada. Reserva, cliente e sala foram preparados automaticamente.');await load()}
 }

 const declineCalendarRequest=async(request:CalendarRequest)=>{
  if(!window.confirm('Recusar a data solicitada por '+request.client_name+'?'))return
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_date_requests').update({status:'declined'}).eq('id',request.id)
  setBusy(false)
  if(error)setMessage('Não foi possível recusar essa solicitação.')
  else{setMessage('Solicitação recusada e atualizada para o consulente.');await load()}
 }

 const copyConfirmation=async(b:Booking)=>{
  const when=b.consultation_slots?.starts_at?fmt(b.consultation_slots.starts_at):'horário a confirmar'
  const modality=b.reading_types?.name?' ('+b.reading_types.name+')':''
  const text='Olá, '+b.client_name+'. Sua consulta de Tarô'+modality+' está confirmada para '+when+'. Acompanhe os detalhes e o acesso à sala em https://taro-leituras.vercel.app/consulente'
  try{await navigator.clipboard.writeText(text);setMessage('Mensagem de confirmação copiada.')}
  catch{setMessage('Não foi possível copiar automaticamente.')}
 }

 return <div className="stack">
  <section className="card stack">
   <div className="session-row">
    <div className="grow">
     <div className="kicker">Central de atendimento</div>
     <h2>Agenda, aprovações e próximas consultas</h2>
     <p className="muted">Modalidade, preço, cliente, pergunta e sala agora permanecem vinculados no mesmo fluxo.</p>
    </div>
    <Link className="btn ghost sm" to="/tipos-de-leitura">Configurar modalidades</Link>
   </div>
   {profile?.role==='admin'&&<label className="field">Profissional responsável<select value={ownerFilter} onChange={e=>{requestSequence.current++;setOwnerFilter(e.target.value);setTypes([]);setSlots([]);setBookings([]);setCalendarRequests([]);setFeedback([])}}><option value="">Todos os profissionais</option>{owners.map(p=><option key={p.id} value={p.id}>{p.full_name||'Profissional'}</option>)}</select></label>}
   {message&&<div className="alert info" role="status">{message}</div>}
   <form className="grid cols-3" onSubmit={createSlot}>
    <label className="field">Modalidade
     <select value={readingTypeId} onChange={e=>setReadingTypeId(e.target.value)}>
      {types.map(type=><option value={type.id} key={type.id}>{type.name}</option>)}
     </select>
    </label>
    <label className="field">Início da consulta
     <input required type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/>
    </label>
    <div className="stat" style={{alignSelf:'end'}}>
     <div className="l">Regra da modalidade</div>
     <div style={{fontWeight:700}}>{service?(service.duration_minutes||60)+' min · '+money(service.price_cents||0):'Selecione a modalidade'}</div>
    </div>
    <button className="btn gold" disabled={busy||!when||!service||service.practitioner_id!==(owner||session?.user.id)}>Publicar horário</button>
   </form>
  </section>

  <section className="grid cols-4">
   <div className="stat"><div className="v">{pendingBookings.length+pendingCalendarRequests.length}</div><div className="l">Aguardando decisão</div></div>
   <div className="stat"><div className="v">{confirmedBookings.length}</div><div className="l">Confirmadas</div></div>
   <div className="stat"><div className="v">{paidCount}</div><div className="l">Pagamentos confirmados</div></div>
   <div className="stat"><div className="v">{feedback.length?avgRating.toFixed(1):'—'}</div><div className="l">Avaliação média</div></div>
  </section>

  <section className="card stack">
   <div><div className="kicker">Calendário do consulente</div><h2>Datas e horários sugeridos</h2></div>
   {pendingCalendarRequests.length===0&&<p className="muted">Nenhuma sugestão aguardando resposta.</p>}
   {pendingCalendarRequests.map(request=><article className="consultation-row pf-admin-request" key={request.id}>
    <div className="stack" style={{gap:5}}>
     <strong>{request.client_name}</strong>
     <span>{request.reading_types?.name||'Modalidade a definir'} · {fmt(request.starts_at)} · {request.duration_minutes} min</span>
     <span className="muted">{request.client_email}{request.client_phone?' · '+request.client_phone:''}</span>
     {request.client_question&&<span><strong>Pergunta:</strong> {request.client_question}</span>}
     {request.client_context&&<span className="muted"><strong>Contexto:</strong> {request.client_context}</span>}
     <span className="badge gold">Aguardando aprovação</span>
    </div>
    <div className="pf-admin-request-actions">
     <label className="field">Preço especial em R$ (opcional)
      <input type="text" inputMode="decimal" value={requestPrices[request.id]||''} placeholder="Vazio = preço da modalidade"
       onChange={e=>setRequestPrices(prev=>({...prev,[request.id]:e.target.value}))}/>
     </label>
     <div className="public-actions">
      <button className="btn sm" disabled={busy} onClick={()=>void approveCalendarRequest(request)}>Confirmar e preparar sala</button>
      <button className="btn ghost sm" disabled={busy} onClick={()=>void declineCalendarRequest(request)}>Recusar</button>
     </div>
    </div>
   </article>)}
  </section>

  <section className="card stack">
   <div><div className="kicker">Reservas</div><h2>Atendimentos</h2></div>
   {bookings.length===0&&<p className="muted">Nenhuma consulta registrada ainda.</p>}
   {bookings.map(b=><article className="consultation-row" key={b.id}>
    <div className="stack" style={{gap:4}}>
     <div><strong>{b.client_name}</strong> <span className={'badge '+(b.status==='confirmed'?'live':b.status==='completed'?'done':'gold')}>{b.status}</span></div>
     <span>{b.reading_types?.name||'Leitura'} · {b.consultation_slots?.starts_at?fmt(b.consultation_slots.starts_at):'Sem horário'}</span>
     <span className="muted">{b.client_email}{b.client_phone?' · '+b.client_phone:''} · Pagamento: {b.payment_status}</span>
     {b.client_question&&<span><strong>Pergunta:</strong> {b.client_question}</span>}
     {b.shared_at&&<span className="muted">Resumo compartilhado com o cliente ✓</span>}
    </div>
    <div className="public-actions">
     {b.status==='requested'&&<button className="btn sm" disabled={busy} onClick={()=>void updateStatus(b,'confirmed')}>Confirmar</button>}
     {b.status==='confirmed'&&b.session_id&&<Link className="btn sm" to={'/leitura/'+b.session_id}>Entrar na sala</Link>}
     {b.status==='confirmed'&&<button className="btn ghost sm" disabled={busy} onClick={()=>void copyConfirmation(b)}>Copiar confirmação</button>}
     {b.status==='confirmed'&&<button className="btn ghost sm" disabled={busy} onClick={()=>void updateStatus(b,'completed')}>Concluir</button>}
     {b.session_id&&<Link className="btn ghost sm" to={'/historico/'+b.session_id}>Ficha da leitura</Link>}
     {b.status!=='canceled'&&b.status!=='completed'&&<button className="btn ghost sm" disabled={busy} onClick={()=>void updateStatus(b,'canceled')}>Cancelar</button>}
    </div>
   </article>)}
  </section>

  <section className="card stack">
   <div><div className="kicker">Horários publicados</div><h2>Disponibilidade do calendário</h2></div>
   {slots.length===0&&<p className="muted">Nenhum horário publicado. Clientes ainda podem sugerir datas pelo calendário público.</p>}
   {slots.map(slot=>{
    const type=types.find(t=>t.id===slot.reading_type_id)
    return <div key={slot.id} className="consultation-row">
     <span>{fmt(slot.starts_at)}</span><span>{type?.name||'Modalidade não vinculada'}</span>
     <span className="muted">{slot.is_bookable?'Disponível':'Reservado'} · {money(slot.price_cents)}</span>
     <button className="btn ghost sm" disabled={busy||!slot.is_bookable} onClick={async()=>{
      setBusy(true);const {error}=await supabase.from('consultation_slots').update({is_active:!slot.is_active}).eq('id',slot.id);setBusy(false)
      if(error)setMessage('Não foi possível atualizar a disponibilidade.');else await load()
     }}>{slot.is_active?'Ocultar':'Publicar'}</button>
    </div>
   })}
  </section>

  {feedback.length>0&&<section className="card stack">
   <div><div className="kicker">Pós-atendimento</div><h2>Avaliações recebidas</h2></div>
   {feedback.slice(0,8).map((item,index)=><div className="pos-chip filled" key={index}>
    <span className="n">{item.rating}★</span>
    <div style={{flex:1}}><strong>{item.comment||'Sem comentário'}</strong><div className="muted" style={{fontSize:12}}>{fmt(item.created_at)} · {item.testimonial_consent?'Autorizou uso como depoimento':'Uso público não autorizado'}</div></div>
   </div>)}
  </section>}
 </div>
}
