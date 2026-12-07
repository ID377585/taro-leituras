import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import {
  brandAssets, PublicBrandFooter, PublicBrandHeader,
  usePublicScrollEffects,
} from '../components/PublicBrand'

type CalendarRequest = { id:string; starts_at:string; duration_minutes:number; client_name:string; status:string; created_at:string }
type BookingEvent = { id: string; event_type: string; created_at: string }
type Booking = {
  id: string
  client_name: string
  status: string
  payment_status: string
  created_at: string
  consultation_slots: { starts_at: string; ends_at: string; price_cents: number } | null
  consultation_booking_events?: BookingEvent[]
}

const formatDate = (date: string) => new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
}).format(new Date(date))

const eventLabel = (event: string) => ({
  requested: 'Solicitação criada',
  confirmed: 'Consulta confirmada',
  canceled: 'Consulta cancelada',
  completed: 'Consulta concluída',
  payment_pending: 'Pagamento iniciado',
  paid: 'Pagamento confirmado',
  refunded: 'Pagamento estornado',
} as Record<string, string>)[event] || event

const statusLabel = (status: string) => ({
  requested: 'Aguardando confirmação',
  confirmed: 'Confirmada',
  canceled: 'Cancelada',
  completed: 'Concluída',
} as Record<string, string>)[status] || status

