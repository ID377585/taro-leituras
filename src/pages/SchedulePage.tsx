import {useWorkspace,uid} from '../marketing/workspace'
import {shift,day} from '../marketing/editorial'
import Channels from '../marketing/Channels'
import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase, SUPABASE_URL } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { copyToClipboard } from '../services/report'
import SocialCalendar, { NetPill } from '../components/SocialCalendar'
import Studio from '../marketing/Studio'
import {warning,importSchedule} from '../marketing/editorial'
import type { ScheduledPost } from '../types'

const NETWORKS = [
  { id: 'facebook', label: 'Facebook', icon: '📘', auto: true },
  { id: 'instagram', label: 'Instagram', icon: '📸', auto: true },
  { id: 'tiktok', label: 'TikTok', icon: '🎵', auto: false },
]

const statusLabel: Record<string, { txt: string; cls: string }> = {
  draft: { txt: 'Rascunho', cls: 'off' },
  scheduled: { txt: 'Agendado', cls: 'gold' },
  publishing: { txt: 'Publicando…', cls: 'gold' },
  published: { txt: 'Publicado', cls: 'live' },
  partial: { txt: 'Parcial', cls: 'gold' },
  failed: { txt: 'Falhou', cls: 'off' },
}

const mediaUrl = (p: string) => `${SUPABASE_URL}/storage/v1/object/public/post-media/${p}`
const toDatetimeLocal = (value: string | Date) => {
  const date = typeof value === 'string' ? new Date(value) : value
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}
const defaultTimeForDate = (dateKey: string) => `${dateKey}T09:00`

