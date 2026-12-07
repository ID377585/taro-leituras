import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { CardRow, SessionRow } from '../types'

type Reader = { id: string; label: string; enabled: boolean; active_session_id: string | null }
type ScanEvent = { id: string; reader_id: string; uid_hex: string; outcome: string; card_id: number | null; created_at: string }

type AdminResult = {
  reader?: Reader
  token_once?: string
  error?: string
}

export default function NfcAdminPage() {
  const [readers, setReaders] = useState<Reader[]>([])
  const [scans, setScans] = useState<ScanEvent[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [cards, setCards] = useState<CardRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [label, setLabel] = useState('Leitor NFC')
  const [uid, setUid] = useState('')
  const [cardId, setCardId] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const selected = readers.find(reader => reader.id === selectedId) ?? readers[0]

  const load = async () => {
    const [readerResult, cardResult, sessionResult, scanResult] = await Promise.all([
      supabase.from('nfc_readers')
        .select('id,label,enabled,active_session_id')
        .order('created_at', { ascending: true }),
      supabase.from('cards').select('*').order('id'),
      supabase.from('sessions').select('*')
        .eq('status', 'live').order('created_at', { ascending: false }),
      supabase.from('nfc_scan_events')
        .select('id,reader_id,uid_hex,outcome,card_id,created_at')
        .order('created_at', { ascending: false }).limit(30),
    ])
    if (readerResult.error || cardResult.error || sessionResult.error || scanResult.error) {
      setMessage('Não foi possível carregar leitores, cartas ou sessões. Confira o login e tente atualizar.')
      return
    }
    const loadedReaders = (readerResult.data ?? []) as Reader[]
    setReaders(loadedReaders)
    setSelectedId(current =>
      loadedReaders.some(reader => reader.id === current)
        ? current
        : loadedReaders[0]?.id ?? '')
    setCards((cardResult.data ?? []) as CardRow[])
    setSessions((sessionResult.data ?? []) as SessionRow[])
    setScans((scanResult.data ?? []) as ScanEvent[])
  }

  useEffect(() => { void load() }, [])

  // Leitura de eventos em tempo real, com RLS do proprietario.
  useEffect(() => {
    const channel = supabase.channel('nfc-admin-scans')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'nfc_scan_events',
      }, payload => {
        const event = payload.new as ScanEvent
        setScans(prev => [event, ...prev.filter(item => item.id !== event.id)].slice(0, 30))
      }).subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [])


  useEffect(() => {
    setSessionId(selected?.active_session_id ?? '')
  }, [selected?.id, selected?.active_session_id])

  const call = async (body: Record<string, unknown>): Promise<AdminResult | null> => {
    setBusy(true)
    setMessage('')
    try {
      const { data, error } = await supabase.functions.invoke('nfc-admin', { body })
      if (error) {
        setMessage('Erro: ' + error.message)
        return null
      }
      const result = data as AdminResult
      if (result?.error) {
        setMessage('Erro: ' + result.error)
        return null
      }
      return result
    } catch {
      setMessage('Não foi possível falar com a função NFC. Tente novamente.')
      return null
    } finally {
      setBusy(false)
    }
  }

  const createReader = async () => {
    const data = await call({ action: 'create_reader', label })
    if (!data?.reader || !data.token_once) return
    setReaders(prev => [...prev, data.reader as Reader])
    setSelectedId(data.reader.id)
    setToken(data.token_once)
    setMessage('Leitor criado. O token abaixo aparece uma única vez. Guarde-o com segurança.')
  }

  const bind = async () => {
    if (!selected) {
      setMessage('Cadastre ou selecione um leitor primeiro.')
      return
    }
    if (!/^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)) {
      setMessage('O UID deve ter 8, 14 ou 20 caracteres hexadecimais.')
      return
    }
    const data = await call({
      action: 'bind_tag',
      reader_id: selected.id,
      uid_hex: uid,
      card_id: Number(cardId),
    })
    if (data) {
      setUid('')
      setMessage('Etiqueta NFC vinculada à carta.')
    }
  }

  const setActiveSession = async () => {
    if (!selected) {
      setMessage('Cadastre ou selecione um leitor primeiro.')
      return
    }
    const data = await call({
      action: 'set_session',
      reader_id: selected.id,
      session_id: sessionId || null,
    })
    if (data) {
      setReaders(prev => prev.map(reader => reader.id === selected.id
        ? { ...reader, active_session_id: sessionId || null }
        : reader))
      setMessage('Sessão do leitor NFC atualizada.')
    }
  }

  const recentScans = scans.filter(scan => scan.reader_id === selected?.id).slice(0, 12)

  return <div className="content">
    <div className="page-head">
      <div><div className="kicker">Homologação</div><h2>Leitor NFC</h2></div>
      <button className="btn ghost sm" disabled={busy} onClick={() => void load()}>Atualizar leitores</button>
    </div>
    {message && <div className="alert ok">{message}</div>}
    <div className="card stack">
      <h3>1. Selecionar ou cadastrar leitor</h3>
      {readers.length > 0 && <label>Leitor cadastrado
        <select value={selected?.id ?? ''} onChange={event => {
          setSelectedId(event.target.value)
          setToken(null)
          setMessage('')
        }}>
          {readers.map(reader => <option key={reader.id} value={reader.id}>
            {reader.label}{reader.enabled ? '' : ' (desativado)'}
          </option>)}
        </select>
      </label>}
      <div className="form-row">
        <label>Nome do novo leitor<input value={label} maxLength={80} onChange={event => setLabel(event.target.value)} /></label>
        <button className="btn gold" disabled={busy || !label.trim()} onClick={() => void createReader()}>Criar novo leitor</button>
      </div>
      {token && <div className="alert warn">
        <strong>Token único:</strong> <code>{token}</code>
        <p>Guarde em um gerenciador de senhas. Não publique no GitHub e não compartilhe em mensagens.</p>
        <button className="btn ghost sm" onClick={() => setToken(null)}>Ocultar token</button>
      </div>}
      {selected && <p className="muted">Leitor selecionado: <strong>{selected.label}</strong> ({selected.id})</p>}
    </div>

    <div className="card stack">
      <h3>2. Associar etiqueta à carta</h3>
      <div className="form-row">
        <label>UID hexadecimal
          <input value={uid} onChange={event => setUid(event.target.value.toUpperCase().trim())}
            placeholder="04AA1122334455" maxLength={20} />
        </label>
        <label>Carta
          <select value={cardId} onChange={event => setCardId(event.target.value)}>
            <option value="">Selecione</option>
            {cards.map(card => <option key={card.id} value={card.id}>{card.id} — {card.name}</option>)}
          </select>
        </label>
        <button className="btn gold" disabled={busy || !selected || !uid || cardId === ''}
          onClick={() => void bind()}>Associar</button>
      </div>
    </div>

    <div className="card stack">
      <h3>3. Selecionar sessão de leitura</h3>
      <div className="form-row">
        <label>Sessão ativa
          <select value={sessionId} onChange={event => setSessionId(event.target.value)}>
            <option value="">Sem sessão ativa</option>
            {sessions.map(session => <option key={session.id} value={session.id}>
              {session.client_name} — {session.room_code}
            </option>)}
          </select>
        </label>
        <button className="btn gold" disabled={busy || !selected}
          onClick={() => void setActiveSession()}>Salvar sessão</button>
      </div>
      {sessions.length === 0 && <p className="muted">
        Nenhuma leitura está aberta. Crie uma nova leitura para receber as cartas do leitor NFC.
      </p>}
    </div>

    <div className="card stack">
      <h3>4. Etiquetas detectadas</h3>
      <p className="muted">Aproxime uma etiqueta do PN532. O UID aparece aqui mesmo sem uma sessão ativa. Clique em Usar UID, escolha a carta e associe.</p>
      <button className="btn ghost sm" disabled={busy} onClick={() => void load()}>Atualizar leituras</button>
      {!selected && <p className="muted">Selecione um leitor para visualizar suas etiquetas.</p>}
      {selected && recentScans.length === 0 && <p className="muted">Nenhuma etiqueta detectada por este leitor até agora.</p>}
      {recentScans.map(scan => <div className="form-row" key={scan.id}>
        <code>{scan.uid_hex}</code>
        <span className="muted">{scan.outcome} · {new Date(scan.created_at).toLocaleString('pt-BR')}</span>
        <button className="btn ghost sm" onClick={() => {
          setUid(scan.uid_hex)
          setMessage('UID copiado para o campo de associação. Escolha a carta e clique em Associar.')
        }}>Usar UID</button>
      </div>)}
    </div>
  </div>
}
