import {bookingFields,clearCampaign} from '../marketing/attribution'
import '../styles/public-mystic.css'
import '../styles/client-mystic.css'
import '../styles/booking-mystic.css'
import {ProfessionalDirectory} from '../components/ProfessionalDirectory'
import {PublicDescription} from '../components/RichDescriptionEditor'
import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import ConsultationMonthCalendar from '../components/ConsultationMonthCalendar'
import {
  PublicBrandFooter, PublicBrandHeader,
  usePublicScrollEffects,
} from '../components/PublicBrand'
import type { ReadingType } from '../types'

type Slot = {
  id: string
  practitioner_id: string
  starts_at: string
  ends_at: string
  price_cents: number
  reading_type_id: string | null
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
const suggestedStart = (day: string, time: string) => new Date(day + 'T' + time + ':00-03:00')
const DRAFT_KEY = 'taro_consultation_calendar_draft_v2'

type Draft = {
  readingTypeId: string
  selectedDay: string
  selectedId: string
  requestMode: boolean
  suggestedTime: string
  question: string
  context: string
}
function readDraft(): Draft {
  const initial = { readingTypeId:'', selectedDay:'', selectedId:'', requestMode:true, suggestedTime:'', question:'', context:'' }
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || '{}')
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    return {
      readingTypeId: typeof saved.readingTypeId === 'string' ? saved.readingTypeId : '',
      selectedDay: typeof saved.selectedDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.selectedDay) && saved.selectedDay >= today ? saved.selectedDay : '',
      selectedId: typeof saved.selectedId === 'string' ? saved.selectedId : '',
      requestMode: saved.requestMode !== false,
      suggestedTime: typeof saved.suggestedTime === 'string' ? saved.suggestedTime : '',
      question: typeof saved.question === 'string' ? saved.question.slice(0,1500) : '',
      context: typeof saved.context === 'string' ? saved.context.slice(0,3000) : '',
    }
  } catch { return initial }
}