export default function SchedulePage() {
  const {session, profile}=useAuth()
  if(!session||!profile)return null
  return <Workspace key={session.user.id} owner={session.user.id}/>
}
function Workspace({owner}:{owner:string}) {
  const { session, profile } = useAuth()
  const cloud=useWorkspace(owner,profile?.full_name||'')
  const isAdmin = profile?.role === 'admin'
  const [posts, setPosts] = useState<ScheduledPost[]>([])
  const [showForm, setShowForm] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [editingPost, setEditingPost] = useState<ScheduledPost | null>(null)

  // form
  const [title, setTitle] = useState('')
  const [caption, setCaption] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [nets, setNets] = useState<string[]>(['facebook', 'instagram'])
  const [when, setWhen] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  // settings
  const [managed,managedByServer]=useState<boolean|null>(null)
  const [revision,refresh]=useState(0)
  const [waCfg, setWaCfg] = useState({ phone_number_id: '', access_token: '' })
  const [cfgMsg, setCfgMsg] = useState('')

  const mirrorKey='taro:metricool:1:'+owner
  const [external,setExternal]=useState<ScheduledPost[]>(()=>{
    try{return importSchedule(JSON.parse(localStorage.getItem(mirrorKey)||'null'),owner)}catch{return []}
  })
  const [snapshotDate,setSnapshotDate]=useState('')
  useEffect(()=>{
    let live=true
    const readServer=()=>supabase.from('helena_external_calendar').select('snapshot,captured_at').eq('owner_id',owner).maybeSingle().then(({data,error})=>{
      if(!live||error||!data?.snapshot)return
      try{
        if(!revision&&localStorage.getItem(mirrorKey)!==null&&!data.snapshot.synced)return
        setExternal(importSchedule(data.snapshot,owner))
        setSnapshotDate(new Date(data.captured_at).toLocaleString('pt-BR'))
      }catch{ /* Keep local calendar usable if the snapshot cannot be read. */ }
    })
    void readServer()
    const timer=setInterval(readServer,300000)
    return ()=>{live=false;clearInterval(timer)}
  },[owner,revision])
  const allPosts=useMemo(()=>[...posts,...external],[posts,external])
  const importMirror=async(file:File)=>{
    try{
      if(file.size>500000)throw Error()
      const raw=await file.text()
      const obj=JSON.parse(raw)
      const items=importSchedule(obj,owner)
      if(!confirm('Importar '+items.length+' horários de '+String(obj.brand||'Metricool').slice(0,75)+' para '+profile?.full_name+'? Substitui apenas a cópia externa deste navegador.'))return
      localStorage.setItem(mirrorKey,raw)
      setSnapshotDate('');setExternal(items)
      setNotice('Cópia externa atualizada. Nenhum envio criado.')
    }catch{setNotice('Falha ao importar. Use o JSON de agenda do Metricool no formato da central, até 500 KB.')}
  }
  const [sync,setSync]=useState(()=>{try{return localStorage.getItem(mirrorKey+':sync')==='on'}catch{return false}})
  const [syncMsg,setSyncMsg]=useState('')
  useEffect(()=>{
    if(!sync||managed!==false)return
    let live=true
    async function pull(){
      try{
        const {data,error}=await supabase.functions.invoke('helena-marketing',{body:{operation:'schedule'}})
        if(error)throw Error()
        const rows=importSchedule(data,owner)
        if(!live)return
        localStorage.setItem(mirrorKey,JSON.stringify(data))
        setSnapshotDate('');setExternal(rows)
        setSyncMsg('Atualizado às '+new Date().toLocaleTimeString('pt-BR')+' · '+rows.length+' horários.')
      }catch{
        if(live){
          setSync(false);setSyncMsg('Sincronização pausada. Verifique a integração Metricool. Cópia anterior preservada.')
          try{localStorage.removeItem(mirrorKey+':sync')}catch{}
        }
      }
    }
    void pull()
    const interval=setInterval(pull,3600000)
    return ()=>{live=false;clearInterval(interval)}
  },[sync,owner,managed])
  const [channels,setChannels]=useState<string[]|null>(null)
  const refreshChannels=async()=>{
    const {data,error}=await supabase.rpc('my_publishing_channels')
    setChannels(error?null:data??[])
  }
  useEffect(()=>{void refreshChannels()},[owner])
  const [notice,setNotice]=useState('')
  const [loadError,setLoadError]=useState('')
  const [preview,setPreview]=useState('')
  useEffect(()=>{
    if(!file){setPreview('');return}
    const src=URL.createObjectURL(file)
    setPreview(src)
    return ()=>URL.revokeObjectURL(src)
  },[file])
  const load = async () => {
    const {data,error}=await supabase.from('scheduled_posts').select('*').eq('created_by',owner).order('scheduled_at',{ascending:false}).limit(1000)
    setLoadError(error?'Falha ao atualizar a fila. Confira a conexão.':data?.length===1000?'Exibindo os mil registros mais recentes.':'')
    if(!error)setPosts((data as ScheduledPost[])??[])
  }
  useEffect(()=>{
    void load()
    const timer=setInterval(()=>void load(),60000)
    return ()=>clearInterval(timer)
  },[owner])

  useEffect(() => {
    if (!isAdmin || !showSettings || managed===null) return
    supabase.from('integration_settings').select('*').in('key',['whatsapp']).then(({ data }) => {
      for (const row of (data as any[]) ?? []) {
        if (row.key === 'whatsapp') setWaCfg({ phone_number_id: '', access_token: '', ...row.value })
      }
    })
  }, [isAdmin, showSettings, managed, owner])

  const upcoming = useMemo(() => posts.filter(p => p.status === 'scheduled' || p.status === 'publishing'), [posts])
  const history = useMemo(() => posts.filter(p => p.status !== 'scheduled' && p.status !== 'publishing'), [posts])

  const toggleNet = (id: string) =>
    setNets(prev => (prev.includes(id) ? prev.filter(n => n !== id) : [...prev, id]))

  const reviewOnly=nets.includes('tiktok')||file?.type==='video/webm'
  const closeForm = () => {
    if(busy)return
    setFile(null)
    setShowForm(false)
    setEditingPost(null)
    setMsg('')
  }

  const openCreatePost = (dateKey?: string) => {
    setEditingPost(null)
    setTitle('')
    setCaption('')
    setFile(null)
    setNets(['facebook', 'instagram'])
    setWhen(dateKey ? defaultTimeForDate(dateKey) : '')
    setMsg('')
    setShowForm(true)
  }

  const openEditPost = (post: ScheduledPost) => {
    if(post.id.startsWith('metricool:')){setNotice('Registro externo. Confira a entrega no Metricool.');return}
    if(post.status==='publishing'||post.status==='partial'||post.status==='published'){
      setNotice('Confira o histórico de cada rede. Esta publicação não pode ser reenviada em conjunto.')
      return
    }
    if(post.status==='failed'&&!confirm('Confirme que não houve publicação nas redes antes de reagendar. Continuar?'))return
    setEditingPost(post)
    setTitle(post.title)
    setCaption(post.caption)
    setFile(null)
    setNets(post.networks.filter(n=>n!=='tiktok'))
    setWhen(toDatetimeLocal(post.scheduled_at))
    setMsg('')
    setShowForm(true)
  }

  const saveDraft=async()=>{
    if(busy||!cloud.loaded||(!caption.trim()&&!title.trim()))return
    setBusy(true)
    try{
      const asset=file?{id:uid(),type:file.type,name:file.name,size:file.size}:undefined
      if(file&&asset){
        const {error}=await supabase.storage.from('studio-assets').upload(owner+'/'+asset.id,file,{contentType:file.type})
        if(error)throw Error('Não foi possível salvar o arquivo privado. Verifique formato e tamanho.')
      }
      const {theme,hour}=cloud.w.brand
      const items=(nets.length?nets:['instagram']).map(network=>({id:uid(),network,title:title||'Sem título',caption,theme,when:when||shift(day(new Date()),1)+'T'+(hour||'12:00'),goal:'Atrair',slug:'a-lua',script:caption,media:asset?.id}))
      cloud.change(w=>({...w,assets:asset?[asset,...w.assets]:w.assets,campaigns:[{id:uid(),name:'Manual · '+(title||'Novo post'),theme,items},...w.campaigns]}))
      setShowForm(false);setFile(null);setNotice('Cópia em Rascunhos, uma por canal. Confira a sincronização. A carta inicial é A Lua.')
    }catch(e){setMsg((e as Error).message)}finally{setBusy(false)}
  }
  const savePost = async (e: FormEvent) => {
    e.preventDefault()
    if (!session?.user || !when || nets.length === 0) return
    if(busy||reviewOnly||session.user.id!==owner)return
    if(nets.some(n=>!channels?.includes(n)))return setMsg('Integração não confirmada para este perfil.')
    if(new Date(when).getTime()<=Date.now())return setMsg('Escolha um horário futuro.')
    if(warning(caption))return setMsg(warning(caption))
    if(managed&&allPosts.some(p=>p.id!==editingPost?.id&&['scheduled','publishing','published'].includes(p.status)&&new Date(p.scheduled_at).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})===new Date(when).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})))return setMsg('Já há uma publicação neste dia em São Paulo.')
    if(allPosts.some(p=>p.id!==editingPost?.id&&p.status==='scheduled'&&nets.some(n=>p.networks.includes(n))&&toDatetimeLocal(p.scheduled_at)===when))return setMsg('Já existe um post neste minuto para uma das redes.')
    setBusy(true); setMsg('')
    try {
      let mediaPath = editingPost?.media_path ?? ''
      let mediaType: 'image' | 'video' | 'none' = editingPost?.media_type ?? 'none'
      if (file) {
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        mediaType = file.type.startsWith('video') ? 'video' : 'image'
        mediaPath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const { error: upErr } = await supabase.storage.from('post-media').upload(mediaPath, file, {
          contentType: file.type, upsert: false,
        })
        if (upErr) throw new Error(`Upload: ${upErr.message}`)
      }
      if (nets.includes('instagram') && mediaType === 'none') {
        throw new Error('Instagram exige uma imagem ou vídeo.')
      }
      const payload = {
        title: title.trim(), caption: caption.trim(),
        media_path: mediaPath, media_type: mediaType,
        networks: nets, scheduled_at: new Date(when).toISOString(),
        status: 'scheduled',
      }
      const { error } = editingPost
        ? await supabase.from('scheduled_posts').update(payload).eq('id', editingPost.id).eq('created_by',owner).eq('status',editingPost.status).eq('scheduled_at',editingPost.scheduled_at).eq('caption',editingPost.caption).select('id').single()
        : await supabase.from('scheduled_posts').insert({ ...payload, created_by: session.user.id })
      if (error) throw new Error(error.code==='23505'?'Já existe uma publicação neste horário.':error.message)
      setNotice('Agendamento salvo na fila interna. A entrega ainda não foi confirmada.')
      closeForm()
      setTitle(''); setCaption(''); setFile(null); setWhen('')
      void load()
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const publishNow = async (p: ScheduledPost) => {
    if(p.status!=='scheduled'||!confirm('Enviar agora para as redes selecionadas?'))return
    const {error}=await supabase.from('scheduled_posts').update({scheduled_at:new Date().toISOString()})
      .eq('id',p.id).eq('created_by',owner).eq('status','scheduled').eq('scheduled_at',p.scheduled_at).select('id').single()
    if(error){setNotice('A fila mudou. Atualize antes de tentar novamente.');void load();return}
    setNotice('Envio solicitado. Aguarde o retorno da rede.')
    const result=await supabase.functions.invoke('publish-posts',{body:{source:'manual'}})
    setNotice(result.error?'Sem confirmação. Confira a fila e a rede antes de repetir.':'Fila consultada. Verifique o resultado por rede.')
    void load()
  }
  const removePost = async (p:ScheduledPost) => {
    if(p.status==='publishing'||!confirm('Excluir este registro da plataforma? Isso não remove posts das redes.'))return
    const {error}=await supabase.from('scheduled_posts').delete().eq('id',p.id).eq('created_by',owner).eq('status',p.status).select('id').single()
    if(error)setNotice('Não foi possível excluir o registro.')
    void load()
  }

  const tiktokHelper = async (p: ScheduledPost) => {
    await copyToClipboard(p.caption)
    window.open('https://www.tiktok.com/upload', '_blank')
  }

  const saveSettings = async () => {
    setCfgMsg('')
    if(managed===null)return

    const { error: e2 } = await supabase.from('integration_settings')
      .upsert({ key: 'whatsapp', value: waCfg, updated_at: new Date().toISOString() })
    void refreshChannels()
    setCfgMsg(e2 ? 'Erro ao salvar.' : '✓ Integrações salvas!')
  }


  return (
    <div className="stack">
      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Publicações</div>
            <h2>Central de marketing e crescimento</h2>
            <p className="muted">Revise os destinos antes de agendar. Os horários externos são exibidos para consulta.</p>
          </div>
          {isAdmin && <button className="btn ghost" onClick={() => setShowSettings(true)}>WhatsApp</button>}
          <button className="btn gold" onClick={() => openCreatePost()}>+ Novo post</button>
        </div>
      </section>

      <div className="muted" role="status">{channels===null?'Configuração de envio não confirmada.':channels.length?'Configuração cadastrada para '+channels.join(', ')+'. A entrega depende das permissões da rede.':'Sem integração individual. Você já pode criar e baixar conteúdos.'}</div>
      {loadError&&<div role="alert">{loadError}</div>}
      {notice&&<div role="status">{notice}</div>}
      <Studio cloud={cloud} owner={owner} name={profile?.full_name||''} posts={allPosts} onReview={(draft,art)=>{
        openCreatePost();setTitle(draft.title);setCaption(draft.caption);setWhen(draft.when);setNets([draft.network]);setFile(art)
      }}
      accounts={<>
      <Channels onManaged={managedByServer} owner={owner} channels={channels} refresh={()=>{void refreshChannels();refresh(x=>x+1)}}/>
      <details className="card">
        <summary>Metricool · {external.length} horários externos {snapshotDate&&'· Cópia de '+snapshotDate}</summary>
        {snapshotDate&&<p>Agenda compartilhada com seu perfil, somente para consulta. Confira a entrega de cada publicação no Metricool.</p>}
        {managed===false&&<><button className="btn ghost sm" onClick={()=>{
          try{localStorage.setItem(mirrorKey+':sync',sync?'off':'on')}catch{}
          setSync(!sync);setSyncMsg(sync?'Pausado.':'Consultando agenda…')
        }}>{sync?'Pausar sincronização':'Sincronizar a cada hora'}</button>
        <p role="status">{syncMsg}</p>
        <p>A consulta automática requer acesso à API do Metricool e funciona com esta página aberta. Substitui a cópia local com os próximos 31 dias.</p></>}
        <p>Importação manual, somente leitura. Os horários ajudam a evitar duplicações e não confirmam entrega. Atualize a cópia se a programação mudar.</p>
        <input aria-label="Importar agenda externa" type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void importMirror(file);e.target.value=''}}/>
        {external.length>0&&<button className="btn ghost sm" onClick={()=>{localStorage.setItem(mirrorKey,JSON.stringify({origin:'Metricool',events:[]}));setSnapshotDate('');setExternal([])}}>Ocultar neste navegador</button>}
      </details>
      </>}
      calendar={editDraft=>
      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Calendário editorial</div>
            <h2 style={{ fontSize: 22 }}>Agendamentos {upcoming.length > 0 ? `(${upcoming.length} próximos)` : ''}</h2>
          </div>
        </div>
        <SocialCalendar
          campaigns={cloud.w.campaigns.filter(c=>!c.trash&&!c.archived)}
          onDraft={editDraft}
          posts={allPosts}
          mediaUrl={mediaUrl}
          statusLabel={statusLabel}
          onCreateOnDate={openCreatePost}
          onEditPost={openEditPost}
          onMove={(p,date)=>{if(p.status==='scheduled'&&!p.id.startsWith('metricool:')){openEditPost(p);setWhen(date+toDatetimeLocal(p.scheduled_at).slice(10))}}}
          onDuplicate={p=>{openCreatePost();setTitle(p.title);setCaption(p.caption);setNets(p.networks.filter(n=>n!=='tiktok'));setMsg('Cópia de texto. Escolha uma nova data e anexe a mídia.')}}
          onPublishNow={publishNow}
          onRemove={removePost}
          onTiktok={tiktokHelper}
        />
      </section>

      }
      history={
      <section className="card stack">
        <div className="kicker">Histórico ({history.length})</div>
        {history.map(p => (
          <div
            key={p.id}
            className="pos-chip editable"
            style={{ alignItems: 'flex-start' }}
            role="button"
            tabIndex={0}
            onClick={() => openEditPost(p)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                openEditPost(p)
              }
            }}
          >
            {p.media_path && p.media_type === 'image' && <img src={mediaUrl(p.media_path)} alt="" style={{ width: 54, borderRadius: 6 }} />}
            <div style={{ flex: 1 }}>
              <strong>{p.title || p.caption.slice(0, 60) || 'Post'}</strong>
              <div className="muted" style={{ fontSize: 12 }}>{new Date(p.scheduled_at).toLocaleString('pt-BR')}</div>
              <div style={{ marginTop: 4, display: 'flex', gap: 5, alignItems: 'center' }}>
                {p.networks.map(n => <NetPill key={n} net={n} />)}
              </div>
              {Object.entries(p.results??{}).filter(([,v])=>String(v).startsWith('ok:')).map(([n,v])=><small key={n}>{n} · retorno {String(v).slice(3)} </small>)}
              {Object.entries(p.results ?? {}).filter(([, v]) => String(v).startsWith('erro')).map(([k, v]) => (
                <div key={k} className="muted" style={{ fontSize: 11.5, color: 'var(--vermelho)' }}>{k}: {String(v)}</div>
              ))}
            </div>
            <span className={`badge ${statusLabel[p.status].cls}`}>{p.results?.tiktok==='lembrete'&&p.networks.length===1?'Lembrete manual':statusLabel[p.status].txt}</span>
            {p.networks.includes('tiktok') && (
              <button className="btn ghost sm" onClick={e => { e.stopPropagation(); tiktokHelper(p) }}>🎵 Postar no TikTok</button>
            )}
            <button className="btn danger sm" onClick={e => { e.stopPropagation(); removePost(p) }}>🗑</button>
          </div>
        ))}
        {history.length === 0 && <p className="muted">Nenhum post publicado ainda.</p>}
      </section>

      }/>
      {/* ---------- novo post ---------- */}
      {showForm && (
        <div className="modal-back">
          <form className="card modal stack" onClick={e => e.stopPropagation()} onSubmit={savePost}>
            <div className="session-row">
              <div className="grow">
                <div className="kicker">{editingPost ? 'Editar agendamento' : 'Agendar'}</div>
                <h2>{editingPost ? 'Editar post' : file?.type.startsWith('video/')?'Revisar vídeo':'Novo post'}</h2>
              </div>
              <button type="button" className="btn ghost sm" onClick={closeForm}>Fechar</button>
            </div>
            <label className="field">Título interno (organização)
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Carta da semana — O Sol" />
            </label>
            <label className="field">Legenda (com hashtags)
              <textarea rows={5} required value={caption} onChange={e => setCaption(e.target.value)}
                placeholder={'Texto do post…\n\n#tarot #tarologo #espiritualidade'} />
            </label>
            <label className="field">Imagem ou vídeo
              <input type="file" accept="image/*,video/mp4,video/quicktime" onChange={e => setFile(e.target.files?.[0] ?? null)} />
            </label>
            {preview&&file?.type.startsWith('video/')&&<video key={preview} src={preview} controls playsInline style={{width:'100%',maxHeight:320}}/>}
            {file&&<small>{file.name} · {file.type} · {Math.ceil(file.size/1024)} KB</small>}
            {preview&&file?.type.startsWith('image/')&&<img src={preview} alt="Imagem selecionada" style={{width:110}}/>}
            {editingPost?.media_path && !file && (
              <div className="media-preview">
                {editingPost.media_type === 'video'
                  ? <video src={mediaUrl(editingPost.media_path)} muted />
                  : <img src={mediaUrl(editingPost.media_path)} alt="" />}
                <div>
                  <strong>Mídia atual mantida</strong>
                  <div className="muted" style={{ fontSize: 12 }}>Selecione outro arquivo apenas se quiser substituir.</div>
                </div>
              </div>
            )}
            <div className="field">
              <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--teal-900)' }}>Redes</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {NETWORKS.filter(n=>n.auto||nets.includes(n.id)).map(n => (
                  <button key={n.id} type="button"
                    className={`btn sm ${nets.includes(n.id) ? 'gold' : 'ghost'}`}
                    onClick={() => toggleNet(n.id)}>
                    {n.icon} {n.label}{!n.auto && ' (revisão)'}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">Data e hora da publicação
              <input type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} />
            </label>
            {!editingPost&&<button type="button" className="btn ghost" disabled={!cloud.loaded||busy||(!title.trim()&&!caption.trim())} onClick={saveDraft}>Guardar cópia em Rascunhos</button>}
            {reviewOnly&&<p>Revisão local. Para TikTok, use o fluxo próprio de vídeo. Para agendar em outras redes use MP4.</p>}
            {preview&&file&&<a href={preview} download={file.name}>Baixar arquivo revisado</a>}
            {file&&!reviewOnly&&<small>Ao agendar, a mídia será copiada para uma URL pública de distribuição. A biblioteca permanece privada.</small>}
            {!reviewOnly&&nets.some(n=>!channels?.includes(n))&&<p role="alert">Configure as redes selecionadas neste perfil antes de agendar.</p>}
            {msg && <div className="alert err">{msg}</div>}
            <div><button className="btn gold" disabled={reviewOnly || busy || !when || nets.length === 0 || nets.some(n=>!channels?.includes(n))}>{busy ? 'Salvando…' : editingPost ? 'Salvar alterações' : 'Agendar post'}</button></div>
            <p className="muted" style={{ fontSize: 12 }}>O agendamento entra na fila interna. Confira a confirmação no histórico.</p>
          </form>
        </div>
      )}

      {/* ---------- integrações (admin) ---------- */}
      {showSettings && isAdmin && (
        <div className="modal-back" onClick={() => setShowSettings(false)}>
          <div className="card modal stack" onClick={e => e.stopPropagation()}>
            <div className="session-row">
              <div className="grow"><div className="kicker">Admin</div><h2>Integrações</h2></div>
              <button className="btn ghost sm" onClick={() => setShowSettings(false)}>Fechar</button>
            </div>


            <h3 className="font-title">WhatsApp Business (Cloud API)</h3>
            <div className="grid cols-2">
              <label className="field">Phone Number ID
                <input value={waCfg.phone_number_id} onChange={e => setWaCfg({ ...waCfg, phone_number_id: e.target.value })} />
              </label>
              <label className="field">Access Token
                <input type="password" value={waCfg.access_token} onChange={e => setWaCfg({ ...waCfg, access_token: e.target.value })} />
              </label>
            </div>

            {cfgMsg && <div className={`alert ${cfgMsg.startsWith('✓') ? 'ok' : 'err'}`}>{cfgMsg}</div>}
            <div><button className="btn gold" onClick={saveSettings}>Salvar WhatsApp</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
