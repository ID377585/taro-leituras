import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase, SUPABASE_URL } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { copyToClipboard } from '../services/report'
import SocialCalendar, { NetPill } from '../components/SocialCalendar'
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
  const { session, profile } = useAuth()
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
  const [metaCfg, setMetaCfg] = useState({ page_id: '', page_token: '', ig_user_id: '' })
  const [waCfg, setWaCfg] = useState({ phone_number_id: '', access_token: '' })
  const [cfgMsg, setCfgMsg] = useState('')

  const load = () => supabase.from('scheduled_posts').select('*').order('scheduled_at', { ascending: false }).limit(100)
    .then(({ data }) => setPosts((data as ScheduledPost[]) ?? []))
  useEffect(() => { void load() }, [])

  useEffect(() => {
    if (!isAdmin || !showSettings) return
    supabase.from('integration_settings').select('*').then(({ data }) => {
      for (const row of (data as any[]) ?? []) {
        if (row.key === 'meta') setMetaCfg({ page_id: '', page_token: '', ig_user_id: '', ...row.value })
        if (row.key === 'whatsapp') setWaCfg({ phone_number_id: '', access_token: '', ...row.value })
      }
    })
  }, [isAdmin, showSettings])

  const upcoming = useMemo(() => posts.filter(p => p.status === 'scheduled' || p.status === 'publishing'), [posts])
  const history = useMemo(() => posts.filter(p => p.status !== 'scheduled' && p.status !== 'publishing'), [posts])

  const toggleNet = (id: string) =>
    setNets(prev => (prev.includes(id) ? prev.filter(n => n !== id) : [...prev, id]))

  const closeForm = () => {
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
    setEditingPost(post)
    setTitle(post.title)
    setCaption(post.caption)
    setFile(null)
    setNets(post.networks)
    setWhen(toDatetimeLocal(post.scheduled_at))
    setMsg('')
    setShowForm(true)
  }

  const savePost = async (e: FormEvent) => {
    e.preventDefault()
    if (!session?.user || !when || nets.length === 0) return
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
        status: editingPost?.status === 'published' ? 'published' : 'scheduled',
      }
      const { error } = editingPost
        ? await supabase.from('scheduled_posts').update(payload).eq('id', editingPost.id)
        : await supabase.from('scheduled_posts').insert({ ...payload, created_by: session.user.id })
      if (error) throw new Error(error.message)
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
    await supabase.from('scheduled_posts').update({ scheduled_at: new Date().toISOString() }).eq('id', p.id)
    // dispara imediatamente a função de publicação
    const { data: { session: sess } } = await supabase.auth.getSession()
    await fetch(`${SUPABASE_URL}/functions/v1/publish-posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.access_token}` },
      body: JSON.stringify({ source: 'manual' }),
    }).catch(() => {})
    setTimeout(() => void load(), 4000)
    void load()
  }

  const removePost = async (p: ScheduledPost) => {
    if (!window.confirm(`Excluir o post "${p.title || p.caption.slice(0, 40)}"?`)) return
    await supabase.from('scheduled_posts').delete().eq('id', p.id)
    void load()
  }

  const tiktokHelper = async (p: ScheduledPost) => {
    await copyToClipboard(p.caption)
    window.open('https://www.tiktok.com/upload', '_blank')
  }

  const saveSettings = async () => {
    setCfgMsg('')
    const { error: e1 } = await supabase.from('integration_settings')
      .upsert({ key: 'meta', value: metaCfg, updated_at: new Date().toISOString() })
    const { error: e2 } = await supabase.from('integration_settings')
      .upsert({ key: 'whatsapp', value: waCfg, updated_at: new Date().toISOString() })
    setCfgMsg(e1 || e2 ? 'Erro ao salvar.' : '✓ Integrações salvas!')
  }


  return (
    <div className="stack">
      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Marketing</div>
            <h2>Agendar publicações</h2>
            <p className="muted">
              Programe posts com data e hora. Facebook e Instagram publicam <strong>automaticamente</strong> pela API oficial da Meta.
              TikTok gera a legenda pronta + link direto para postar em 2 cliques (a API deles só libera publicação automática após auditoria do app).
            </p>
          </div>
          {isAdmin && <button className="btn ghost" onClick={() => setShowSettings(true)}>⚙️ Integrações</button>}
          <button className="btn gold" onClick={() => openCreatePost()}>+ Novo post</button>
        </div>
      </section>

      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Calendário editorial</div>
            <h2 style={{ fontSize: 22 }}>Agendamentos {upcoming.length > 0 ? `(${upcoming.length} próximos)` : ''}</h2>
          </div>
        </div>
        <SocialCalendar
          posts={posts}
          mediaUrl={mediaUrl}
          statusLabel={statusLabel}
          onCreateOnDate={openCreatePost}
          onEditPost={openEditPost}
          onPublishNow={publishNow}
          onRemove={removePost}
          onTiktok={tiktokHelper}
        />
      </section>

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
              {Object.entries(p.results ?? {}).filter(([, v]) => String(v).startsWith('erro')).map(([k, v]) => (
                <div key={k} className="muted" style={{ fontSize: 11.5, color: 'var(--vermelho)' }}>{k}: {String(v)}</div>
              ))}
            </div>
            <span className={`badge ${statusLabel[p.status].cls}`}>{statusLabel[p.status].txt}</span>
            {p.networks.includes('tiktok') && (
              <button className="btn ghost sm" onClick={e => { e.stopPropagation(); tiktokHelper(p) }}>🎵 Postar no TikTok</button>
            )}
            <button className="btn danger sm" onClick={e => { e.stopPropagation(); removePost(p) }}>🗑</button>
          </div>
        ))}
        {history.length === 0 && <p className="muted">Nenhum post publicado ainda.</p>}
      </section>

      {/* ---------- novo post ---------- */}
      {showForm && (
        <div className="modal-back" onClick={closeForm}>
          <form className="card modal stack" onClick={e => e.stopPropagation()} onSubmit={savePost}>
            <div className="session-row">
              <div className="grow">
                <div className="kicker">{editingPost ? 'Editar agendamento' : 'Agendar'}</div>
                <h2>{editingPost ? 'Editar post' : 'Novo post'}</h2>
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
                {NETWORKS.map(n => (
                  <button key={n.id} type="button"
                    className={`btn sm ${nets.includes(n.id) ? 'gold' : 'ghost'}`}
                    onClick={() => toggleNet(n.id)}>
                    {n.icon} {n.label}{!n.auto && ' (lembrete)'}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">Data e hora da publicação
              <input type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} />
            </label>
            {msg && <div className="alert err">{msg}</div>}
            <div><button className="btn gold" disabled={busy || !when || nets.length === 0}>{busy ? 'Salvando…' : editingPost ? 'Salvar alterações' : 'Agendar post'}</button></div>
            <p className="muted" style={{ fontSize: 12 }}>O robô publica em até 5 minutos após o horário marcado. Use "Publicar agora" para disparar na hora.</p>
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

            <div className="alert info" style={{ fontSize: 13 }}>
              <strong>Como obter as credenciais da Meta (FB + Instagram + WhatsApp):</strong><br />
              1. Crie um app em developers.facebook.com (tipo Business).<br />
              2. Em "Ferramentas &gt; Explorador da Graph API", gere um token da sua Página com as permissões
              <em> pages_manage_posts, pages_read_engagement, instagram_basic, instagram_content_publish</em> e troque por um token de longa duração.<br />
              3. Page ID: na sua Página &gt; Sobre. IG User ID: conta profissional do Instagram vinculada à Página.<br />
              4. WhatsApp: no mesmo app, produto "WhatsApp" &gt; API Setup traz o <em>Phone number ID</em> e o token.
            </div>

            <h3 className="font-title">Meta (Facebook + Instagram)</h3>
            <div className="grid cols-2">
              <label className="field">Page ID
                <input value={metaCfg.page_id} onChange={e => setMetaCfg({ ...metaCfg, page_id: e.target.value })} />
              </label>
              <label className="field">Instagram User ID
                <input value={metaCfg.ig_user_id} onChange={e => setMetaCfg({ ...metaCfg, ig_user_id: e.target.value })} />
              </label>
            </div>
            <label className="field">Token de acesso da Página (longa duração)
              <input type="password" value={metaCfg.page_token} onChange={e => setMetaCfg({ ...metaCfg, page_token: e.target.value })} />
            </label>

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
            <div><button className="btn gold" onClick={saveSettings}>Salvar integrações</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
