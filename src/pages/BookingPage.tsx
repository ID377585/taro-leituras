import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import ConsultationMonthCalendar from '../components/ConsultationMonthCalendar'
import {
  brandAssets, BrandOrchid, PublicBrandFooter, PublicBrandHeader,
  usePublicScrollEffects,
} from '../components/PublicBrand'

type Slot = {
  id: string
  practitioner_id: string
  starts_at: string
  ends_at: string
  price_cents: number
}
const zone = 'America/Sao_Paulo'
const dayKey = (value: string) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric',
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
const localDateLabel = (day: string) => {
  const label = longDay(day + 'T12:00:00-03:00')
  return label.charAt(0).toUpperCase() + label.slice(1)
}
const suggestedStart = (day: string, time: string) =>
  new Date(day + 'T' + time + ':00-03:00')

const DRAFT_KEY = 'taro_consultation_calendar_draft'
function readDraft() {
  const initial = { selectedDay:'', selectedId:'', requestMode:true, suggestedTime:'', duration:'60' }
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || '{}')
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    if (typeof saved.selectedDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(saved.selectedDay) || saved.selectedDay < today) return initial
    return {
      selectedDay:saved.selectedDay,
      selectedId:typeof saved.selectedId==='string' ? saved.selectedId : '',
      requestMode:saved.requestMode!==false,
      suggestedTime:typeof saved.suggestedTime==='string' ? saved.suggestedTime : '',
      duration:['30','60','90'].includes(saved.duration) ? saved.duration : '60',
    }
  } catch { return initial }
}

