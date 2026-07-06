import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { ClientRow, SessionRow, Sex } from '../types'

const fmt = (d: string | null) => (d ? new Date(d.includes('T') ? d : `${d}T00:00:00`).toLocaleDateString('pt-BR') : '—')
const onlyDigits = (v: string) => v.replace(/\D/g, '')
const zodiacSign = (birthDate: string | null) => {
  if (!birthDate) return ''
  const [, monthRaw, dayRaw] = birthDate.split('-').map(Number)
  if (!monthRaw || !dayRaw) return ''
  const md = monthRaw * 100 + dayRaw
  if (md >= 321 && md <= 419) return 'Áries'
  if (md >= 420 && md <= 520) return 'Touro'
  if (md >= 521 && md <= 620) return 'Gêmeos'
  if (md >= 621 && md <= 722) return 'Câncer'
  if (md >= 723 && md <= 822) return 'Leão'
  if (md >= 823 && md <= 922) return 'Virgem'
  if (md >= 923 && md <= 1022) return 'Libra'
  if (md >= 1023 && md <= 1121) return 'Escorpião'
  if (md >= 1122 && md <= 1221) return 'Sagitário'
  if (md >= 1222 || md <= 119) return 'Capricórnio'
  if (md >= 120 && md <= 218) return 'Aquário'
  return 'Peixes'
}

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientRow[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<ClientRow | null>(null)
  const [selSessions, setSelSessions] = useState<SessionRow[]>([])
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)

  const load = () => supabase.from('clients').select('*').order('full_name')
    .then(({ data }) => setClients((data as ClientRow[]) ?? []))
  useEffect(() => { void load() }, [])

  useEffect(() => {
    if (!sel?.id) { setSelSessions([]); return }
    supabase.from('sessions').select('*').eq('client_id', sel.id).order('created_at', { ascending: false })
      .then(({ data }) => setSelSessions((data as SessionRow[]) ?? []))
  }, [sel?.id])

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    if (!t) return clients
    return clients.filter(c =>
      c.full_name.toLowerCase().includes(t) ||
      c.phone.includes(t) ||
      c.email.toLowerCase().includes(t) ||
      c.interest_names.join(' ').toLowerCase().includes(t))
  }, [clients, q])

  const openNew = () => {
    setCreating(true)
    setSel({
      id: '', created_by: '', full_name: '', birth_date: null, phone: '', address: '',
      sex: 'feminino', email: '', interest_names: [], notes: '',
      created_at: '', updated_at: '',
    })
  }

  const save = async () => {
    if (!sel || !sel.full_name.trim()) return
    const payload = {
      full_name: sel.full_name.trim(),
      birth_date: sel.birth_date || null,
      phone: sel.phone.trim(),
      address: sel.address.trim(),
      sex: sel.sex,
      email: sel.email.trim(),
      interest_names: sel.interest_names,
      notes: sel.notes,
      updated_at: new Date().toISOString(),
    }
    if (creating) {
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('clients').insert({ ...payload, created_by: user!.id })
    } else {
      await supabase.from('clients').update(payload).eq('id', sel.id)
    }
    setSaved(true); setTimeout(() => setSaved(false), 2000)
    setSel(null); setCreating(false)
    void load()
  }

  return (
    <section className="card stack">
      <div className="session-row">
        <div className="grow">
          <div className="kicker">Pós-venda</div>
          <h2>Cadastro de Clientes</h2>
          <p className="muted">Todos os consulentes que passaram pelas suas leituras, com dados completos para contato e pós-venda. Cadastrados automaticamente pela Nova Leitura.</p>
        </div>
        <button className="btn gold" onClick={openNew}>+ Cadastrar cliente</button>
      </div>
      <input placeholder="Buscar por nome, telefone, e-mail ou interesse…" value={q} onChange={e => setQ(e.target.value)} />
      {saved && <div className="alert ok">Cliente salvo!</div>}
      {filtered.length === 0 && <p className="muted">Nenhum cliente ainda — eles entram aqui automaticamente ao criar leituras.</p>}
      <table className="tbl">
        <thead><tr><th>Nome</th><th>Telefone</th><th>Nascimento</th><th>Interesses</th><th /></tr></thead>
        <tbody>
          {filtered.map(c => (
            <tr key={c.id}>
              <td><strong>{c.full_name}</strong>{c.email ? <div className="muted" style={{ fontSize: 12 }}>{c.email}</div> : null}</td>
              <td>{c.phone || '—'}</td>
              <td>{fmt(c.birth_date)}</td>
              <td className="muted" style={{ fontSize: 13 }}>{c.interest_names.join(', ') || '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {c.phone && (
                  <a className="btn ghost sm" style={{ marginRight: 6 }} target="_blank" rel="noreferrer"
                    href={`https://wa.me/55${onlyDigits(c.phone)}`}>WhatsApp</a>
                )}
                <button className="btn sm" onClick={() => { setCreating(false); setSel({ ...c }) }}>Abrir</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {sel && (
        <div className="modal-back" onClick={() => { setSel(null); setCreating(false) }}>
          <div className="card modal stack" onClick={e => e.stopPropagation()}>
            <div className="session-row">
              <div className="grow">
                <div className="kicker">{creating ? 'Novo cliente' : 'Ficha do cliente'}</div>
                <h2>{creating ? 'Cadastrar cliente' : sel.full_name}</h2>
              </div>
              <button className="btn ghost sm" onClick={() => { setSel(null); setCreating(false) }}>Fechar</button>
            </div>
            <div className="grid cols-2">
              <label className="field">Nome completo *
                <input value={sel.full_name} onChange={e => setSel({ ...sel, full_name: e.target.value })} />
              </label>
              <label className="field">Telefone
                <input value={sel.phone} onChange={e => setSel({ ...sel, phone: e.target.value })} />
              </label>
              <label className="field">Nascimento
                <input type="date" value={sel.birth_date ?? ''} onChange={e => setSel({ ...sel, birth_date: e.target.value || null })} />
              </label>
              <label className="field">Signo
                <input value={zodiacSign(sel.birth_date)} readOnly placeholder="Informe a data de nascimento" />
              </label>
              <label className="field">Sexo
                <select value={sel.sex} onChange={e => setSel({ ...sel, sex: e.target.value as Sex })}>
                  <option value="feminino">Feminino</option>
                  <option value="masculino">Masculino</option>
                </select>
              </label>
              <label className="field">E-mail
                <input type="email" value={sel.email} onChange={e => setSel({ ...sel, email: e.target.value })} />
              </label>
              <label className="field">Endereço
                <input value={sel.address} onChange={e => setSel({ ...sel, address: e.target.value })} />
              </label>
            </div>
            <label className="field">Pessoas de interesse (separadas por vírgula)
              <input value={sel.interest_names.join(', ')}
                onChange={e => setSel({ ...sel, interest_names: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
            </label>
            <label className="field">Anotações de pós-venda
              <textarea value={sel.notes} onChange={e => setSel({ ...sel, notes: e.target.value })}
                placeholder="Preferências, retornos combinados, histórico de conversas…" />
            </label>

            {!creating && (
              <div className="stack">
                <div className="kicker">Leituras deste cliente ({selSessions.length})</div>
                {selSessions.map(ss => (
                  <div key={ss.id} className="pos-chip filled">
                    <div style={{ flex: 1 }}>
                      <strong>{ss.reading_type_name}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{new Date(ss.created_at).toLocaleString('pt-BR')} • sala {ss.room_code}</div>
                    </div>
                    <Link className="btn ghost sm" to={`/historico/${ss.id}`}>Ver</Link>
                  </div>
                ))}
                {selSessions.length === 0 && <p className="muted">Nenhuma leitura vinculada ainda.</p>}
              </div>
            )}

            <div><button className="btn gold" onClick={save} disabled={!sel.full_name.trim()}>Salvar cliente</button></div>
          </div>
        </div>
      )}
    </section>
  )
}
