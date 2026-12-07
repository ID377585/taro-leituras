import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

type BookingEvent = { id:string; event_type:string; created_at:string }
type Booking = {
 id: string; client_name: string; status: string; payment_status: string; created_at: string;
 consultation_slots: { starts_at: string; ends_at: string; price_cents: number } | null
 consultation_booking_events?: BookingEvent[]
}
const formatDate = (d: string) => new Intl.DateTimeFormat('pt-BR', {
 dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
}).format(new Date(d))
const eventLabel = (event:string) => ({
 requested:'Solicitação criada', confirmed:'Consulta confirmada', canceled:'Consulta cancelada',
 completed:'Consulta concluída', payment_pending:'Pagamento iniciado',
 paid:'Pagamento confirmado', refunded:'Pagamento estornado',
} as Record<string,string>)[event] || event

export default function ClientPortalPage() {
 const { session, signOut } = useAuth()
 const [items, setItems] = useState<Booking[]>([])
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [email, setEmail] = useState('')
 const [sent, setSent] = useState(false)
 const [payingId, setPayingId] = useState('')

 useEffect(() => {
  if (!session) return
  let alive = true
  const load = () => {
    void supabase.from('consultation_bookings')
      .select('id,client_name,status,payment_status,created_at,consultation_slots(starts_at,ends_at,price_cents),consultation_booking_events(id,event_type,created_at)')
      .eq('client_user_id', session.user.id).order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!alive) return
        if (error) setError('Não foi possível carregar suas reservas.')
        else setItems((data ?? []) as unknown as Booking[])
      })
  }
  load()
  const channel = supabase.channel('consultation-client-' + session.user.id)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'consultation_bookings',
      filter: 'client_user_id=eq.' + session.user.id,
    }, () => load()).subscribe()
  const onFocus = () => load()
  window.addEventListener('focus', onFocus)
  return () => {
    alive = false
    window.removeEventListener('focus', onFocus)
    void supabase.removeChannel(channel)
  }
 }, [session?.user.id])

 const downloadCalendar = (b: Booking) => {
  const starts = b.consultation_slots?.starts_at
  const ends = b.consultation_slots?.ends_at
  if (!starts) return
  const start = new Date(starts)
  const end = ends ? new Date(ends) : new Date(start.getTime() + 60*60*1000)
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const calendar = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Taro Leituras//pt-BR','BEGIN:VEVENT',
    'UID:'+b.id+'@taro-leituras.vercel.app','DTSTAMP:'+fmt(new Date()),'DTSTART:'+fmt(start),
    'DTEND:'+fmt(end),'SUMMARY:Consulta de Tarô com Patrick Fernandez',
    'DESCRIPTION:Consulte os detalhes na área do consulente.','END:VEVENT','END:VCALENDAR'].join('\r\n')
  const file = new Blob([calendar], {type:'text/calendar;charset=utf-8'})
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url; a.download = 'consulta-taro.ics'; a.click()
  URL.revokeObjectURL(url)
 }

 const checkoutTest = async (id: string) => {
  setPayingId(id); setError('')
  const {data,error} = await supabase.functions.invoke('consultation-checkout',{body:{booking_id:id}})
  setPayingId('')
  if(error || !data?.url){setError('Checkout de testes indisponível. Nenhuma cobrança foi realizada.');return}
  try {
   const url = new URL(String(data.url))
   if(url.protocol!=='https:' || url.hostname!=='checkout.stripe.com') throw new Error('Invalid payment URL')
   window.location.assign(url.toString())
  }catch{setError('A página de pagamento retornada é inválida.')}
 }

 const cancelBooking = async (b: Booking) => {
  if (!window.confirm('Cancelar esta consulta? Essa ação não confirma estorno de pagamentos.')) return
  setBusy(true); setError('')
  const {error} = await supabase.from('consultation_bookings').update({status:'canceled'}).eq('id',b.id)
  setBusy(false)
  if(error) setError('Não foi possível cancelar. Consulte o profissional, especialmente se houver pagamento confirmado.')
 }

 const signIn = async (e: React.FormEvent) => {
  e.preventDefault(); setBusy(true); setError('')
  const {error} = await supabase.auth.signInWithOtp({email:email.trim(),
   options:{emailRedirectTo:window.location.origin + '/consulente'}})
  setBusy(false)
  if (error) setError('Não foi possível enviar o link de acesso.')
  else setSent(true)
 }

 return <main className="public-site public-content">
  <header className="public-header">
   <Link to="/inicio" className="public-brand"><img src="/logo.png" alt="" /><span><strong>Patrick Fernandez</strong><small>Tarô Leituras</small></span></Link>
   {session && <button className="btn ghost sm" onClick={()=>void signOut()}>Sair</button>}
  </header>
  <div className="kicker">Área reservada</div><h1>Minhas consultas</h1>
  {!session ? <section className="card stack" style={{maxWidth:560}}>
   <p>Entre com seu e-mail para acessar suas solicitações de consulta, com segurança e sem senha.</p>
   <form className="stack" onSubmit={signIn}>
    <label className="field">E-mail de acesso<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button className="btn gold" disabled={busy}>{busy?'Enviando…':'Receber link seguro'}</button>
   </form>
   {sent&&<p role="status" className="alert ok">Link enviado. Confira seu e-mail.</p>}
  </section> : <section className="stack">
   <p className="muted">Acesso seguro de {session.user.email}.</p>
   {items.length===0&&<div className="card stack"><h2>Nenhuma consulta registrada</h2><p>Escolha seu primeiro horário disponível.</p><Link to="/reservar" className="btn gold">Ver horários</Link></div>}
   {items.map(item=><article key={item.id} className="card stack">
    <div className="kicker">Consulta · {item.status==='confirmed'?'Confirmada':item.status==='requested'?'Solicitada':item.status==='canceled'?'Cancelada':'Concluída'}</div>
    <h2>{item.consultation_slots?.starts_at?formatDate(item.consultation_slots.starts_at):'Horário a confirmar'}</h2>
    <p><strong>Nome:</strong> {item.client_name}</p>
    <p><strong>Pagamento:</strong> {item.payment_status==='paid'?'Confirmado':'Ainda não realizado'}</p>
    <p className="muted">Para alterar o horário, entre em contato com o profissional. Não realize transferências para pessoas desconhecidas.</p>
    {(item.consultation_booking_events?.length ?? 0)>0 && <div className="booking-timeline" aria-label="Histórico da consulta">
      {[...(item.consultation_booking_events ?? [])].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(ev=>
        <div className="booking-timeline-item" key={ev.id}><span className="booking-timeline-dot"/><div><strong>{eventLabel(ev.event_type)}</strong><small>{formatDate(ev.created_at)}</small></div></div>
      )}
    </div>}
    {(item.status==='requested'||item.status==='confirmed') && item.payment_status!=='paid'
      && item.consultation_slots?.starts_at
      && new Date(item.consultation_slots.starts_at).getTime()-Date.now()>2*60*60*1000
      && <button className="btn ghost sm" disabled={busy} onClick={()=>void cancelBooking(item)}>Cancelar minha consulta</button>}
    {item.status==='confirmed' && <button className="btn ghost sm" onClick={()=>downloadCalendar(item)}>Adicionar à minha agenda</button>}
    {item.status==='confirmed' && item.payment_status!=='paid'
     && import.meta.env.VITE_TARO_STRIPE_TEST_CHECKOUT_ENABLED==='true'
     && <button className="btn gold sm" disabled={payingId===item.id}
       onClick={()=>void checkoutTest(item.id)}>{payingId===item.id?'Abrindo Stripe…':'Pagar no Stripe — AMBIENTE DE TESTE'}</button>}
   </article>)}
  </section>}
  {error&&<div className="alert err" role="alert">{error}</div>}
  <div className="public-actions"><Link to="/reservar" className="btn gold">Reservar outra consulta</Link><Link to="/inicio" className="btn ghost">Página inicial</Link></div>
 </main>
}
