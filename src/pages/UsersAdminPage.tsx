import { FormEvent, useEffect, useState } from 'react'
import { supabase, SUPABASE_URL } from '../lib/supabase'
import type { Profile, Role } from '../types'

async function callAdminUsers(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.access_token ?? ''}`,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? 'Falha na operação')
  return res.json()
}

type UserKit = { id: string; owner_id: string | null; kit_code: string; label: string; deck_name: string; card_total: number; status: string }
const kitStatus: Record<string, string> = { draft: 'Em preparação', ready: 'Verificado', shipped: 'Enviado', active: 'Ativo', suspended: 'Suspenso', retired: 'Encerrado' }

export default function UsersAdminPage() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [kits, setKits] = useState<UserKit[]>([])
  const [kitError, setKitError] = useState('')
  const [loadingKits, setLoadingKits] = useState(true)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('tarologist')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('profiles').select('*').order('created_at')
    .then(({ data }) => setProfiles((data as Profile[]) ?? []))
  const loadKits = async () => {
    setLoadingKits(true)
    setKitError('')
    try {
      const all: UserKit[] = []
      for (let offset = 0; ; offset += 200) {
        const { data, error } = await supabase.from('nfc_kits')
          .select('id,owner_id,kit_code,label,deck_name,card_total,status')
          .not('owner_id', 'is', null).order('id').range(offset, offset + 199)
        if (error) throw error
        const page = (data ?? []) as UserKit[]
        all.push(...page)
        if (page.length < 200) break
      }
      setKits(all)
    } catch {
      setKitError('Não foi possível consultar os kits vinculados. Tente atualizar.')
    } finally { setLoadingKits(false) }
  }
  useEffect(() => { void load(); void loadKits() }, [])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg('')
    try {
      await callAdminUsers({ action: 'create', email: email.trim(), password, full_name: name.trim(), role })
      setMsg(`Usuário ${email} criado!`)
      setName(''); setEmail(''); setPassword('')
      void load()
    } catch (err) {
      setMsg(`Erro: ${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (p: Profile) => {
    await supabase.from('profiles').update({ active: !p.active }).eq('id', p.id)
    void load()
  }

  return (
    <div className="stack">
      <form className="card stack" onSubmit={create}>
        <div>
          <div className="kicker">Admin</div>
          <h2>Cadastrar usuário interno</h2>
          <p className="muted">Fluxo restrito a administradores para criar novos tarólogos ou admins.</p>
        </div>
        <label className="field">Nome completo
          <input required value={name} onChange={e => setName(e.target.value)} />
        </label>
        <div className="grid cols-2">
          <label className="field">E-mail
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label className="field">Papel
            <select value={role} onChange={e => setRole(e.target.value as Role)}>
              <option value="tarologist">Tarólogo</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
        <label className="field">Senha temporária (mín. 8 caracteres)
          <input type="text" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {msg && <div className={`alert ${msg.startsWith('Erro') ? 'err' : 'ok'}`}>{msg}</div>}
        <div><button className="btn gold" disabled={busy}>{busy ? 'Criando…' : 'Criar usuário'}</button></div>
      </form>

      <section className="card stack">
        <div>
          <div className="kicker">Equipe</div>
          <h2>Usuários cadastrados</h2>
          <p className="muted">Kits associados automaticamente após a ativação pelo proprietário. Reservas ainda não ativadas ficam na área Kits.</p>
          <button type="button" className="btn ghost sm" disabled={loadingKits} onClick={() => { void load(); void loadKits() }}>Atualizar usuários e kits</button>
          {kitError && <div role="alert" className="alert err">{kitError}</div>}
        </div>
        <div style={{ overflowX: 'auto' }}><table className="tbl">
          <thead><tr><th>Nome</th><th>Papel</th><th>Status</th><th>Kit NFC vinculado</th><th /></tr></thead>
          <tbody>
            {profiles.map(p => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}</td>
                <td><span className={`badge ${p.role === 'admin' ? 'gold' : 'done'}`}>{p.role === 'admin' ? 'ADMIN' : 'TARÓLOGO'}</span></td>
                <td>{p.active ? 'Ativo' : 'Desativado'}</td>
                <td>{loadingKits ? 'Consultando…' : kitError ? 'Indisponível' : kits.filter(k => k.owner_id === p.id).length === 0 ? 'Sem kit vinculado' : kits.filter(k => k.owner_id === p.id).map(k => (
                  <div key={k.id} style={{ marginBottom: 8 }}>
                    <strong>{k.kit_code}</strong> · {kitStatus[k.status] ?? k.status}
                    <div className="muted">{k.label} · {k.deck_name} · {k.card_total} cartas</div>
                    <a href="/kits">Gerenciar kit</a>
                  </div>
                ))}</td>
                <td><button className="btn ghost sm" onClick={() => toggleActive(p)}>{p.active ? 'Desativar' : 'Reativar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </div>
  )
}
