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

export default function UsersAdminPage() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('tarologist')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('profiles').select('*').order('created_at')
    .then(({ data }) => setProfiles((data as Profile[]) ?? []))
  useEffect(() => { void load() }, [])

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
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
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
        </div>
        <table className="tbl">
          <thead><tr><th>Nome</th><th>Papel</th><th>Status</th><th /></tr></thead>
          <tbody>
            {profiles.map(p => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}</td>
                <td><span className={`badge ${p.role === 'admin' ? 'gold' : 'done'}`}>{p.role === 'admin' ? 'ADMIN' : 'TARÓLOGO'}</span></td>
                <td>{p.active ? 'Ativo' : 'Desativado'}</td>
                <td><button className="btn ghost sm" onClick={() => toggleActive(p)}>{p.active ? 'Desativar' : 'Reativar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
