import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { SessionRow } from '../types'

export default function DashboardPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [counts, setCounts] = useState({ total: 0, live: 0, month: 0 })
  const nav = useNavigate()

  useEffect(() => {
    supabase.from('sessions').select('*').order('created_at', { ascending: false }).limit(6)
      .then(({ data }) => setSessions((data as SessionRow[]) ?? []))
    const monthStart = new Date()
    monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
    Promise.all([
      supabase.from('sessions').select('id', { count: 'exact', head: true }),
      supabase.from('sessions').select('id', { count: 'exact', head: true }).eq('status', 'live'),
      supabase.from('sessions').select('id', { count: 'exact', head: true }).gte('created_at', monthStart.toISOString()),
    ]).then(([t, l, m]) => setCounts({ total: t.count ?? 0, live: l.count ?? 0, month: m.count ?? 0 }))
  }, [])

  return (
    <div className="stack">
      <section className="card">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Visão geral</div>
            <h2>Bem-vindo de volta</h2>
            <p className="muted">Crie uma nova leitura com link seguro para o consulente, acompanhe sessões ao vivo e acesse todo o histórico.</p>
          </div>
          <button className="btn gold" onClick={() => nav('/nova-leitura')}>+ Criar nova leitura</button>
        </div>
        <div className="grid cols-3" style={{ marginTop: 18 }}>
          <div className="stat"><div className="v">{counts.live}</div><div className="l">Ao vivo agora</div></div>
          <div className="stat"><div className="v">{counts.month}</div><div className="l">Leituras no mês</div></div>
          <div className="stat"><div className="v">{counts.total}</div><div className="l">Total registrado</div></div>
        </div>
      </section>

      <section className="card">
        <div className="session-row" style={{ marginBottom: 10 }}>
          <div className="grow">
            <div className="kicker">Leituras</div>
            <h2>Últimas sessões</h2>
          </div>
          <Link className="btn ghost sm" to="/historico">Ver histórico completo</Link>
        </div>
        <div className="stack">
          {sessions.length === 0 && <p className="muted">Nenhuma leitura ainda. Crie a primeira!</p>}
          {sessions.map(s => (
            <div key={s.id} className="pos-chip filled" style={{ padding: '12px 16px' }}>
              <div className="grow" style={{ flex: 1 }}>
                <strong>{s.reading_type_name || 'Leitura'}</strong>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {s.client_name}{s.second_person_name ? ` • ${s.second_person_name}` : ''} — sala {s.room_code}
                </div>
              </div>
              <span className={`badge ${s.status === 'live' ? 'live' : 'done'}`}>{s.status === 'live' ? 'LIVE' : s.status === 'done' ? 'Concluída' : 'Cancelada'}</span>
              {s.status === 'live'
                ? <Link className="btn sm" to={`/leitura/${s.id}`}>Entrar na sala</Link>
                : <Link className="btn ghost sm" to={`/historico/${s.id}`}>Detalhes</Link>}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
