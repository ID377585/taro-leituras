import { FormEvent, useState } from 'react'
import { Navigate, Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

export default function LoginPage() {
  const { session, profile } = useAuth()
  const loc = useLocation() as { state?: { from?: string } }
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to={profile?.role === 'client' ? '/consulente' : (loc.state?.from || '/painel')} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setErr('E-mail ou senha inválidos.')
  }

  return (
    <div className="login-wrap">
      <div className="card login-card stack">
        <div aria-hidden="true" style={{fontSize:42,lineHeight:1}}>✦</div>
        <div>
          <div className="kicker">Tarô Leituras</div>
          <h2>Área profissional</h2>
          <p className="muted">Acesso para profissionais e administradores da plataforma.</p>
        </div>
        <form className="stack" onSubmit={submit}>
          <label className="field">E-mail
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">Senha
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
          </label>
          {err && <div className="alert err">{err}</div>}
          <button className="btn" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        </form>
        <p className="muted" style={{ fontSize: 12 }}>Agenda, clientes, consultas, histórico e ferramentas profissionais em um só ambiente.</p>
        <Link to="/inicio" className="muted" style={{fontSize:12}}>← Voltar ao site da plataforma</Link>
      </div>
    </div>
  )
}