export default function BookingPage() {
  const { session } = useAuth()
  const [slots, setSlots] = useState<Slot[]>([])
  const [draft] = useState(readDraft)
  const [selectedDay, setSelectedDay] = useState(draft.selectedDay)
  const [selectedId, setSelectedId] = useState(draft.selectedId)
  const [requestMode, setRequestMode] = useState(draft.requestMode)
  const [suggestedTime, setSuggestedTime] = useState(draft.suggestedTime)
  const [duration, setDuration] = useState(draft.duration)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [sentMagicLink, setSentMagicLink] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  usePublicScrollEffects()

  useEffect(() => {
    try {
      if (success) window.sessionStorage.removeItem(DRAFT_KEY)
      else window.sessionStorage.setItem(DRAFT_KEY,
        JSON.stringify({selectedDay,selectedId,requestMode,suggestedTime,duration}))
    } catch { /* Browser privacy settings may block sessionStorage. */ }
  }, [selectedDay,selectedId,requestMode,suggestedTime,duration,success])

  const selected = useMemo(() => slots.find(slot => slot.id === selectedId), [slots, selectedId])
  const publishedDays = useMemo(() => new Set(slots.map(slot => dayKey(slot.starts_at))), [slots])
  const filteredSlots = useMemo(() => slots.filter(slot => dayKey(slot.starts_at) === selectedDay), [slots, selectedDay])
  const isSuggestion = requestMode || filteredSlots.length === 0
  const hasProposedTime = Boolean(
    selectedDay && suggestedTime && /^([01]\d|2[0-3]):(00|30)$/.test(suggestedTime)
    && Number.isFinite(suggestedStart(selectedDay, suggestedTime).valueOf())
    && suggestedStart(selectedDay, suggestedTime).getTime() > Date.now() + 2*60*60*1000
  )
  const canRequest = isSuggestion ? hasProposedTime : Boolean(selected)
  const selectionSummary = isSuggestion && hasProposedTime
    ? localDateLabel(selectedDay) + ' · ' + suggestedTime
    : selected ? longDay(selected.starts_at) + ' · ' + hourLabel(selected.starts_at) : ''

  useEffect(() => {
    let active = true
    void supabase.from('consultation_slots')
      .select('id,practitioner_id,starts_at,ends_at,price_cents')
      .eq('is_active', true)
      .eq('is_bookable', true)
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true }).limit(120)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setMessage('Não foi possível carregar os horários publicados. Você ainda pode solicitar uma data.')
          return
        }
        setSlots((data ?? []) as Slot[])
      })
    return () => { active = false }
  }, [])

  const selectDate = (date: string) => {
    const hasPublished = slots.some(slot => dayKey(slot.starts_at) === date)
    setSelectedDay(date)
    setSelectedId('')
    setRequestMode(!hasPublished)
    setSuggestedTime('')
    setMessage('')
  }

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
    if (!session || !canRequest || !consent || name.trim().length < 2) return
    setBusy(true); setMessage('')
    const { error } = isSuggestion
      ? await supabase.from('consultation_date_requests').insert({
          client_user_id: session.user.id,
          client_name: name.trim(),
          client_email: session.user.email || email.trim(),
          client_phone: phone.trim(),
          starts_at: suggestedStart(selectedDay, suggestedTime).toISOString(),
          duration_minutes: Number(duration),
        })
      : await supabase.from('consultation_bookings').insert({
          slot_id: selected!.id,
          client_user_id: session.user.id,
          client_name: name.trim(),
          client_email: session.user.email || email.trim(),
          client_phone: phone.trim(),
        })
    setBusy(false)
    if (error) {
      if (error.code === '23505') setMessage('Você já solicitou este horário ou ele foi reservado por outra pessoa.')
      else if (error.message.includes('Limite de 3')) setMessage('Você já tem três solicitações pendentes. Acompanhe-as em Minhas consultas.')
      else setMessage('Não foi possível registrar seu pedido. Confira os dados e tente novamente.')
    } else setSuccess(true)
  }

  return <main className="pf-site">
    <PublicBrandHeader compact/>
    <section className="pf-page-banner">
      <div className="pf-container pf-page-banner-grid">
        <div data-reveal>
          <span className="pf-overline">CONSULTA INDIVIDUAL · ONLINE</span>
          <h1>Um momento reservado <em>para você.</em></h1>
          <p>Escolha a data no calendário, selecione um horário ou sugira o momento ideal para sua leitura.</p>
          <div className="pf-banner-meta">
            <span>01 · Escolha a data</span><span>02 · Informe seus dados</span><span>03 · Aguarde a confirmação</span>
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
          <p>{isSuggestion
            ? 'A data sugerida foi enviada para análise.'
            : 'Seu pedido de reserva para um horário publicado foi registrado.'}
            {' '}O atendimento só fica confirmado quando o profissional aprovar a solicitação. Não houve cobrança.</p>
          <Link className="pf-btn pf-btn-primary" to="/consulente">Acompanhar minha solicitação <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div> : <div className="pf-booking-grid">
          <section className="pf-panel" data-reveal>
            <div className="pf-step-tag"><span>01</span> DATA E HORÁRIO</div>
            <h2>Escolha seu dia no calendário</h2>
            <p className="pf-panel-intro">Navegue entre os meses e selecione a data desejada. Você pode sugerir um horário mesmo quando não houver disponibilidade publicada.</p>

            <ConsultationMonthCalendar
              selectedDay={selectedDay}
              onChange={selectDate}
              publishedDays={publishedDays}
            />

            {!selectedDay ? <div className="pf-calendar-prompt" role="status">
              <span aria-hidden="true">↗</span>
              Selecione um dia no calendário para visualizar os horários ou solicitar um novo.
            </div> : <>
              <div className="pf-calendar-selected-title">
                <span className="pf-overline">DATA ESCOLHIDA</span>
                <h3>{localDateLabel(selectedDay)}</h3>
              </div>

              {filteredSlots.length > 0 && <>
                <div className="pf-calendar-options">
                  <button type="button" className="pf-calendar-mode" aria-pressed={!isSuggestion}
                    onClick={() => { setRequestMode(false); setSuggestedTime('') }}>
                    Escolher horário publicado
                  </button>
                  <button type="button" className="pf-calendar-mode" aria-pressed={isSuggestion}
                    onClick={() => { setRequestMode(true); setSelectedId('') }}>
                    Sugerir outro horário
                  </button>
                </div>
                {!isSuggestion && <div className="pf-slot-grid" role="group" aria-label="Horários publicados">
                  {filteredSlots.map(slot => <button key={slot.id} type="button" className="pf-slot"
                    aria-pressed={slot.id === selectedId} onClick={() => setSelectedId(slot.id)}>
                    <strong>{hourLabel(slot.starts_at)}</strong>
                    <span>{formatPrice(slot.price_cents)}</span>
                  </button>)}
                </div>}
              </>}

              {isSuggestion && <div className="pf-request-time">
                <div className="pf-notice">
                  {filteredSlots.length === 0
                    ? 'Não há horários publicados para este dia, mas você pode propor o horário que deseja.'
                    : 'Você pode sugerir outro horário para esta data.'}
                  {' '}Sua escolha será analisada pelo profissional antes de ser confirmada.
                </div>
                <div className="pf-request-time-fields">
                  <label className="field">Horário desejado (Brasília)
                    <input type="time" required step={1800} value={suggestedTime}
                      onChange={event => setSuggestedTime(event.target.value)}/>
                  </label>
                  <label className="field">Duração da consulta
                    <select value={duration} onChange={event => setDuration(event.target.value)}>
                      <option value="30">30 minutos</option>
                      <option value="60">60 minutos</option>
                      <option value="90">90 minutos</option>
                    </select>
                  </label>
                </div>
                {suggestedTime && !hasProposedTime &&
                  <p className="pf-calendar-hint" role="status">Escolha um horário em intervalos de 30 minutos, com pelo menos 2 horas de antecedência.</p>}
              </div>}
              {selectionSummary && <div className="pf-choice-summary" role="status" aria-live="polite">
                <div><small>{isSuggestion ? 'HORÁRIO SOLICITADO' : 'HORÁRIO PUBLICADO'}</small>
                  <strong>{selectionSummary}</strong></div>
                <span aria-hidden="true">✓</span>
              </div>}
            </>}
            <p className="pf-form-note">Datas sem horários publicados são opções para solicitação, não disponibilidade confirmada. Nenhum pagamento é realizado nesta etapa.</p>
          </section>

          <section className="pf-panel pf-panel-sticky" data-reveal data-delay="1">
            <div className="pf-step-tag"><span>02</span> SEUS DADOS</div>
            <h2>Vamos confirmar seu acesso</h2>
            {!session ? <form onSubmit={sendLink} className="pf-form">
              <p>Para proteger sua solicitação, enviaremos um link de acesso ao seu e-mail. Não é necessário criar senha.</p>
              <label className="field">Seu e-mail
                <input required type="email" autoComplete="email" placeholder="voce@exemplo.com"
                  value={email} onChange={event => setEmail(event.target.value)}/>
              </label>
              <button className="pf-btn pf-btn-primary" disabled={busy}>
                {busy ? 'Enviando acesso…' : 'Receber link de acesso'}
                {!busy && <span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
              {sentMagicLink && <div className="pf-notice" role="status">Confira a caixa de entrada e abra o link recebido para continuar.</div>}
            </form> : <form onSubmit={reserve} className="pf-form">
              <div className="pf-profile-line"><span aria-hidden="true">✓</span> Acesso conectado: {session.user.email}</div>
              {selectionSummary && <p className="pf-calendar-form-summary"><strong>Data escolhida:</strong> {selectionSummary}</p>}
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
              <button className="pf-btn pf-btn-primary" disabled={busy || !canRequest || !consent || name.trim().length < 2}>
                {busy ? 'Registrando…' : isSuggestion ? 'Enviar solicitação de horário' : 'Solicitar minha reserva'}
                {!busy && <span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
            </form>}
            {message && <div role="alert" className="pf-notice pf-notice-error" style={{marginTop:15}}>{message}</div>}
            <p className="pf-form-note">A solicitação será analisada pelo profissional. A escolha de uma data não garante a disponibilidade ou confirmação.</p>
          </section>
        </div>}
      </div>
    </section>
    <PublicBrandFooter/>
  </main>
}
