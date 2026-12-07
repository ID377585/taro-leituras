import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import {
  brandAssets, BrandOrchid, PublicBrandFooter, PublicBrandHeader,
  usePublicScrollEffects,
} from '../components/PublicBrand'

type Slot = { id: string; practitioner_id: string; starts_at: string; ends_at: string; price_cents: number }
const zone = 'America/Sao_Paulo'
const dayKey = (value: string) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric',
}).format(new Date(value))
const dayLabel = (value: string) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: zone, weekday: 'short', day: '2-digit', month: 'short',
}).format(new Date(value))
const longDay = (value: string) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: zone, dateStyle: 'full',
}).format(new Date(value))
const hourLabel = (value: string) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: zone, hour: '2-digit', minute: '2-digit',
}).format(new Date(value))
const formatPrice = (value: number) => value > 0
  ? (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  : 'Valor a confirmar'

export default function BookingPage() {
  const { session } = useAuth()
  const [slots, setSlots] = useState<Slot[]>([])
  const [selectedDay, setSelectedDay] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [sentMagicLink, setSentMagicLink] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  usePublicScrollEffects()

  const selected = useMemo(() => slots.find(slot => slot.id === selectedId), [slots, selectedId])
  const days = useMemo(() => {
    const unique = new Map<string, string>()
    slots.forEach(slot => {
      const key = dayKey(slot.starts_at)
      if (!unique.has(key)) unique.set(key, slot.starts_at)
    })
    return Array.from(unique, ([key, date]) => ({ key, date }))
  }, [slots])
  const activeDay = selectedDay && days.some(day => day.key === selectedDay) ? selectedDay : (days[0]?.key ?? '')
  const filteredSlots = useMemo(() => slots.filter(slot => dayKey(slot.starts_at) === activeDay), [slots, activeDay])

  useEffect(() => {
    let active = true
    void supabase.from('consultation_slots')
      .select('id,practitioner_id,starts_at,ends_at,price_cents')
      .eq('is_active', true)
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true }).limit(40)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setMessage('A agenda ainda está sendo configurada. Tente novamente mais tarde.')
          return
        }
        setSlots((data ?? []) as Slot[])
      })
    return () => { active = false }
  }, [])

  const sendLink = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.includes('@')) { setMessage('Informe um e-mail válido.'); return }
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin + '/reservar' },
    })
    setBusy(false)
    if (error) setMessage('Não foi possível enviar o acesso. Confira seu e-mail e tente novamente.')
    else setSentMagicLink(true)
  }

  const reserve = async (event: FormEvent) => {
    event.preventDefault()
    if (!session || !selected || !consent || name.trim().length < 2) return
    setBusy(true); setMessage('')
    const { error } = await supabase.from('consultation_bookings').insert({
      slot_id: selected.id,
      client_user_id: session.user.id,
      client_name: name.trim(),
      client_email: session.user.email || email.trim(),
      client_phone: phone.trim(),
    })
    setBusy(false)
    if (error) {
      setMessage(error.code === '23505'
        ? 'Este horário foi reservado por outra pessoa. Selecione outro horário.'
        : 'Não foi possível registrar a solicitação. Verifique os dados e tente novamente.')
    } else setSuccess(true)
  }

  return <main className="pf-site">
    <PublicBrandHeader compact/>
    <section className="pf-page-banner">
      <div className="pf-container pf-page-banner-grid">
        <div data-reveal>
          <span className="pf-overline">CONSULTA INDIVIDUAL · ONLINE</span>
          <h1>Um momento reservado <em>para você.</em></h1>
          <p>Escolha um horário, confirme seus dados e acompanhe sua consulta com tranquilidade.</p>
          <div className="pf-banner-meta" aria-label="Etapas do agendamento">
            <span>01 · Horário</span><span>02 · Seus dados</span><span>03 · Confirmação</span>
          </div>
        </div>
        <div className="pf-banner-photo" aria-hidden="true">
          <img src={brandAssets.portrait} alt="" width={810} height={1080} data-parallax/>
          <BrandOrchid/>
        </div>
      </div>
    </section>

    <section className="pf-booking-main">
      <div className="pf-container">
        {success ? <div className="pf-success-panel" role="status" data-reveal>
          <div className="pf-success-symbol" aria-hidden="true">✓</div>
          <span className="pf-overline">SOLICITAÇÃO REGISTRADA</span>
          <h2>Seu pedido foi recebido.</h2>
          <p>Acompanhe o andamento da reserva pela sua área do consulente. O horário estará confirmado quando o profissional aprovar a solicitação.</p>
          <Link className="pf-btn pf-btn-primary" to="/consulente">Acompanhar minha reserva <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div> : <div className="pf-booking-grid">
          <section className="pf-panel" data-reveal>
            <div className="pf-step-tag"><span>01</span> DISPONIBILIDADE</div>
            <h2>Escolha sua data e horário</h2>
            <p className="pf-panel-intro">Todos os horários seguem o fuso de Brasília. Escolha o que funciona melhor para você.</p>
            {slots.length === 0 ? <div className="pf-empty" role="status">
              <span className="pf-empty-symbol" aria-hidden="true">✧</span>
              <strong>Novos horários serão publicados em breve.</strong>
              <p>A agenda ainda não tem datas disponíveis. Você pode acessar sua área para acompanhar suas consultas ou voltar depois.</p>
              <Link to="/consulente" className="pf-btn pf-btn-outline pf-btn-sm">Minhas consultas</Link>
            </div> : <>
              <div className="pf-day-filters" role="group" aria-label="Selecionar dia">
                {days.map(day => <button key={day.key} type="button" className="pf-day-chip"
                  aria-pressed={day.key === activeDay}
                  onClick={() => {
                    setSelectedDay(day.key)
                    if (selected && dayKey(selected.starts_at) !== day.key) setSelectedId('')
                  }}>
                  {dayLabel(day.date)}
                </button>)}
              </div>
              <div className="pf-slot-grid" role="group" aria-label="Horários disponíveis no dia escolhido">
                {filteredSlots.map(slot => <button key={slot.id} type="button" className="pf-slot"
                  aria-pressed={slot.id === selectedId}
                  onClick={() => setSelectedId(slot.id)}>
                  <strong>{hourLabel(slot.starts_at)}</strong>
                  <span>{formatPrice(slot.price_cents)}</span>
                </button>)}
              </div>
              {selected && <div className="pf-choice-summary" role="status" aria-live="polite">
                <div><small>HORÁRIO SELECIONADO</small><strong>{longDay(selected.starts_at)} · {hourLabel(selected.starts_at)}</strong></div>
                <span aria-hidden="true">✓</span>
              </div>}
            </>}
            <p className="pf-form-note">A disponibilidade depende da agenda do profissional. Solicitar uma reserva não realiza cobrança automática.</p>
          </section>

          <section className="pf-panel pf-panel-sticky" data-reveal data-delay="1">
            <div className="pf-step-tag"><span>02</span> SEUS DADOS</div>
            <h2>Vamos confirmar seu acesso</h2>
            {!session ? <form onSubmit={sendLink} className="pf-form">
              <p>Para proteger suas informações, enviaremos um link de acesso ao seu e-mail. Você não precisa criar uma senha.</p>
              <label className="field">Seu e-mail
                <input required type="email" autoComplete="email" placeholder="voce@exemplo.com"
                  value={email} onChange={event => setEmail(event.target.value)}/>
              </label>
              <button className="pf-btn pf-btn-primary" disabled={busy}>
                {busy ? 'Enviando acesso…' : 'Receber link de acesso'}
                {!busy && <span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
              {sentMagicLink && <div className="pf-notice" role="status">Confira sua caixa de entrada. Abra o link recebido para continuar.</div>}
            </form> : <form onSubmit={reserve} className="pf-form">
              <div className="pf-profile-line"><span aria-hidden="true">✓</span> Acesso conectado: {session.user.email}</div>
              <label className="field">Nome completo
                <input required minLength={2} maxLength={120} autoComplete="name" placeholder="Como podemos chamar você?"
                  value={name} onChange={event => setName(event.target.value)}/>
              </label>
              <label className="field">Telefone de contato (opcional)
                <input type="tel" maxLength={24} autoComplete="tel" placeholder="(11) 99999-9999"
                  value={phone} onChange={event => setPhone(event.target.value)}/>
              </label>
              <label className="pf-consent">
                <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/>
                <span>Concordo com o uso dos meus dados exclusivamente para organizar e acompanhar esta consulta.</span>
              </label>
              <button className="pf-btn pf-btn-primary" disabled={busy || !selected || !consent || name.trim().length < 2}>
                {busy ? 'Registrando…' : 'Solicitar minha reserva'}
                {!busy && <span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
            </form>}
            {message && <div role="alert" className="pf-notice pf-notice-error" style={{marginTop:15}}>{message}</div>}
            <p className="pf-form-note">A solicitação não confirma o pagamento nem garante o horário até a aprovação pelo profissional.</p>
          </section>
        </div>}
      </div>
    </section>
    <PublicBrandFooter/>
  </main>
}
