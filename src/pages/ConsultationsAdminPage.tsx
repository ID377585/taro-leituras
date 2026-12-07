import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

type Slot = { id:string; practitioner_id:string; starts_at:string; ends_at:string; price_cents:number; is_active:boolean }
type Booking = { id:string; slot_id:string; client_name:string; client_email:string; client_phone:string; status:string; payment_status:string; consultation_slots:{starts_at:string}|null }
const fmt = (d:string) => new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(d))

export default function ConsultationsAdminPage(){
 const { session } = useAuth()
 const [slots,setSlots] = useState<Slot[]>([])
 const [bookings,setBookings] = useState<Booking[]>([])
 const [when,setWhen] = useState('')
 const [minutes,setMinutes] = useState('60')
 const [price,setPrice] = useState('')
 const [message,setMessage] = useState('')
 const [busy,setBusy] = useState(false)
 const load = async () => {
  const [a,b]=await Promise.all([
   supabase.from('consultation_slots').select('*').order('starts_at',{ascending:true}).limit(100),
   supabase.from('consultation_bookings').select('id,slot_id,client_name,client_email,client_phone,status,payment_status,consultation_slots(starts_at)').order('created_at',{ascending:false}).limit(100),
  ])
  if(a.error||b.error){setMessage('Não foi possível carregar a agenda. Confira as permissões e a migração do banco.');return}
  setSlots((a.data??[]) as Slot[]);setBookings((b.data??[]) as unknown as Booking[])
 }
 useEffect(()=>{void load()},[])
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
 const updateStatus=async(b:Booking,status:'confirmed'|'canceled')=>{
  setBusy(true);setMessage('')
  const {error}=await supabase.from('consultation_bookings').update({status}).eq('id',b.id)
  setBusy(false)
  if(error)setMessage('Não foi possível atualizar a reserva.')
  else{setMessage(status==='confirmed'?'Consulta confirmada.':'Consulta cancelada.');await load()}
 }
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
