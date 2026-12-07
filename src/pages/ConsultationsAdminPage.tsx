import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

type Slot = { id:string; practitioner_id:string; starts_at:string; ends_at:string; price_cents:number; is_active:boolean }
type Booking = { id:string; slot_id:string; client_name:string; client_email:string; client_phone:string; status:string; payment_status:string; consultation_slots:{starts_at:string}|null }
type CalendarRequest = { id:string; client_name:string; client_email:string; client_phone:string; starts_at:string; duration_minutes:number; status:string; booking_id:string|null }
const fmt = (d:string) => new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(d))

export default function ConsultationsAdminPage(){
 const { session } = useAuth()
 const [slots,setSlots] = useState<Slot[]>([])
 const [bookings,setBookings] = useState<Booking[]>([])
 const [calendarRequests,setCalendarRequests] = useState<CalendarRequest[]>([])
 const [requestPrices,setRequestPrices] = useState<Record<string,string>>({})
 const [when,setWhen] = useState('')
 const [minutes,setMinutes] = useState('60')
 const [price,setPrice] = useState('')
 const [message,setMessage] = useState('')
 const [busy,setBusy] = useState(false)

 const load = async () => {
  const [a,b,c]=await Promise.all([
   supabase.from('consultation_slots').select('*').order('starts_at',{ascending:true}).limit(100),
   supabase.from('consultation_bookings').select('id,slot_id,client_name,client_email,client_phone,status,payment_status,consultation_slots(starts_at)').order('created_at',{ascending:false}).limit(100),
   supabase.from('consultation_date_requests').select('id,client_name,client_email,client_phone,starts_at,duration_minutes,status,booking_id').order('created_at',{ascending:false}).limit(100),
  ])
  if(a.error||b.error||c.error){setMessage('Não foi possível carregar a agenda. Confira as permissões e a migração do banco.');return}
  setSlots((a.data??[]) as Slot[])
  setBookings((b.data??[]) as unknown as Booking[])
  setCalendarRequests((c.data??[]) as CalendarRequest[])
 }

 useEffect(()=>{
  void load()
  const channel=supabase.channel('consultation-admin')
    .on('postgres_changes',{event:'*',schema:'public',table:'consultation_bookings'},()=>void load())
    .on('postgres_changes',{event:'*',schema:'public',table:'consultation_date_requests'},()=>void load())
    .subscribe()
  return()=>{void supabase.removeChannel(channel)}
 },[])

 const createSlot=async(e:FormEvent)=>{
  e.preventDefault();if(!session?.user||!when)return
  const start=new Date(when)
  const mins=Number(minutes)
  const cents=price.trim()===''?0:Math.round(Number(price.replace(',','.'))*100)
  if(!Number.isFinite(start.valueOf())||start<=new Date()||mins<15||mins>240||!Number.isInteger(cents)||cents<0) {
   setMessage('Confira data, duração e valor.');return
  }
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_slots').insert({
   practitioner_id:session.user.id,
   starts_at:start.toISOString(),
   ends_at:new Date(start.getTime()+mins*60000).toISOString(),
   price_cents:cents,
  })
  setBusy(false)
  if(error)setMessage(error.code==='23505'?'Já existe um horário nessa data.':'Não foi possível adicionar o horário.')
  else{setMessage('Horário publicado na agenda.');setWhen('');await load()}
 }

 const updateStatus=async(b:Booking,status:'confirmed'|'canceled'|'completed')=>{
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_bookings').update({status}).eq('id',b.id)
  setBusy(false)
  if(error)setMessage('Não foi possível atualizar a reserva.')
  else{setMessage(status==='confirmed'?'Consulta confirmada.':status==='completed'?'Consulta concluída.':'Consulta cancelada.');await load()}
 }

 const copyConfirmation = async (b:Booking) => {
  const when = b.consultation_slots?.starts_at ? fmt(b.consultation_slots.starts_at) : 'horário a confirmar'
  const text = 'Olá, '+b.client_name+'. Sua consulta de Tarô com Patrick Fernandez está confirmada para '+when+'. Você pode acompanhar os detalhes em https://taro-leituras.vercel.app/consulente'
  try { await navigator.clipboard.writeText(text); setMessage('Mensagem de confirmação copiada.') }
  catch { setMessage('Não foi possível copiar automaticamente.') }
 }

 const approveCalendarRequest=async(request:CalendarRequest)=>{
  const raw=requestPrices[request.id]?.trim()||''
  const cents=raw ? Math.round(Number(raw.replace(',','.'))*100) : 0
  if(!Number.isInteger(cents)||cents<0||cents>5000000){
   setMessage('Informe um valor válido ou deixe vazio para confirmar sem valor definido.')
   return
  }
  setBusy(true);setMessage('')
  const {error}=await supabase.rpc('confirm_calendar_request',{
   p_request_id:request.id,p_price_cents:cents,
  })
  setBusy(false)
  if(error){
   setMessage(error.message.includes('Horarios sobrepostos')
    ? 'Já há uma consulta nesse período. Combine outro horário com o cliente.'
    : 'Não foi possível confirmar. Confira a disponibilidade e tente novamente.')
  }else{
   setMessage('Data confirmada. A reserva já aparece na área do consulente.')
   await load()
  }
 }

 const declineCalendarRequest=async(request:CalendarRequest)=>{
  if(!window.confirm('Recusar a data solicitada por '+request.client_name+'?'))return
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_date_requests')
   .update({status:'declined'}).eq('id',request.id)
  setBusy(false)
  if(error)setMessage('Não foi possível recusar essa solicitação.')
  else{setMessage('Solicitação recusada. O status ficará visível ao consulente.');await load()}
 }

 const pendingCalendarRequests=calendarRequests.filter(r=>r.status==='requested')
 const pendingCount=bookings.filter(b=>b.status==='requested').length
 const confirmedCount=bookings.filter(b=>b.status==='confirmed').length
 const paidCount=bookings.filter(b=>b.payment_status==='paid').length

 return <div className="stack">
  <section className="card stack">
   <div className="kicker">Agenda de atendimento</div><h2>Consultas e reservas</h2>
   <p className="muted">Organize horários disponíveis e confirme solicitações de clientes. Os pagamentos continuam desabilitados até a homologação do Stripe Kratelis.</p>
   {message&&<div className="alert info" role="status">{message}</div>}
   <form className="grid cols-3" onSubmit={createSlot}>
    <label className="field">Início da consulta
     <input required type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/>
    </label>
    <label className="field">Duração
     <select value={minutes} onChange={e=>setMinutes(e.target.value)}>
      <option value="30">30 minutos</option><option value="45">45 minutos</option><option value="60">60 minutos</option><option value="90">90 minutos</option>
     </select>
    </label>
    <label className="field">Valor em reais (opcional)
     <input type="text" inputMode="decimal" placeholder="A confirmar" value={price} onChange={e=>setPrice(e.target.value)}/>
    </label>
    <button className="btn gold" disabled={busy||!when}>Publicar horário</button>
   </form>
  </section>
  <section className="grid cols-3">
   <div className="stat"><div className="v">{pendingCount+pendingCalendarRequests.length}</div><div className="l">Aguardando confirmação (inclui datas sugeridas)</div></div>
   <div className="stat"><div className="v">{confirmedCount}</div><div className="l">Confirmadas</div></div>
   <div className="stat"><div className="v">{paidCount}</div><div className="l">Pagamentos confirmados</div></div>
  </section>
  <section className="card stack">
   <div className="kicker">Calendário do consulente</div>
   <h2>Datas e horários sugeridos</h2>
   <p className="muted">O cliente escolhe uma data pelo calendário público. Confirme somente quando puder atendê-lo; a aprovação cria a reserva na agenda automaticamente.</p>
   {pendingCalendarRequests.length===0&&<p className="muted">Nenhuma sugestão de data aguardando resposta.</p>}
   {pendingCalendarRequests.map(request=><article className="consultation-row pf-admin-request" key={request.id}>
    <div className="stack" style={{gap:5}}>
     <strong>{request.client_name}</strong>
     <span>{fmt(request.starts_at)} · {request.duration_minutes} minutos</span>
     <span className="muted">{request.client_email}{request.client_phone?' · '+request.client_phone:''}</span>
     <span className="badge gold">Aguardando sua aprovação</span>
    </div>
    <div className="pf-admin-request-actions">
     <label className="field">Valor da consulta em R$ (opcional)
      <input type="text" inputMode="decimal" value={requestPrices[request.id]||''}
       placeholder="Ex.: 150,00" onChange={event=>setRequestPrices(prev=>({...prev,[request.id]:event.target.value}))}/>
     </label>
     <div className="public-actions">
      <button className="btn sm" disabled={busy} onClick={()=>void approveCalendarRequest(request)}>Confirmar data</button>
      <button className="btn ghost sm" disabled={busy} onClick={()=>void declineCalendarRequest(request)}>Recusar</button>
     </div>
    </div>
   </article>)}
  </section>
  <section className="card stack">
   <h2>Solicitações recebidas</h2>
   {bookings.length===0&&<p className="muted">Nenhuma consulta solicitada ainda.</p>}
   {bookings.map(b=><article className="consultation-row" key={b.id}>
    <div className="stack" style={{gap:4}}>
     <strong>{b.client_name}</strong>
     <span>{b.consultation_slots?.starts_at?fmt(b.consultation_slots.starts_at):'Sem horário'}</span>
     <span className="muted">{b.client_email}{b.client_phone?' · '+b.client_phone:''}</span>
     <span className="muted">Status: {b.status} · Pagamento: {b.payment_status}</span>
    </div>
    <div className="public-actions">
     {b.status==='requested'&&<button className="btn sm" disabled={busy} onClick={()=>void updateStatus(b,'confirmed')}>Confirmar</button>}
     {b.status==='confirmed'&&<button className="btn ghost sm" disabled={busy} onClick={()=>void copyConfirmation(b)}>Copiar confirmação</button>}
     {b.status==='confirmed'&&<button className="btn sm" disabled={busy} onClick={()=>void updateStatus(b,'completed')}>Concluir</button>}
     {b.status!=='canceled'&&b.status!=='completed'&&<button className="btn ghost sm" disabled={busy} onClick={()=>void updateStatus(b,'canceled')}>Cancelar</button>}
    </div>
   </article>)}
  </section>
  <section className="card stack">
   <h2>Horários publicados</h2>
   {slots.length===0&&<p className="muted">Nenhum horário publicado.</p>}
   {slots.map(s=><div key={s.id} className="consultation-row">
    <span>{fmt(s.starts_at)}</span><span className="muted">{s.is_active?'Publicado':'Oculto'}</span>
    <span>{s.price_cents>0?(s.price_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Valor a confirmar'}</span>
    <button className="btn ghost sm" disabled={busy} onClick={async()=>{
     if(bookings.some(b=>b.slot_id===s.id&&b.status!=='canceled')){setMessage('Este horário possui reserva. Cancele a reserva antes de ocultá-lo.');return}
     setBusy(true);const {error}=await supabase.from('consultation_slots').update({is_active:!s.is_active}).eq('id',s.id);setBusy(false)
     if(error)setMessage('Não foi possível atualizar a disponibilidade.');else await load()
    }}>{s.is_active?'Ocultar':'Publicar'}</button>
   </div>)}
  </section>
 </div>
}
