import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

type Slot = { id: string; practitioner_id: string; starts_at: string; ends_at: string; price_cents: number }

const displayTime = (date: string) => new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
}).format(new Date(date))

export default function BookingPage() {
  const { session } = useAuth()
  const [slots, setSlots] = useState<Slot[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [sentMagicLink, setSentMagicLink] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const selected = useMemo(() => slots.find(s => s.id === selectedId), [slots, selectedId])

  useEffect(() => {
    let active = true
    void supabase.from('consultation_slots')
      .select('id,practitioner_id,starts_at,ends_at,price_cents')
      .eq('is_active', true)
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true }).limit(40)
      .then(({ data, error }) => {
        if (!active) return
        if (error) { setMessage('A agenda ainda está sendo configurada. Tente novamente mais tarde.'); return }
        setSlots((data ?? []) as Slot[])
      })
    return () => { active = false }
  }, [])

  const sendLink = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.includes('@')) { setMessage('Informe um e-mail válido.'); return }
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(), options: { emailRedirectTo: window.location.origin + '/reservar' },
    })
    setBusy(false)
    if (error) setMessage('Não foi possível enviar o acesso. Confira seu e-mail e tente novamente.')
    else setSentMagicLink(true)
  }

  const reserve = async (e: FormEvent) => {
    e.preventDefault()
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

  return <main className="public-site public-content">
    <header className="public-header">
      <Link to="/inicio" className="public-brand"><img src="/logo.png" alt="" /><span><strong>Patrick Fernandez</strong><small>Tarô Leituras</small></span></Link>
      <Link className="btn ghost sm" to="/consulente">Minha área</Link>
    </header>
    <div className="kicker">Agenda online</div><h1>Reserve seu horário</h1>
    <p className="muted">Escolha um horário para solicitar seu atendimento. A confirmação será realizada pelo profissional. Nenhuma cobrança é feita ao reservar.</p>
    {success ? <section className="card stack" role="status">
      <h2>Solicitação recebida</h2>
      <p>Seu pedido de consulta foi registrado. Acompanhe o status pela sua área de consulente.</p>
      <Link to="/consulente" className="btn gold">Acompanhar minha reserva</Link>
    </section> : <div className="public-booking-grid">
      <section className="card stack">
        <h2>1. Escolha o melhor momento</h2>
        {slots.length === 0 && <p className="muted">Ainda não há horários publicados. Novas datas serão disponibilizadas pelo profissional.</p>}
        <div className="slot-grid" role="group" aria-label="Horários disponíveis">
          {slots.map(s => <button type="button" key={s.id}
            className={`slot-option ${selectedId === s.id ? 'selected' : ''}`}
            aria-pressed={selectedId === s.id}
            onClick={() => setSelectedId(s.id)}>
            <strong>{displayTime(s.starts_at)}</strong>
            <span>{s.price_cents > 0 ? (s.price_cents / 100).toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) : 'Valor a confirmar'}</span>
          </button>)}
        </div>
      </section>
      <section className="card stack">
        <h2>2. Seus dados e acesso</h2>
        {!session ? <form onSubmit={sendLink} className="stack">
          <p className="muted">Para proteger sua reserva, enviamos um link de acesso ao seu e-mail. Não é necessário criar senha.</p>
          <label className="field">Seu e-mail
            <input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} />
          </label>
          <button className="btn gold" disabled={busy}>{busy ? 'Enviando…' : 'Receber link de acesso'}</button>
          {sentMagicLink && <div className="alert ok" role="status">Confira sua caixa de entrada. Abra o link recebido para continuar.</div>}
        </form> : <form onSubmit={reserve} className="stack">
          <p className="muted">Conectado como <strong>{session.user.email}</strong></p>
          <label className="field">Nome completo
            <input required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} />
          </label>
          <label className="field">Telefone de contato (opcional)
            <input type="tel" maxLength={24} autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} />
          </label>
          <label className="field public-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} />
            Concordo com o uso dos meus dados exclusivamente para organizar e acompanhar esta consulta.
          </label>
          <button className="btn gold" disabled={busy || !selected || !consent || name.trim().length<2}>
            {busy ? 'Registrando…' : 'Solicitar reserva'}
          </button>
        </form>}
        {message && <div role="alert" className="alert err">{message}</div>}
        <p className="public-fine">A solicitação não confirma o pagamento nem garante o horário até sua confirmação pelo profissional.</p>
      </section>
    </div>}
    <footer className="public-footer"><Link to="/inicio">Voltar à página inicial</Link></footer>
  </main>
}
