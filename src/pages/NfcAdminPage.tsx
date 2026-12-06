import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { CardRow, SessionRow } from '../types'

type Reader = { id: string; label: string; enabled: boolean; active_session_id: string | null }

export default function NfcAdminPage() {
  const [readers, setReaders] = useState<Reader[]>([])
  const [cards, setCards] = useState<CardRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [label, setLabel] = useState('Leitor NFC')
  const [uid, setUid] = useState('')
  const [cardId, setCardId] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const call = async (body: Record<string, unknown>) => {
    setBusy(true); setMessage('')
    const { data, error } = await supabase.functions.invoke('nfc-admin', { body })
    setBusy(false)
    if (error) { setMessage(`Erro: ${error.message}`); return null }
    return data as Record<string, any>
  }

  const load = async () => {
    const [{ data: c }, { data: s }] = await Promise.all([
      supabase.from('cards').select('*').order('id'),
      supabase.from('sessions').select('*').eq('status', 'live').order('created_at', { ascending: false }),
    ])
    setCards((c as CardRow[]) ?? []); setSessions((s as SessionRow[]) ?? [])
  }
  useEffect(() => { void load() }, [])

  const createReader = async () => {
    const data = await call({ action: 'create_reader', label })
    if (!data) return
    setToken(data.token_once as string); setReaders(prev => [...prev, data.reader as Reader])
    setMessage('Leitor criado. Copie o token agora; ele não será mostrado novamente.')
  }
  const selected = readers[0]
  const bind = async () => {
    if (!selected) return setMessage('Crie um leitor primeiro.')
    const data = await call({ action: 'bind_tag', uid_hex: uid, card_id: Number(cardId) })
    if (data) { setUid(''); setMessage('UID associado à carta.') }
  }
  const setActiveSession = async () => {
    if (!selected) return setMessage('Crie um leitor primeiro.')
    const data = await call({ action: 'set_session', reader_id: selected.id, session_id: sessionId || null })
    if (data) { setReaders(prev => prev.map(r => r.id === selected.id ? { ...r, active_session_id: sessionId || null } : r)); setMessage('Sessão NFC atualizada.') }
  }

  return <div className="content">
    <div className="page-head"><div><div className="kicker">Homologação</div><h2>Leitor NFC</h2></div></div>
    {message && <div className="alert ok">{message}</div>}
    <div className="card stack">
      <h3>1. Cadastrar leitor</h3>
      <div className="form-row"><label>Nome<input value={label} onChange={e => setLabel(e.target.value)} /></label><button className="btn gold" disabled={busy} onClick={() => void createReader()}>Criar leitor</button></div>
      {token && <div className="alert warn"><strong>Token único:</strong> <code>{token}</code><br />Guarde em um gerenciador de segredos. Não publique nem envie para o GitHub.</div>}
      {selected && <p className="muted">Leitor ativo: <strong>{selected.label}</strong> ({selected.id})</p>}
    </div>
    <div className="card stack">
      <h3>2. Associar etiqueta a carta</h3>
      <div className="form-row"><label>UID hexadecimal<input value={uid} onChange={e => setUid(e.target.value.toUpperCase())} placeholder="04AA1122334455" maxLength={20} /></label><label>Carta<select value={cardId} onChange={e => setCardId(e.target.value)}><option value="">Selecione</option>{cards.map(c => <option key={c.id} value={c.id}>{c.id} — {c.name}</option>)}</select></label><button className="btn gold" disabled={busy || !uid || !cardId} onClick={() => void bind()}>Associar</button></div>
    </div>
    <div className="card stack">
      <h3>3. Selecionar sessão viva</h3>
      <div className="form-row"><select value={sessionId} onChange={e => setSessionId(e.target.value)}><option value="">Sem sessão ativa</option>{sessions.map(s => <option key={s.id} value={s.id}>{s.client_name} — {s.room_code}</option>)}</select><button className="btn gold" disabled={busy || !selected} onClick={() => void setActiveSession()}>Salvar sessão</button></div>
    </div>
  </div>
}
