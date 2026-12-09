import CopyGuestInvite from '../components/CopyGuestInvite'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { SessionRow } from '../types'

export default function HistoryPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('sessions').select('*').order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { setSessions((data as SessionRow[]) ?? []); setLoading(false) })
  }, [])

  const removeSession = async (s: SessionRow) => {
    const ok = window.confirm(
      `Excluir a leitura "${s.reading_type_name}" de ${s.client_name}?\n\nIsso encerra a sala e apaga a sessão, cartas, chat, localização e anexos. A ficha do cliente e registros financeiros permanecem separados. Leituras vinculadas a agendamentos exigem análise LGPD. Esta ação não pode ser desfeita.`,
    )
    if (!ok) return
    setDeleteError(null)
    const { data, error } = await supabase.functions.invoke('privacy-erase-reading',{body:{session_id:s.id,confirm_delete:true}})
    if(error||data?.deleted!==true){
      let message='Não foi possível confirmar a exclusão. Tente novamente ou contate o suporte.'
      try{const detail=await error?.context?.json();if(typeof detail?.error==='string')message=detail.error}catch{/* no response */}
      setDeleteError(message);return
    }
    setSessions(prev => prev.filter(x => x.id !== s.id))
  }

  const filtered = sessions.filter(s => {
    const t = q.toLowerCase()
    return !t || s.client_name.toLowerCase().includes(t) || s.second_person_name.toLowerCase().includes(t) ||
      s.reading_type_name.toLowerCase().includes(t) || s.room_code.toLowerCase().includes(t)
  })

  return (
    <section className="card stack">
      <div className="session-row">
        <div className="grow">
          <div className="kicker">Histórico</div>
          <h2>Leituras registradas</h2>
          <p className="muted">Clientes, cartas confirmadas, status e acesso rápido às salas.</p>
        </div>
        <Link className="btn gold" to="/nova-leitura">Criar leitura</Link>
      </div>
      <input placeholder="Buscar por nome, tiragem ou código da sala…" value={q} onChange={e => setQ(e.target.value)} />
      {deleteError && <div className="alert err" role="alert">{deleteError}</div>}
      {loading && <p className="muted">Carregando…</p>}
      {!loading && filtered.length === 0 && <p className="muted">Nenhuma leitura encontrada.</p>}
      <div className="stack">
        {filtered.map(s => (
          <div className="card" key={s.id} style={{ boxShadow: 'none' }}>
            <div className="session-row">
              <div className="grow">
                <h3 className="font-title">{s.reading_type_name || 'Leitura'}</h3>
                <div className="muted" style={{ textTransform: 'uppercase', fontSize: 12, letterSpacing: '0.06em' }}>
                  {s.client_name}{s.second_person_name ? ` • ${s.second_person_name}` : ''}
                </div>
              </div>
              <span className={`badge ${s.status === 'live' ? 'live' : s.status === 'done' ? 'done' : 'off'}`}>
                {s.status === 'live' ? 'LIVE' : s.status === 'done' ? 'Concluída' : s.status === 'scheduled' ? 'Agendada' : 'Interrompida / cancelada'}
              </span>
            </div>
            <div className="grid cols-4" style={{ marginTop: 12 }}>
              <div className="stat"><div className="l">Sala</div><div style={{ fontWeight: 700 }}>{s.room_code}</div></div>
              <div className="stat"><div className="l">Guest link</div><div style={{ fontWeight: 700 }}>{s.guest_link_active && ['live','scheduled'].includes(s.status) ? 'Ativo' : 'Encerrado'}</div></div>
              <div className="stat"><div className="l">Criada em</div><div style={{ fontWeight: 700 }}>{new Date(s.created_at).toLocaleString('pt-BR')}</div></div>
              <div className="stat"><div className="l">Telefone</div><div style={{ fontWeight: 700 }}>{s.client_phone || '—'}</div></div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <Link className="btn ghost sm" to={`/historico/${s.id}`}>Abrir detalhes</Link>
              {['live','scheduled'].includes(s.status) && <Link className="btn sm" to={`/leitura/${s.id}`}>{s.status==='scheduled'?'Preparar sala':'Abrir sala ao vivo'}</Link>}
              <CopyGuestInvite session={s}/>
              <button className="btn danger sm" onClick={() => removeSession(s)}>🗑 Excluir</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