export default function ClientPortalPage() {
  const { session, signOut } = useAuth()
  const [items, setItems] = useState<Booking[]>([])
  const [dateRequests, setDateRequests] = useState<CalendarRequest[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [payingId, setPayingId] = useState('')
  usePublicScrollEffects()

  useEffect(() => {
    if (!session) return
    let alive = true
    const load = () => {
      void Promise.all([
        supabase.from('consultation_bookings')
          .select('id,client_name,status,payment_status,created_at,consultation_slots(starts_at,ends_at,price_cents),consultation_booking_events(id,event_type,created_at)')
          .eq('client_user_id',session.user.id).order('created_at',{ascending:false}),
        supabase.from('consultation_date_requests')
          .select('id,client_name,starts_at,duration_minutes,status,created_at')
          .eq('client_user_id',session.user.id).order('created_at',{ascending:false}),
      ]).then(([bookings,requests]) => {
        if(!alive)return
        if(bookings.error||requests.error)setError('Não foi possível carregar suas solicitações.')
        else{
          setItems((bookings.data??[]) as unknown as Booking[])
          setDateRequests((requests.data??[]) as CalendarRequest[])
        }
      })
    }
    load()
    const channel = supabase.channel('consultation-client-' + session.user.id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'consultation_bookings',
        filter: 'client_user_id=eq.' + session.user.id,
      }, () => load())
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'consultation_date_requests',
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

  const downloadCalendar = (booking: Booking) => {
    const starts = booking.consultation_slots?.starts_at
    const ends = booking.consultation_slots?.ends_at
    if (!starts) return
    const start = new Date(starts)
    const end = ends ? new Date(ends) : new Date(start.getTime() + 60 * 60 * 1000)
    const toCalendarDate = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const calendar = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Taro Leituras//pt-BR', 'BEGIN:VEVENT',
      'UID:' + booking.id + '@taro-leituras.vercel.app',
      'DTSTAMP:' + toCalendarDate(new Date()),
      'DTSTART:' + toCalendarDate(start),
      'DTEND:' + toCalendarDate(end),
      'SUMMARY:Consulta de Tarô com Patrick Fernandez',
      'DESCRIPTION:Consulte os detalhes na área do consulente.',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const file = new Blob([calendar], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'consulta-taro.ics'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const checkoutTest = async (id: string) => {
    setPayingId(id); setError('')
    const { data, error: paymentError } = await supabase.functions.invoke('consultation-checkout', {
      body: { booking_id: id },
    })
    setPayingId('')
    if (paymentError || !data?.url) {
      setError('Checkout de testes indisponível. Nenhuma cobrança foi realizada.')
      return
    }
    try {
      const url = new URL(String(data.url))
      if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('Invalid payment URL')
      window.location.assign(url.toString())
    } catch {
      setError('A página de pagamento retornada é inválida.')
    }
  }

  const cancelBooking = async (booking: Booking) => {
    if (!window.confirm('Cancelar esta consulta? Essa ação não confirma estorno de pagamentos.')) return
    setBusy(true); setError('')
    const { error: cancelError } = await supabase.from('consultation_bookings')
      .update({ status: 'canceled' }).eq('id', booking.id)
    setBusy(false)
    if (cancelError) setError('Não foi possível cancelar. Consulte o profissional, especialmente se houver pagamento confirmado.')
  }

  const cancelSuggestedDate=async(request:CalendarRequest)=>{
    if(!window.confirm('Cancelar a solicitação dessa data?'))return
    setBusy(true);setError('')
    const {error:cancelError}=await supabase.from('consultation_date_requests')
      .update({status:'canceled'}).eq('id',request.id)
    setBusy(false)
    if(cancelError)setError('Não foi possível cancelar a data solicitada.')
  }

  const visibleDateRequests=dateRequests.filter(req=>req.status!=='confirmed')

  const signIn = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError('')
    const { error: loginError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin + '/consulente' },
    })
    setBusy(false)
    if (loginError) setError('Não foi possível enviar o link de acesso.')
    else setSent(true)
  }

  return <main className="pf-site">
    <PublicBrandHeader compact/>
    <section className="pf-page-banner">
      <div className="pf-container pf-page-banner-grid">
        <div data-reveal>
          <span className="pf-overline">ÁREA PRIVADA DO CONSULENTE</span>
          <h1>Suas consultas, sempre <em>por perto.</em></h1>
          <p>Um espaço seguro para acompanhar reservas, confirmações e os próximos encontros.</p>
          <div className="pf-banner-meta"><span>Reservas</span><span>Confirmações</span><span>Seu histórico</span></div>
        </div>
        <div className="pf-banner-photo" aria-hidden="true">
          <img src={brandAssets.reading} alt="" width={810} height={1080} data-parallax/>
        </div>
      </div>
    </section>

    <section className="pf-portal-main">
      <div className="pf-container">
        {!session ? <div className="pf-portal-grid">
          <div className="pf-portal-intro" data-reveal>
            <span className="pf-overline">SUA EXPERIÊNCIA CONTINUA AQUI</span>
            <h2>Um espaço só seu, com todo cuidado.</h2>
            <p>Entre com seu e-mail para consultar o andamento da sua reserva e encontrar suas informações de atendimento em um único lugar.</p>
            <div className="pf-feature-points">
              <span>Acesso sem senha</span><span>Privacidade</span><span>Informações organizadas</span>
            </div>
            <div className="pf-portal-photo">
              <img src={brandAssets.portrait} alt="Patrick Fernandez em seu espaço de atendimento"
                width={810} height={1080} loading="lazy" decoding="async" data-parallax/>
            </div>
          </div>
          <div className="pf-portal-auth" data-reveal data-delay="1">
            <div className="pf-step-tag"><span>✦</span> ACESSO SEGURO</div>
            <h2>Entre na sua área.</h2>
            <p>Você não precisa memorizar uma senha. Enviamos um link de acesso ao e-mail informado.</p>
            <form className="pf-form" onSubmit={signIn}>
              <label className="field">Seu e-mail
                <input required type="email" autoComplete="email" placeholder="voce@exemplo.com"
                  value={email} onChange={event => setEmail(event.target.value)}/>
              </label>
              <button className="pf-btn pf-btn-primary" disabled={busy}>
                {busy ? 'Enviando link…' : 'Receber meu link de acesso'}
                {!busy && <span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
              {sent && <div role="status" className="pf-notice">Link enviado. Confira a sua caixa de entrada e abra a mensagem para continuar.</div>}
            </form>
            <p className="pf-form-note">Somente quem tem acesso ao e-mail cadastrado poderá abrir suas consultas.</p>
          </div>
        </div> : <div className="pf-portal-logged">
          <div className="pf-portal-welcome" data-reveal>
            <div>
              <span className="pf-overline">BEM-VINDO À SUA ÁREA</span>
              <h2>Meu espaço de consultas</h2>
              <p className="pf-muted-small">Conectado como {session.user.email}</p>
            </div>
            <div className="pf-buttons">
              <Link className="pf-btn pf-btn-primary" to="/reservar">Agendar outra leitura <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
              <button className="pf-btn pf-btn-outline" type="button" onClick={() => void signOut()}>Sair</button>
            </div>
          </div>
          {items.length === 0 && visibleDateRequests.length === 0 && <div className="pf-client-empty" data-reveal>
            <img src={brandAssets.tarot} width={68} height={68} alt="" aria-hidden="true"/>
            <div>
              <span className="pf-overline">SUA JORNADA COMEÇA AQUI</span>
              <h3>Ainda não há consultas registradas.</h3>
              <p>Escolha um horário para sua primeira leitura e acompanhe tudo por aqui.</p>
              <Link className="pf-btn pf-btn-outline" to="/reservar">Escolher um horário <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
            </div>
          </div>}
          {visibleDateRequests.map((request,index)=><article className="pf-client-card pf-client-date-request" key={request.id} data-reveal data-delay={String((index%3)+1)}>
            <div>
              <span className="pf-client-status" data-state={request.status==='requested'?'requested':'canceled'}>
                {request.status==='requested'?'Aguardando confirmação':request.status==='declined'?'Data não confirmada':'Solicitação cancelada'}
              </span>
              <h3>{formatDate(request.starts_at)}</h3>
              <div className="pf-client-meta">
                <span><strong>Horário sugerido pelo calendário</strong></span>
                <span>Duração: {request.duration_minutes} minutos</span>
                <span>{request.status==='requested'
                  ? 'A data está aguardando análise. Ainda não existe reserva confirmada ou cobrança.'
                  : request.status==='declined'
                    ? 'O profissional não confirmou esse horário. Você pode solicitar uma nova data.'
                    : 'Essa solicitação foi cancelada.'}</span>
              </div>
            </div>
            <div className="pf-client-actions">
              {request.status==='requested' &&
                <button className="pf-btn pf-btn-quiet pf-btn-sm" type="button" disabled={busy}
                  onClick={()=>void cancelSuggestedDate(request)}>Cancelar solicitação</button>}
              <Link className="pf-btn pf-btn-outline pf-btn-sm" to="/reservar">Escolher outra data</Link>
            </div>
          </article>)}
          {items.map((item, index) => <article className="pf-client-card" key={item.id} data-reveal data-delay={String((index % 3) + 1)}>
            <div>
              <span className="pf-client-status" data-state={item.status}>{statusLabel(item.status)}</span>
              <h3>{item.consultation_slots?.starts_at ? formatDate(item.consultation_slots.starts_at) : 'Horário a confirmar'}</h3>
              <div className="pf-client-meta">
                <span>Consulente: <strong>{item.client_name}</strong></span>
                <span>Pagamento: <strong>{item.payment_status === 'paid' ? 'Confirmado' : 'Ainda não realizado'}</strong></span>
                <span>As informações são atualizadas conforme o andamento da consulta.</span>
              </div>
            </div>
            <div className="pf-client-actions">
              {item.status === 'confirmed' && <button className="pf-btn pf-btn-outline pf-btn-sm" type="button"
                onClick={() => downloadCalendar(item)}>Adicionar à minha agenda</button>}
              {(item.status === 'requested' || item.status === 'confirmed')
                && item.payment_status !== 'paid' && item.consultation_slots?.starts_at
                && new Date(item.consultation_slots.starts_at).getTime() - Date.now() > 2*60*60*1000
                && <button className="pf-btn pf-btn-quiet pf-btn-sm" type="button" disabled={busy}
                  onClick={() => void cancelBooking(item)}>Cancelar minha consulta</button>}
              {item.status === 'confirmed' && item.payment_status !== 'paid'
                && import.meta.env.VITE_TARO_STRIPE_TEST_CHECKOUT_ENABLED === 'true'
                && <button className="pf-btn pf-btn-primary pf-btn-sm" type="button" disabled={payingId === item.id}
                  onClick={() => void checkoutTest(item.id)}>
                  {payingId === item.id ? 'Abrindo Stripe…' : 'Pagar no Stripe — AMBIENTE DE TESTE'}
                </button>}
            </div>
            {(item.consultation_booking_events?.length ?? 0) > 0 && <div className="pf-client-timeline">
              <h4>Histórico desta consulta</h4>
              <div className="pf-timeline-items">
                {[...(item.consultation_booking_events ?? [])]
                  .sort((a, b) => a.created_at.localeCompare(b.created_at))
                  .map(event => <div className="pf-timeline-item" key={event.id}>
                    <i aria-hidden="true"/>
                    <strong>{eventLabel(event.event_type)}</strong>
                    <small>{formatDate(event.created_at)}</small>
                  </div>)}
              </div>
            </div>}
          </article>)}
          <div className="pf-portal-actions">
            <Link className="pf-btn pf-btn-outline" to="/inicio">Voltar à página inicial</Link>
          </div>
        </div>}
        {error && <div className="pf-notice pf-notice-error" role="alert" style={{marginTop:24}}>{error}</div>}
      </div>
    </section>
    <PublicBrandFooter/>
  </main>
}
