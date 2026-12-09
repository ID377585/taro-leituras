import {createPortal} from 'react-dom'
import {daysUntilBirthday,birthdayMessage} from '../services/birthdays'
import {useAuth} from '../auth/AuthContext'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { zodiacSign } from '../lib/zodiac'
import type { ClientRow, SessionRow, Sex } from '../types'

const fmt = (d: string | null) => (d ? new Date(d.includes('T') ? d : `${d}T00:00:00`).toLocaleDateString('pt-BR') : '—')
const onlyDigits = (v: string) => v.replace(/\D/g, '')

type InterestPerson = { name: string; relationships: string[] }
type ClientDetail = ClientRow & { phone_secondary?: string; interest_topics?: string[]; city?: string; interest_people?: InterestPerson[] }
const relationshipGroups = [
  { title: 'Família', options: ['Filho','Filha','Pai','Mãe','Irmão','Irmã','Neto','Neta','Avô','Avó','Bisavô','Bisavó','Tio','Tia','Sobrinho','Sobrinha','Primo','Prima','Padrasto','Madrasta','Enteado','Enteada','Sogro','Sogra','Genro','Nora','Cunhado','Cunhada','Padrinho','Madrinha','Afilhado','Afilhada'] },
  { title: 'Relacionamentos', options: ['Marido','Mulher / esposa','Namorado','Namorada','Noivo','Noiva','Companheiro','Companheira','Amante','Ficante','Ex-marido','Ex-mulher','Ex-namorado','Ex-namorada','Ex-companheiro','Ex-companheira','Interesse amoroso'] },
  { title: 'Social e profissional', options: ['Amigo','Amiga','Conhecido','Conhecida','Vizinho','Vizinha','Colega de trabalho','Chefe','Funcionário','Sócio','Sócia','Cliente','Professor','Professora','Outro vínculo'] },
]
const personKey = (name: string) => name.trim().toLocaleLowerCase('pt-BR')
const peopleFor = (client: ClientDetail): InterestPerson[] => {
  const merged = new Map<string,InterestPerson>()
  for (const p of Array.isArray(client.interest_people) ? client.interest_people : []) {
    if (!p || typeof p.name !== 'string' || !p.name.trim() || !Array.isArray(p.relationships)) continue
    const key=personKey(p.name)
    merged.set(key,{name:p.name,relationships:Array.from(new Set([...(merged.get(key)?.relationships ?? []),...p.relationships.filter(r=>typeof r==='string')]))})
  }
  for (const name of client.interest_names ?? []) {
    if (name.trim() && !merged.has(personKey(name))) merged.set(personKey(name),{name,relationships:[]})
  }
  return Array.from(merged.values())
}
type ClientPhoto = { id: string; slot: number; image_data: string }
const topics = ['Amor e relacionamentos', 'Casamento', 'Reconciliação', 'Família', 'Trabalho e carreira', 'Finanças', 'Espiritualidade', 'Autoconhecimento', 'Estudos', 'Amizades', 'Decisões e caminhos', 'Processos e questões jurídicas', 'Outros']

async function compressPhoto(file: File): Promise<string> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error('Selecione JPG, PNG ou WebP de até 10 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a foto.')
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.65, 0.48, 0.3]) {
      const result = canvas.toDataURL('image/jpeg', quality)
      if (result.length <= 700000) return result
    }
    throw new Error('Foto muito grande mesmo após compressão.')
  } finally { bitmap.close() }
}

