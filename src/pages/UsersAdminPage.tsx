import {PlatformReviewModeration} from '../components/PlatformTestimonials'
import { FormEvent, useEffect, useState } from 'react'
import { supabase, SUPABASE_URL } from '../lib/supabase'
import type { Profile, Role } from '../types'

async function callAdminUsers(body: Record<string, unknown>, endpoint='admin-users') {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${endpoint}`, {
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
  const [editing,setEditing]=useState<Profile|null>(null)
  const [editName,setEditName]=useState('')
  const [editEmail,setEditEmail]=useState('')
  const [originalEmail,setOriginalEmail]=useState('')
  const [editBusy,setEditBusy]=useState(false)
  const [editReady,setEditReady]=useState(false)
  const [editConfirm,setEditConfirm]=useState(false)
  const [editMsg,setEditMsg]=useState('')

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

  const openEdit=async(p:Profile)=>{
    setEditing(p);setEditName(p.full_name);setEditEmail('');setOriginalEmail('');setEditConfirm(false);setEditReady(false);setEditMsg('');setEditBusy(true)
    try{const data=await callAdminUsers({action:'get',user_id:p.id},'admin-edit-user');setEditEmail(data.email);setOriginalEmail(data.email);setEditReady(true)}
    catch{setEditMsg('Não foi possível carregar o cadastro. Feche e tente novamente.')}
    finally{setEditBusy(false)}
  }
  const saveEdit=async(e:FormEvent)=>{
    e.preventDefault();if(!editing||!editReady||editBusy)return
    setEditBusy(true);setEditMsg('')
    try{await callAdminUsers({action:'edit',user_id:editing.id,full_name:editName,email:editEmail,confirm_email_change:editConfirm},'admin-edit-user');setEditing(null);setMsg('Cadastro atualizado.');await load()}
    catch(err){setEditMsg((err as Error).message)}
    finally{setEditBusy(false)}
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
                <td><span className={`badge ${p.role === 'admin' ? 'gold' : 'done'}`}>{p.role === 'admin' ? 'ADMIN' : p.role==='client'?'CONSULENTE':'TARÓLOGO'}</span></td>
                <td>{p.active ? 'Ativo' : 'Desativado'}</td>
                <td>{loadingKits ? 'Consultando…' : kitError ? 'Indisponível' : kits.filter(k => k.owner_id === p.id).length === 0 ? 'Sem kit vinculado' : kits.filter(k => k.owner_id === p.id).map(k => (
                  <div key={k.id} style={{ marginBottom: 8 }}>
                    <strong>{k.kit_code}</strong> · {kitStatus[k.status] ?? k.status}
                    <div className="muted">{k.label} · {k.deck_name} · {k.card_total} cartas</div>
                    <a href="/kits">Gerenciar kit</a>
                  </div>
                ))}</td>
                <td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="btn sm" onClick={()=>void openEdit(p)} disabled={editBusy}>Editar</button><button className="btn ghost sm" onClick={() => toggleActive(p)}>{p.active ? 'Desativar' : 'Reativar'}</button></div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
      <PlatformReviewModeration/>
      {editing&&<div className="modal-back"><form className="card modal stack" onSubmit={saveEdit}>
        <h2>Editar usuário cadastrado</h2>
        <label className="field">Nome completo<input required maxLength={120} value={editName} onChange={e=>setEditName(e.target.value)}/></label>
        <label className="field">E-mail de login<input required type="email" maxLength={254} disabled={!editReady} value={editEmail} onChange={e=>{setEditEmail(e.target.value);setEditConfirm(false)}}/></label>
        <p className="muted">Papel e senha permanecem inalterados.</p>
        {editEmail.trim().toLowerCase()!==originalEmail.toLowerCase()&&editReady&&<label className="field" style={{flexDirection:'row',alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={editConfirm} onChange={e=>setEditConfirm(e.target.checked)}/>Confirmo a troca do e-mail de login desta conta.</label>}
        {editMsg&&<p role="alert" className="alert err">{editMsg}</p>}
        <div style={{display:'flex',gap:8}}><button className="btn gold" disabled={editBusy||!editReady||(editEmail.trim().toLowerCase()!==originalEmail.toLowerCase()&&!editConfirm)}>Salvar alterações</button><button type="button" className="btn ghost" disabled={editBusy} onClick={()=>setEditing(null)}>Cancelar</button></div>
      </form></div>}
    </div>
  )
}