export default function BookingPage() {
  const { session } = useAuth()
  const [types, setTypes] = useState<ReadingType[]>([])
  const [slots, setSlots] = useState<Slot[]>([])
  const [draft] = useState(readDraft)
  const [readingTypeId, setReadingTypeId] = useState(draft.readingTypeId)
  const [selectedDay, setSelectedDay] = useState(draft.selectedDay)
  const [selectedId, setSelectedId] = useState(draft.selectedId)
  const [requestMode, setRequestMode] = useState(draft.requestMode)
  const [suggestedTime, setSuggestedTime] = useState(draft.suggestedTime)
  const [question, setQuestion] = useState(draft.question)
  const [context, setContext] = useState(draft.context)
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
        JSON.stringify({readingTypeId,selectedDay,selectedId,requestMode,suggestedTime,question,context}))
    } catch { /* privacy settings may block storage */ }
  }, [readingTypeId,selectedDay,selectedId,requestMode,suggestedTime,question,context,success])

  useEffect(() => {
    let active = true
    void Promise.all([
      supabase.from('reading_types').select('*').eq('active',true).order('sort'),
      supabase.from('consultation_slots')
        .select('id,practitioner_id,starts_at,ends_at,price_cents,reading_type_id')
        .eq('is_active',true).eq('is_bookable',true)
        .gte('starts_at',new Date().toISOString()).order('starts_at',{ascending:true}).limit(180),
    ]).then(([serviceResult,slotResult]) => {
      if (!active) return
      const list=(serviceResult.data??[]) as ReadingType[]
      setTypes(list)
      if (!readingTypeId && list.length) setReadingTypeId(list[0].id)
      if (slotResult.error) setMessage('Os horários publicados não puderam ser carregados. Você ainda pode sugerir uma data.')
      else setSlots((slotResult.data??[]) as Slot[])
    })
    return () => { active=false }
  }, [])

  const service = useMemo(() => types.find(t => t.id === readingTypeId) ?? null, [types,readingTypeId])
  const serviceSlots = useMemo(() => slots.filter(slot => slot.reading_type_id === readingTypeId), [slots,readingTypeId])
  const selected = useMemo(() => serviceSlots.find(slot => slot.id === selectedId), [serviceSlots,selectedId])
  const publishedDays = useMemo(() => new Set(serviceSlots.map(slot => dayKey(slot.starts_at))), [serviceSlots])
  const filteredSlots = useMemo(() => serviceSlots.filter(slot => dayKey(slot.starts_at) === selectedDay), [serviceSlots,selectedDay])
  const isSuggestion = requestMode || filteredSlots.length===0
  const hasProposedTime = Boolean(
    service && selectedDay && suggestedTime && /^([01]\d|2[0-3]):(00|30)$/.test(suggestedTime)
    && Number.isFinite(suggestedStart(selectedDay,suggestedTime).valueOf())
    && suggestedStart(selectedDay,suggestedTime).getTime()>Date.now()+2*60*60*1000
  )
  const canRequest = Boolean(service) && (isSuggestion ? hasProposedTime : Boolean(selected))
  const selectionSummary = isSuggestion && hasProposedTime
    ? localDateLabel(selectedDay)+' · '+suggestedTime
    : selected ? longDay(selected.starts_at)+' · '+hourLabel(selected.starts_at) : ''

  const chooseService = (id: string) => {
    setReadingTypeId(id)
    setSelectedDay('')
    setSelectedId('')
    setSuggestedTime('')
    setRequestMode(true)
    setMessage('')
  }
  const selectDate = (date: string) => {
    const hasPublished=serviceSlots.some(slot=>dayKey(slot.starts_at)===date)
    setSelectedDay(date)
    setSelectedId('')
    setRequestMode(!hasPublished)
    setSuggestedTime('')
    setMessage('')
  }

  const sendLink = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.includes('@')) { setMessage('Informe um e-mail válido.'); return }
    setBusy(true);setMessage('')
    const {error}=await supabase.auth.signInWithOtp({
      email:email.trim(),options:{emailRedirectTo:window.location.origin+'/reservar'},
    })
    setBusy(false)
    if(error)setMessage('Não foi possível enviar o acesso. Confira seu e-mail e tente novamente.')
    else setSentMagicLink(true)
  }

  const reserve = async (event: FormEvent) => {
    event.preventDefault()
    if(!session||!service||!canRequest||!consent||name.trim().length<2)return
    setBusy(true);setMessage('')
    const payload={
      client_user_id:session.user.id,
      client_name:name.trim(),
      client_email:session.user.email||email.trim(),
      client_phone:phone.trim(),
      reading_type_id:service.id,
      client_question:question.trim(),
      client_context:context.trim(),
    }
    const attribution=bookingFields()
    let {error}=isSuggestion
      ? await supabase.from('consultation_date_requests').insert({
          ...payload,starts_at:suggestedStart(selectedDay,suggestedTime).toISOString(),
          duration_minutes:service.duration_minutes||60,
        })
      : await supabase.from('consultation_bookings').insert({...payload,slot_id:selected!.id,...attribution})
    if(!isSuggestion&&attribution.marketing_source&&error?.code==='PGRST204'&&/marketing_(source|content)/.test(error.message)){
      // Only retry a schema rejection that occurred before execution.
      ;({error}=await supabase.from('consultation_bookings').insert({...payload,slot_id:selected!.id}))
    }
    setBusy(false)
    if(error){
      if(error.code==='23505')setMessage('Você já solicitou este horário ou ele foi reservado por outra pessoa.')
      else if(error.message.includes('Limite de 3'))setMessage('Você já tem três solicitações pendentes. Acompanhe-as em Minhas consultas.')
      else setMessage('Não foi possível registrar seu pedido. Confira os dados e tente novamente.')
    }else {clearCampaign();setSuccess(true)}
  }

  return <main className="pf-site pf-mystic-home pf-mystic-client pf-mystic-booking">
    <PublicBrandHeader compact/>
    <section className="pf-page-banner pf-client-mystic-banner">
      <div className="pf-container pf-page-banner-grid">
        <div data-reveal>
          <span className="pf-overline">CONSULTA INDIVIDUAL · ONLINE</span>
          <h1>Escolha a leitura e o <em>momento ideal.</em></h1>
          <p>Selecione a modalidade, a data e compartilhe sua pergunta antes do encontro para que o atendimento comece mais preparado.</p>
          <div className="pf-banner-meta"><span>01 · Modalidade</span><span>02 · Data</span><span>03 · Seus dados</span></div>
        </div>
        <div className="pf-booking-hero-art" aria-hidden="true">
          <div className="pf-booking-hero-deck">
            {['priestess','magician','star'].map((arcana,index)=><div className={'pf-booking-hero-card pf-booking-hero-card-'+index} key={arcana}><span>✧</span><img src={'/branding/platform/resource-art/'+arcana+'-arcana.webp'} alt="" width={600} height={520} decoding="async"/><span>✦</span></div>)}
          </div>
          <div className="pf-booking-hero-phases">☽ ◐ ✦ ◑ ☾</div>
        </div>
      </div>
    </section>

    <section className="pf-booking-main">
      <div className="pf-container">
        {success ? <div className="pf-success-panel" role="status" data-reveal>
          <div className="pf-success-symbol" aria-hidden="true">✓</div>
          <span className="pf-overline">SOLICITAÇÃO REGISTRADA</span>
          <h2>Seu pedido foi recebido.</h2>
          <p>{service?.name ? `Modalidade: ${service.name}. ` : ''}O atendimento só fica confirmado quando o profissional aprovar a solicitação. Nenhuma cobrança foi realizada.</p>
          <Link className="pf-btn pf-btn-primary" to="/consulente">Acompanhar minha solicitação <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div> : <div className="pf-booking-grid">
          <section className="pf-panel" data-reveal>
            <div className="pf-step-tag"><span>01</span> MODALIDADE E DATA</div>
            <h2>Como você quer fazer a leitura?</h2>
            <div className="pf-service-select-grid" role="radiogroup" aria-label="Modalidades de consulta">
              {types.map(type => <button key={type.id} type="button" className="pf-service-choice"
                role="radio" aria-checked={type.id===readingTypeId} onClick={()=>chooseService(type.id)}>
                <span className="pf-service-choice-check" aria-hidden="true">{type.id===readingTypeId?'✓':'✧'}</span>
                <strong>{type.name}</strong>
                <PublicDescription className="pf-booking-description" value={type.description} style={{fontSize:14}}/>
                <span>{type.duration_minutes||60} min · {formatPrice(type.price_cents||0)}</span>
              </button>)}
            </div>
            {types.length===0&&<div className="pf-notice pf-notice-error">As modalidades ainda estão sendo configuradas. Tente novamente mais tarde.</div>}

            {service&&<>
              <div className="pf-calendar-selected-title" style={{marginTop:30}}>
                <span className="pf-overline">ESCOLHA O DIA</span>
                <h3>Calendário de {service.name}</h3>
              </div>
              <ConsultationMonthCalendar selectedDay={selectedDay} onChange={selectDate} publishedDays={publishedDays}/>
              {!selectedDay ? <div className="pf-calendar-prompt" role="status"><span aria-hidden="true">↗</span>Selecione um dia para visualizar horários ou sugerir um novo.</div> : <>
                <div className="pf-calendar-selected-title"><span className="pf-overline">DATA ESCOLHIDA</span><h3>{localDateLabel(selectedDay)}</h3></div>
                {filteredSlots.length>0&&<>
                  <div className="pf-calendar-options">
                    <button type="button" className="pf-calendar-mode" aria-pressed={!isSuggestion} onClick={()=>{setRequestMode(false);setSuggestedTime('')}}>Escolher horário publicado</button>
                    <button type="button" className="pf-calendar-mode" aria-pressed={isSuggestion} onClick={()=>{setRequestMode(true);setSelectedId('')}}>Sugerir outro horário</button>
                  </div>
                  {!isSuggestion&&<div className="pf-slot-grid" role="group" aria-label="Horários publicados">
                    {filteredSlots.map(slot=><button key={slot.id} type="button" className="pf-slot" aria-pressed={slot.id===selectedId} onClick={()=>setSelectedId(slot.id)}>
                      <strong>{hourLabel(slot.starts_at)}</strong><span>{formatPrice(slot.price_cents)}</span>
                    </button>)}
                  </div>}
                </>}
                {isSuggestion&&<div className="pf-request-time">
                  <div className="pf-notice">{filteredSlots.length===0?'Não há horário publicado para esse dia.':'Você pode propor outro horário.'} A solicitação será analisada antes da confirmação.</div>
                  <div className="pf-request-time-fields">
                    <label className="field">Horário desejado (Brasília)
                      <input type="time" required step={1800} value={suggestedTime} onChange={e=>setSuggestedTime(e.target.value)}/>
                    </label>
                    <label className="field">Duração desta modalidade
                      <input readOnly value={`${service.duration_minutes||60} minutos`}/>
                    </label>
                  </div>
                  {suggestedTime&&!hasProposedTime&&<p className="pf-calendar-hint" role="status">Escolha um horário em intervalos de 30 minutos, com pelo menos 2 horas de antecedência.</p>}
                </div>}
                {selectionSummary&&<div className="pf-choice-summary" role="status" aria-live="polite">
                  <div><small>{isSuggestion?'HORÁRIO SOLICITADO':'HORÁRIO PUBLICADO'}</small><strong>{selectionSummary}</strong></div><span aria-hidden="true">✓</span>
                </div>}
              </>}
            </>}
            <p className="pf-form-note">Dias sem horários publicados continuam sujeitos à aprovação. O preço mostrado vem do catálogo e pode permanecer “a confirmar” até o profissional definir.</p>
          </section>

          <section className="pf-panel pf-panel-sticky" data-reveal data-delay="1">
            <div className="pf-step-tag"><span>02</span> PREPARAÇÃO E ACESSO</div>
            <h2>Conte o essencial antes da consulta</h2>
            {!session ? <form onSubmit={sendLink} className="pf-form">
              <p>Enviaremos um link seguro por e-mail. A modalidade, data e pergunta escolhidas ficam preservadas neste navegador.</p>
              <label className="field">Seu e-mail<input required type="email" autoComplete="email" placeholder="voce@exemplo.com" value={email} onChange={e=>setEmail(e.target.value)}/></label>
              <button className="pf-btn pf-btn-primary" disabled={busy}>{busy?'Enviando acesso…':'Receber link de acesso'}{!busy&&<span className="pf-btn-arrow" aria-hidden="true">↗</span>}</button>
              {sentMagicLink&&<div className="pf-notice" role="status">Confira a caixa de entrada e abra o link recebido para continuar.</div>}
            </form> : <form onSubmit={reserve} className="pf-form">
              <div className="pf-profile-line"><span aria-hidden="true">✓</span>Acesso conectado: {session.user.email}</div>
              {service&&<p className="pf-calendar-form-summary"><strong>{service.name}</strong> · {service.duration_minutes||60} min · {formatPrice(service.price_cents||0)}{selectionSummary&&<> · {selectionSummary}</>}</p>}
              <label className="field">Nome completo
                <input required minLength={2} maxLength={120} autoComplete="name" placeholder="Como podemos chamar você?" value={name} onChange={e=>setName(e.target.value)}/>
              </label>
              <label className="field">Telefone de contato (opcional)
                <input type="tel" maxLength={24} autoComplete="tel" placeholder="(11) 99999-9999" value={phone} onChange={e=>setPhone(e.target.value)}/>
              </label>
              <label className="field">Pergunta principal (opcional)
                <textarea maxLength={1500} rows={4} value={question} onChange={e=>setQuestion(e.target.value)}
                  placeholder="Ex.: O que preciso compreender sobre este momento profissional?"/>
              </label>
              <label className="field">Contexto que deseja compartilhar (opcional)
                <textarea maxLength={3000} rows={4} value={context} onChange={e=>setContext(e.target.value)}
                  placeholder="Somente o que você considera importante para preparar a consulta."/>
              </label>
              <label className="pf-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Concordo com o uso destes dados para organizar e realizar esta consulta. Notas internas do profissional não ficam visíveis nesta área.</span></label>
              <button className="pf-btn pf-btn-primary" disabled={busy||!canRequest||!consent||name.trim().length<2}>
                {busy?'Registrando…':isSuggestion?'Enviar solicitação de horário':'Solicitar minha reserva'}{!busy&&<span className="pf-btn-arrow" aria-hidden="true">↗</span>}
              </button>
            </form>}
            {message&&<div role="alert" className="pf-notice pf-notice-error" style={{marginTop:15}}>{message}</div>}
            <p className="pf-form-note">Selecionar uma data não confirma pagamento nem disponibilidade. Você acompanha a aprovação na área do consulente.</p>
          </section>
        </div>}
      </div>
    </section>
    <ProfessionalDirectory/><PublicBrandFooter/>
  </main>
}