export default function ClientsPage() {
  const {profile}=useAuth()
  const [birthdayNow,setBirthdayNow]=useState(()=>new Date())
  const [birthdayClient,setBirthdayClient]=useState<ClientDetail|null>(null)
  const [greeting,setGreeting]=useState('')
  const [copyStatus,setCopyStatus]=useState('')
  useEffect(()=>{const tick=()=>setBirthdayNow(new Date());const timer=window.setInterval(tick,60000);window.addEventListener('focus',tick);return()=>{window.clearInterval(timer);window.removeEventListener('focus',tick)}},[])
  useEffect(()=>{if(!birthdayClient)return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setBirthdayClient(null)};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[birthdayClient])
  const openBirthday=(c:ClientDetail)=>{setBirthdayClient(c);setGreeting(birthdayMessage(c.full_name,profile?.full_name||''));setCopyStatus('')}
  const copyGreeting=async()=>{try{await navigator.clipboard.writeText(greeting);setCopyStatus('Mensagem Copiada!')}catch{setCopyStatus('Não foi possível copiar automaticamente. Selecione e copie o texto.')}}
  const [avatars,setAvatars]=useState<Record<string,string>>({})
  const [clients, setClients] = useState<ClientDetail[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<ClientDetail | null>(null)
  const [selSessions, setSelSessions] = useState<SessionRow[]>([])
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [photos, setPhotos] = useState<ClientPhoto[]>([])
  const [photoReady, setPhotoReady] = useState(false)
  const [photoConsent, setPhotoConsent] = useState(false)
  const [people, setPeople] = useState<InterestPerson[]>([])
  const [personText, setPersonText] = useState('')
  const addPeople = () => {
    const names = personText.split(',').map(n=>n.trim()).filter(Boolean)
    const next = [...people]
    for (const name of names) if (!next.some(p=>personKey(p.name)===personKey(name))) next.push({name,relationships:[]})
    if(next.length>100 || names.some(n=>n.length>200)){setError('Limite de 100 pessoas e 200 caracteres por nome.');return}
    setPeople(next);setPersonText('');setError('')
  }

  const load = async () => {
    const { data, error } = await supabase.from('clients').select('*').order('full_name')
    if (error) { setError('Não foi possível carregar clientes.'); return }
    setClients((data ?? []) as ClientDetail[])
    const totals: Record<string, number> = {}
    setCounts(null)
    for (let offset = 0; ; offset += 500) {
      const result = await supabase.from('sessions').select('id,client_id').eq('status','done').not('client_id','is',null).order('id').range(offset,offset+499)
      if (result.error) { setError('Não foi possível consultar o total de leituras.'); return }
      const rows = result.data ?? []
      for (const row of rows) if (row.client_id) totals[row.client_id] = (totals[row.client_id] ?? 0) + 1
      if (rows.length < 500) break
    }
    setCounts(totals)
  }
  useEffect(() => { void load() }, [])
  useEffect(()=>{
    let active=true;setAvatars({})
    const ids=clients.map(c=>c.id)
    void (async()=>{for(let i=0;i<ids.length;i+=20){
      const {data,error}=await supabase.from('client_photos').select('client_id,image_data').eq('slot',1).in('client_id',ids.slice(i,i+20))
      if(!active)return
      if(error)continue
      setAvatars(prev=>({...prev,...Object.fromEntries((data??[]).filter(p=>/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.image_data)).map(p=>[p.client_id,p.image_data]))}))
    }})()
    return()=>{active=false}
  },[clients])
  useEffect(()=>{
    if(!sel)return
    const previous=document.body.style.overflow
    document.body.style.overflow='hidden'
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy){setSel(null);setCreating(false)}}
    window.addEventListener('keydown',close)
    return()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',close)}
  },[!!sel,busy])

  useEffect(() => {
    let ignore = false
    setSelSessions([]); setPhotos([]); setPhotoReady(false); setPhotoConsent(false)
    if (!sel?.id) return
    supabase.from('sessions').select('*').eq('client_id', sel.id).order('created_at', { ascending: false })
      .then(({ data, error }) => { if (!ignore) { if (error) setError('Não foi possível carregar leituras.'); else setSelSessions((data as SessionRow[]) ?? []) } })
    supabase.from('client_photos').select('id,slot,image_data').eq('client_id',sel.id).order('slot')
      .then(({data,error}) => { if (!ignore) { if(error) setError('Não foi possível carregar fotos.'); else { setPhotos((data ?? []) as ClientPhoto[]); setPhotoReady(true) } } })
    return () => { ignore = true }
  }, [sel?.id])

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    if (!t) return clients
    return clients.filter(c =>
      c.full_name.toLowerCase().includes(t) ||
      c.phone.includes(t) || (c.phone_secondary ?? '').includes(t) ||
      c.email.toLowerCase().includes(t) || (c.city ?? '').toLowerCase().includes(t) || c.address.toLowerCase().includes(t) || peopleFor(c).some(p=>p.name.toLowerCase().includes(t)||p.relationships.some(r=>r.toLowerCase().includes(t))) ||
      c.interest_names.join(' ').toLowerCase().includes(t) || (c.interest_topics ?? []).join(' ').toLowerCase().includes(t))
  }, [clients, q])

  const openNew = () => {
    setCreating(true); setError(''); setPersonText(''); setPeople([])
    setSel({
      id: '', created_by: '', full_name: '', birth_date: null, phone: '', address: '', city: '',
      sex: 'nao_informado', email: '', interest_names: [], interest_topics: [], phone_secondary: '', notes: '',
      created_at: '', updated_at: '',
    })
  }

  const save = async () => {
    if (!sel || !sel.full_name.trim()) return
    if (personText.trim()) {setError('Clique em Adicionar pessoa antes de salvar.');return}
    if(people.some(p=>!p.name.trim()) || new Set(people.map(p=>personKey(p.name))).size!==people.length){setError('Preencha os nomes das pessoas e evite duplicidades.');return}
    setBusy(true); setError('')
    try {
    const payload = {
      full_name: sel.full_name.trim(),
      birth_date: sel.birth_date || null,
      phone: sel.phone.trim(),
      phone_secondary: (sel.phone_secondary ?? '').trim(),
      interest_topics: sel.interest_topics ?? [],
      address: sel.address.trim(),
      city: (sel.city ?? '').trim(),
      sex: sel.sex,
      email: sel.email.trim(),
      interest_names: people.map(p=>p.name.trim()),
      interest_people: people.map(p=>({name:p.name.trim(),relationships:p.relationships})),
      notes: sel.notes,
      updated_at: new Date().toISOString(),
    }
    if (creating) {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Sessão expirada.')
      const { data, error } = await supabase.from('clients').insert({ ...payload, created_by: user.id }).select('*').single()
      if (error) throw error
      setSel(data as ClientDetail); setCreating(false)
    } else {
      const { data, error } = await supabase.from('clients').update(payload).eq('id', sel.id).select('id').single()
      if (error || !data) throw error ?? new Error('Registro indisponível.')
    }
    setSaved(true); setTimeout(() => setSaved(false), 2000)
    if (!creating) setSel(null)
    void load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o cliente.') } finally { setBusy(false) }
  }

  const removeClient = async (client: ClientDetail) => {
    if (!window.confirm('Excluir definitivamente a ficha de '+client.full_name+' e suas fotos? Leituras e agendamentos anteriores serão preservados separadamente e podem conter dados pessoais. Esta ação não pode ser desfeita.')) return
    setBusy(true); setError('')
    try {
      const { data, error } = await supabase.from('clients').delete().eq('id',client.id).select('id').single()
      if(error || !data) throw error ?? new Error('Registro não encontrado.')
      if (sel?.id === client.id) setSel(null)
      await load()
    } catch { setError('Não foi possível excluir a ficha. Nenhum sucesso foi confirmado.') } finally { setBusy(false) }
  }

  const addPhoto = async (file: File) => {
    if (!sel?.id || !photoConsent || !photoReady || busy) return
    const slot = Array.from({length:8}, (_,i)=>i+1).find(n=>!photos.some(p=>p.slot===n))
    if (!slot) { setError('Limite de 8 fotos por cliente.'); return }
    setBusy(true); setError('')
    try {
      const image_data = await compressPhoto(file)
      const {data,error}=await supabase.from('client_photos').insert({client_id:sel.id,slot,image_data}).select('id,slot,image_data').single()
      if(error || !data) throw error ?? new Error('Não foi possível salvar a foto.')
      setPhotos(previous=>[...previous,data as ClientPhoto])
      if(slot===1)setAvatars(prev=>({...prev,[sel.id]:image_data}))
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar a foto.') } finally {setBusy(false)}
  }
  const removePhoto = async (photo: ClientPhoto) => {
    if (!sel?.id || !window.confirm('Excluir esta foto definitivamente?')) return
    setBusy(true);setError('')
    try {
      const {data,error}=await supabase.from('client_photos').delete().eq('id',photo.id).eq('client_id',sel.id).select('id').single()
      if(error || !data) throw error ?? new Error('Foto indisponível.')
      setPhotos(previous=>previous.filter(p=>p.id!==photo.id))
      if(photo.slot===1)setAvatars(prev=>{const next={...prev};delete next[sel.id];return next})
    } catch {setError('Não foi possível excluir a foto.')} finally {setBusy(false)}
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
      <input placeholder="Buscar por nome, telefone, e-mail, cidade ou interesse…" value={q} onChange={e => setQ(e.target.value)} />
      {error && !sel && <div role="alert" className="alert err">{error}</div>}
      {saved && <div className="alert ok">Cliente salvo!</div>}
      {filtered.length === 0 && <p className="muted">Nenhum cliente ainda — eles entram aqui automaticamente ao criar leituras.</p>}
      <div style={{overflowX:'auto'}}><table className="tbl">
        <thead><tr><th>Foto</th><th>Nome</th><th>Telefone</th><th>Nascimento</th><th>Signo</th><th>Interesses</th><th>Consultas concluídas</th><th /></tr></thead>
        <tbody>
          {filtered.map(c => {const days=daysUntilBirthday(c.birth_date,birthdayNow);const highlight=days!==null&&days<=7;return (
            <tr key={c.id} className={highlight?'client-birthday-row':''} data-birthday-today={days===0}>
              <td><div className="client-list-avatar">{avatars[c.id]?<img src={avatars[c.id]} alt="" loading="lazy"/>:<span aria-label="Sem foto">{c.full_name.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'?'}</span>}</div></td>
              <td><strong>{highlight&&<span aria-label="Aniversário próximo">🎂 </span>}{c.full_name}</strong>{highlight&&<div className="client-birthday-label">{days===0?'Aniversário hoje!':days===1?'Aniversário amanhã':'Aniversário em '+days+' dias'}</div>}{c.email ? <div className="muted" style={{ fontSize: 12 }}>{c.email}</div> : null}{c.city && <div className="muted" style={{fontSize:12}}>{c.city}</div>}</td>
              <td>{c.phone || '—'}{c.phone_secondary && <div className="muted">{c.phone_secondary}</div>}</td>
              <td>{fmt(c.birth_date)}</td>
              <td>{zodiacSign(c.birth_date) || '—'}</td>
              <td className="muted" style={{ fontSize: 13 }}>{(c.interest_topics ?? []).join(', ') || '—'}{peopleFor(c).length > 0 && <div className="muted">Pessoas: {peopleFor(c).map(p=>p.name+(p.relationships.length?' ('+p.relationships.join(', ')+')':'')).join('; ')}</div>}</td>
              <td>{counts === null ? '—' : counts[c.id] ?? 0}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {days===0&&<button type="button" className="btn sm birthday-message-btn" onClick={()=>openBirthday(c)}>Mensagem de parabéns</button>}
                {c.phone && (
                  <a className="btn ghost sm" style={{ marginRight: 6 }} target="_blank" rel="noreferrer"
                    href={`https://wa.me/55${onlyDigits(c.phone)}`}>WhatsApp</a>
                )}
                <button className="btn sm" onClick={() => { setCreating(false); setError(''); setPersonText(''); setPeople(peopleFor(c)); setSel({ ...c }) }}>Abrir</button>
                <button className="btn ghost sm" style={{marginLeft:6,color:'#a52b39'}} disabled={busy} onClick={()=>void removeClient(c)}>Excluir</button>
              </td>
            </tr>
          )})}
        </tbody>
      </table></div>

      {birthdayClient&&<div className="modal-back" style={{position:'fixed',inset:0,zIndex:1001}} onClick={()=>setBirthdayClient(null)}>
        <div role="dialog" aria-modal="true" aria-labelledby="birthday-dialog-title" className="card modal stack" onClick={e=>e.stopPropagation()} style={{maxHeight:'90dvh',overflowY:'auto'}}>
          <h2 id="birthday-dialog-title">🎂 Mensagem de parabéns</h2>
          <p className="muted">Mensagem para {birthdayClient.full_name}. Revise ou personalize antes de copiar.</p>
          <textarea aria-label="Mensagem de aniversário" rows={11} autoFocus value={greeting} onChange={e=>{setGreeting(e.target.value);setCopyStatus('')}}/>
          {copyStatus&&<div role="status" className={copyStatus==='Mensagem Copiada!'?'birthday-copy-success':'alert err'}>{copyStatus}</div>}
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="btn gold" onClick={()=>void copyGreeting()}>Copiar mensagem</button><button type="button" className="btn ghost" onClick={()=>setBirthdayClient(null)}>Fechar</button></div>
        </div>
      </div>}
      {sel && createPortal(
        <div className="modal-back client-sheet-back" onClick={() => { if(!busy) { setSel(null); setCreating(false) } }}>
          <div className="card modal client-sheet" role="dialog" aria-modal="true" aria-labelledby="client-sheet-title" onClick={e => e.stopPropagation()}>
            <div className="session-row client-sheet-header">
              <div className="grow">
                <div className="kicker">{creating ? 'Novo cliente' : 'Ficha do cliente'}</div>
                <h2 id="client-sheet-title">{creating ? 'Cadastrar cliente' : sel.full_name}</h2>
              </div>
              <button className="btn ghost sm" disabled={busy} onClick={() => { setSel(null); setCreating(false) }}>Fechar</button>
            </div>
            <div className="client-sheet-body stack">
            <div className="client-profile-photo"><div className="client-list-avatar large">{photos.find(p=>p.slot===1)?<img src={photos.find(p=>p.slot===1)!.image_data} alt="Foto principal do cliente"/>:<span>{sel.full_name.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'?'}</span>}</div><div><strong>Foto do cliente</strong><p className="muted">A primeira foto (posição 1) aparece na lista. Uso privado.</p>{creating?<small>Salve a ficha antes de enviar a foto.</small>:!photos.some(p=>p.slot===1)&&<><label style={{display:'flex',gap:6,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={photoConsent} onChange={e=>setPhotoConsent(e.target.checked)}/> Tenho autorização para armazenar a foto.</label><input aria-label="Foto principal do cliente" type="file" accept="image/jpeg,image/png,image/webp" disabled={!photoConsent||!photoReady||busy} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void addPhoto(file)}}/></>}<button type="button" className="btn ghost sm" onClick={()=>document.getElementById('client-photos-section')?.scrollIntoView({block:'start'})}>Gerenciar fotos</button></div></div>
            <div className="grid cols-2">
              <label className="field">Nome completo *
                <input value={sel.full_name} onChange={e => setSel({ ...sel, full_name: e.target.value })} />
              </label>
              <label className="field">Telefone
                <input value={sel.phone} onChange={e => setSel({ ...sel, phone: e.target.value })} />
              </label>
              <label className="field">Telefone adicional
                <input type="tel" value={sel.phone_secondary ?? ''} onChange={e => setSel({...sel, phone_secondary:e.target.value})} />
              </label>
              <label className="field">Nascimento
                <input type="date" value={sel.birth_date ?? ''} onChange={e => setSel({ ...sel, birth_date: e.target.value || null })} />
              </label>
              <label className="field">Signo
                <input value={zodiacSign(sel.birth_date)} readOnly placeholder="Informe a data de nascimento" />
              </label>
              <label className="field">Sexo
                <select value={sel.sex} onChange={e => setSel({ ...sel, sex: e.target.value as Sex })}>
                  <option value="nao_informado">Não informado</option>
                  <option value="feminino">Feminino</option>
                  <option value="masculino">Masculino</option>
                </select>
              </label>
              <label className="field">E-mail
                <input type="email" value={sel.email} onChange={e => setSel({ ...sel, email: e.target.value })} />
              </label>
              <label className="field">Endereço
                <input autoComplete="street-address" value={sel.address} onChange={e => setSel({ ...sel, address: e.target.value })} />
              </label>
              <label className="field">Cidade
                <input autoComplete="address-level2" maxLength={160} placeholder="Ex.: São Paulo" value={sel.city ?? ''} onChange={e=>setSel({...sel,city:e.target.value})}/>
              </label>
            </div>
            <fieldset className="stack" style={{border:'1px solid #ddd',borderRadius:10,padding:12}}>
              <legend>Pessoas de interesse</legend>
              <p className="muted">Adicione os nomes e selecione um ou mais vínculos para cada pessoa. Registre somente informações necessárias à leitura.</p>
              <label className="field">Nome da pessoa (ou nomes separados por vírgula)
                <input value={personText} onChange={e=>setPersonText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addPeople()}}} placeholder="Ex.: Maria, João" />
              </label>
              <div><button type="button" className="btn ghost sm" disabled={busy||!personText.trim()} onClick={addPeople}>+ Adicionar pessoa</button></div>
              {people.map((person,index)=><div key={index} className="stack" style={{border:'1px solid #ddd',borderRadius:8,padding:12}}>
                <label className="field">Nome da pessoa {index+1}
                  <input maxLength={200} value={person.name} onChange={e=>setPeople(old=>old.map((p,i)=>i===index?{...p,name:e.target.value}:p))}/>
                </label>
                <div className="muted">{person.relationships.join(' · ') || 'Vínculo não informado'}</div>
                <details>
                  <summary>Selecionar vínculos ({person.relationships.length})</summary>
                  {relationshipGroups.map(group=><div key={group.title} className="stack" style={{marginTop:12}}>
                    <strong>{group.title}</strong>
                    <div className="grid cols-2">{group.options.map(rel=><label key={rel} style={{display:'flex',alignItems:'center',gap:8}}>
                      <input type="checkbox" style={{width:'auto'}} checked={person.relationships.includes(rel)} onChange={e=>setPeople(old=>old.map((p,i)=>i===index?{...p,relationships:e.target.checked?[...p.relationships,rel]:p.relationships.filter(r=>r!==rel)}:p))}/>{rel}
                    </label>)}</div>
                  </div>)}
                </details>
                <div><button type="button" className="btn ghost sm" disabled={busy} onClick={()=>setPeople(old=>old.filter((_,i)=>i!==index))}>Remover pessoa</button></div>
              </div>)}
            </fieldset>
            <fieldset style={{border:'1px solid #ddd',borderRadius:10,padding:12}}>
              <legend>Interesses da consulta (selecione quantos desejar)</legend>
              <div className="grid cols-2">
              {Array.from(new Set([...topics,...(sel.interest_topics ?? [])])).map(topic => <label key={topic} style={{display:'flex',alignItems:'center',gap:8}}>
                <input type="checkbox" style={{width:'auto'}} checked={(sel.interest_topics ?? []).includes(topic)} onChange={e=>setSel({...sel,interest_topics:e.target.checked?[...(sel.interest_topics ?? []),topic]:(sel.interest_topics ?? []).filter(t=>t!==topic)})} />{topic}
              </label>)}
              </div>
            </fieldset>
            <label className="field">Anotações de pós-venda
              <textarea value={sel.notes} onChange={e => setSel({ ...sel, notes: e.target.value })}
                placeholder="Preferências, retornos combinados, histórico de conversas…" />
            </label>

            <div className="stack" id="client-photos-section">
              <h3>Fotos pessoais ({photos.length}/8)</h3>
              <p className="muted">Fotos privadas para uso na leitura. Anexe somente imagens autorizadas pelo cliente.</p>
              {creating ? <p className="muted">Salve a ficha antes de anexar fotos.</p> : <>
                <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={photoConsent} onChange={e=>setPhotoConsent(e.target.checked)}/> Confirmo que tenho autorização para armazenar estas imagens.</label>
                <input aria-label="Adicionar foto" type="file" accept="image/jpeg,image/png,image/webp" disabled={!photoConsent||!photoReady||busy||photos.length>=8} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void addPhoto(file)}} />
                <div className="grid cols-2">{photos.map(photo=><div key={photo.id} className="stack">
                  {photo.slot===1&&<strong>Foto principal</strong>}<img src={photo.image_data} alt="Foto pessoal anexada à ficha" style={{width:'100%',maxHeight:220,objectFit:'contain',borderRadius:8}} />
                  <button className="btn ghost sm" disabled={busy} onClick={()=>void removePhoto(photo)}>Excluir foto</button>
                </div>)}</div>
              </>}
            </div>
            {error && <div role="alert" className="alert err">{error}</div>}
            {!creating && (
              <div className="stack">
                <div className="kicker">Consultas concluídas ({counts === null ? '—' : counts[sel.id] ?? 0}) · Histórico ({selSessions.length})</div>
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

            </div>
            <div className="client-sheet-footer"><button className="btn gold" onClick={save} disabled={busy||!sel.full_name.trim()}>Salvar cliente</button><button className="btn ghost" disabled={busy} onClick={()=>{setSel(null);setCreating(false)}}>Fechar</button></div>
          </div>
        </div>,document.body
      )}
    </section>
  )
}
