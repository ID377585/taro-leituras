import {calendarFile,simplify} from '../marketing/organize'
import type {Campaign} from '../marketing/workspace'
import { useMemo, useState } from 'react'
import type { ScheduledPost } from '../types'

/* ---------- Ícones oficiais das redes (SVG) ---------- */
const PATHS: Record<string, { d: string; color: string; label: string }> = {
  facebook: {
    color: '#1877F2', label: 'Facebook',
    d: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
  },
  instagram: {
    color: '#E1306C', label: 'Instagram',
    d: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z',
  },
  tiktok: {
    color: '#111111', label: 'TikTok',
    d: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  },
}

export function NetIcon({ net, size = 14 }: { net: string; size?: number }) {
  const p = PATHS[net]
  if (!p) return null
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-label={p.label}>
      <path d={p.d} fill="currentColor" />
    </svg>
  )
}

export function NetPill({ net }: { net: string }) {
  const p = PATHS[net]
  if (!p) return null
  return (
    <span className="net-pill" style={{ background: p.color }} title={p.label}>
      <NetIcon net={net} />
    </span>
  )
}

/* ---------- Calendário ---------- */
const DOW = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

interface Props {
  posts: ScheduledPost[]
  mediaUrl: (path: string) => string
  statusLabel: Record<string, { txt: string; cls: string }>
  onCreateOnDate: (date: string) => void
  campaigns:Campaign[]
  onDraft:(cid:string,id:string,date?:string)=>void
  onMove:(p:ScheduledPost,date:string)=>void
  onDuplicate:(p:ScheduledPost)=>void
  onEditPost: (p: ScheduledPost) => void
  onPublishNow: (p: ScheduledPost) => void
  onRemove: (p: ScheduledPost) => void
  onTiktok: (p: ScheduledPost) => void
}

export default function SocialCalendar({
  posts,
  mediaUrl,
  statusLabel,
  onCreateOnDate,
  onEditPost,onMove,onDuplicate,campaigns,onDraft,
  onPublishNow,
  onRemove,
  onTiktok,
}: Props) {
  const today = new Date()
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState<string>(dayKey(today))
  const [netFilter, setNetFilter] = useState<string>('all')

  const [view,mode]=useState('Mês')
  const [state,filter]=useState('')
  const [format,media]=useState('')
  const [query,search]=useState('')
  const [campaign,choose]=useState('')
  const draftRows:ScheduledPost[]=campaigns.flatMap(c=>c.items.filter(d=>!d.trash).map(d=>({
    id:'local:'+c.id+':'+d.id,created_by:'',title:d.title,caption:d.caption,scheduled_at:d.when,
    media_path:'',media_type:'none' as const,networks:[d.network],status:'draft' as const,results:{},created_at:''
  })))
  const pool=[...posts,...draftRows].filter(p=>!campaign||p.id.startsWith('local:'+campaign+':'))
  const edit=(p:ScheduledPost)=>p.id.startsWith('local:')?onDraft(p.id.split(':')[1],p.id.split(':')[2]):onEditPost(p)
  const filtered = useMemo(
    () => (netFilter === 'all' ? pool : pool.filter(p => p.networks.includes(netFilter))).filter(p=>(!state||p.status===state)&&(!format||p.media_type===format)&&simplify(p.title+" "+p.caption).includes(simplify(query))),
    [pool, netFilter,state,format,query],
  )

  const byDay = useMemo(() => {
    const map = new Map<string, ScheduledPost[]>()
    for (const p of filtered) {
      const k = dayKey(new Date(p.scheduled_at))
      map.set(k, [...(map.get(k) ?? []), p])
    }
    map.forEach(list => list.sort((a, b) => Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at)))
    return map
  }, [filtered])

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const start = new Date(first)
    start.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [month])

  const monthName = month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const selPosts = byDay.get(selected) ?? []
  const selDate = new Date(`${selected}T12:00:00`)

  const week=Array.from({length:7},(_,i)=>{
    const d=new Date(selDate)
    d.setDate(d.getDate()-d.getDay()+i)
    return d
  })
  const period=view==='Semana'?week.map(dayKey):view==='Dia'?[selected]:
    Array.from(byDay.keys()).filter(k=>k.slice(0,7)===dayKey(month).slice(0,7)).sort()
  const visible=period.flatMap(k=>byDay.get(k)||[])
  function exportCalendar(){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([calendarFile(visible,statusLabel)],{type:'text/calendar;charset=utf-8'}))
    a.download='editorial-'+selected+'.ics'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  function navigate(n:number){
    const date=new Date(selDate)
    if(view==='Semana'||view==='Dia')date.setDate(date.getDate()+n*(view==='Semana'?7:1))
    else date.setFullYear(month.getFullYear(),month.getMonth()+n,1)
    setMonth(new Date(date.getFullYear(),date.getMonth(),1));setSelected(dayKey(date))
  }
  const chipColor = (p: ScheduledPost) => {
    if (p.id.startsWith('local:')) return '#75668a'
    if (p.status === 'failed') return 'var(--vermelho)'
    const first = p.networks.find(n => PATHS[n])
    return first ? PATHS[first].color : 'var(--teal-700)'
  }

  const handleDayKey = (k: string) => {
    setSelected(k)
    const date=new Date(k+"T12:00");setMonth(new Date(date.getFullYear(),date.getMonth(),1))
  }

  return (
    <div className="stack">
      <div className="mk-row">{['Mês','Semana','Dia','Lista'].map(v=><button key={v} className={'btn sm '+(v===view?'':'ghost')} aria-pressed={v===view} onClick={()=>mode(v)}>{v}</button>)}
        <select aria-label="Rascunhos por campanha" value={campaign} onChange={e=>choose(e.target.value)}><option value="">Fila e rascunhos</option>{campaigns.map(c=><option key={c.id} value={c.id}>Rascunhos · {c.name}</option>)}</select>
        <select aria-label="Situação" value={state} onChange={e=>filter(e.target.value)}><option value="">Todas as situações</option>{Object.entries(statusLabel).map(([k,s])=><option key={k} value={k}>{s.txt}</option>)}</select>
        <select aria-label="Tipo de mídia" value={format} onChange={e=>media(e.target.value)}><option value="">Qualquer mídia</option><option value="image">Imagem</option><option value="video">Vídeo</option><option value="none">Texto</option></select>
        <input type="search" placeholder="Buscar publicação" value={query} onChange={e=>search(e.target.value)}/>
      </div>
      <div className="mk-row">
        <label className="field">Ir para a data<input type="date" value={selected} onChange={e=>{if(e.target.value)handleDayKey(e.target.value)}}/></label>
        <button className="btn sm ghost" onClick={()=>{search('');filter('');media('');choose('');setNetFilter('all')}}>Limpar filtros</button>
        <button className="btn sm" disabled={!visible.length} onClick={exportCalendar}>Exportar agenda (.ics)</button>
        <small>{visible.length} no período · {visible.filter(p=>p.status==='draft').length} rascunhos · {visible.filter(p=>p.status==='scheduled'&&!p.id.startsWith('metricool:')).length} agendados na fila. A exportação segue os filtros e não publica nada.</small>
      </div>
      <div className="cal-head">
        <button className="cal-nav" aria-label="Anterior" onClick={()=>navigate(-1)}>‹</button>
        <h3 className="font-title">{monthName}</h3>
        <button className="cal-nav" aria-label="Seguinte" onClick={()=>navigate(1)}>›</button>
        <button className="btn ghost sm" onClick={() => { setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelected(dayKey(today)) }}>Hoje</button>
        <div className="cal-filters">
          <button className={netFilter === 'all' ? 'on' : ''} onClick={() => setNetFilter('all')}>Todas</button>
          {Object.entries(PATHS).map(([net, p]) => (
            <button key={net} className={netFilter === net ? 'on' : ''} onClick={() => setNetFilter(net)}>
              <span style={{ color: p.color, display: 'inline-flex' }}><NetIcon net={net} size={13} /></span>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cal-shell" style={view==='Dia'?{gridTemplateColumns:'1fr'}:undefined}>
        {view==='Lista'&&<div className="mk-list">
          {Array.from(byDay.keys()).sort().filter(k=>k.slice(0,7)===dayKey(month).slice(0,7)).map(k=>byDay.get(k)!.map(p=><button key={p.id} aria-pressed={selected===k} onClick={()=>handleDayKey(k)}>{k.split('-').reverse().join('/')} · {new Date(p.scheduled_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})} · {p.title||p.caption.slice(0,32)} · {statusLabel[p.status]?.txt}</button>))}
          {!Array.from(byDay.keys()).some(k=>k.slice(0,7)===dayKey(month).slice(0,7))&&<p>Sem registros neste mês.</p>}
        </div>}
        {(view==='Mês'||view==='Semana')&&<div>
          <small>Rascunhos em roxo não estão na fila. Arraste para mover. Agendamentos exigem confirmação.</small>
          <div className="cal-grid" style={{ marginBottom: 4 }}>
            {DOW.map(d => <div key={d} className="cal-dow">{d}</div>)}
          </div>
          <div className="cal-grid">
            {(view==='Semana'?week:cells).map(d => {
              const k = dayKey(d)
              const list = byDay.get(k) ?? []
              const out = d.getMonth() !== month.getMonth()
              const isToday = k === dayKey(today)
              return (
                <div
                  key={k}
                  onDragOver={e=>e.preventDefault()}
                  onDrop={e=>{e.preventDefault();const post=filtered.find(p=>p.id===e.dataTransfer.getData('text/x-agendamento'));if(post?.id.startsWith('local:'))onDraft(post.id.split(':')[1],post.id.split(':')[2],k);else if(post)onMove(post,k)}}
                  className={`cal-day ${out ? 'out' : ''} ${isToday ? 'today' : ''} ${selected === k ? 'sel' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleDayKey(k)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      handleDayKey(k)
                    }
                  }}
                >
                  <span className="dnum">{d.getDate()}</span>
                  {list.slice(0, 3).map(p => (
                    <span
                      key={p.id}
                      draggable={p.id.startsWith('local:')||p.status==='scheduled'&&!p.id.startsWith('metricool:')}
                      onDragStart={e=>e.dataTransfer.setData('text/x-agendamento',p.id)}
                      className={`cal-chip ${p.status}`}
                      style={{ background: chipColor(p) }}
                      title={`${p.title || p.caption.slice(0, 40)} — ${new Date(p.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
                      role="button"
                      tabIndex={0}
                      onClick={e => { e.stopPropagation(); edit(p) }}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          e.stopPropagation()
                          edit(p)
                        }
                      }}
                    >
                      {p.networks.filter(n => PATHS[n]).map(n => <NetIcon key={n} net={n} size={10} />)}
                      <span className="t">{new Date(p.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} {p.title || p.caption.slice(0, 18)}</span>
                    </span>
                  ))}
                  {list.length > 3 && <span className="cal-more">+{list.length - 3} mais</span>}
                </div>
              )
            })}
          </div>
        </div>}

        {/* ---------- painel do dia ---------- */}
        <aside className="card day-panel" style={{ padding: 16 }}>
          <div>
            <div className="kicker">Programação</div>
            <h3 className="font-title" style={{ fontSize: 20, textTransform: 'capitalize' }}>
              {selDate.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
            </h3>
          </div>
          <button className="btn gold sm" onClick={() => onCreateOnDate(selected)}>+ Novo post neste dia</button>
          {selPosts.length === 0 && <p className="muted">Nenhuma publicação neste dia.</p>}
          {selPosts.map(p => p.id.startsWith('local:')?<button key={p.id} className="btn ghost sm" onClick={()=>edit(p)}>Rascunho · {p.scheduled_at.slice(11,16)} · {p.title}</button>:p.id.startsWith('metricool:') ? (
            <div className="day-post" key={p.id}>
              <strong>{p.title}</strong>
              <div>{p.networks[0]} · {new Date(p.scheduled_at).toLocaleTimeString('pt-BR')} · Externo, sem confirmação</div>
            </div>
          ) : (
            <div
              key={p.id}
              className="day-post editable"
              role="button"
              tabIndex={0}
              onClick={() => onEditPost(p)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onEditPost(p)
                }
              }}
            >
              <div className="top">
                {p.media_path && (
                  p.media_type === 'video'
                    ? <video className="thumb" src={mediaUrl(p.media_path)} muted />
                    : <img className="thumb" src={mediaUrl(p.media_path)} alt="" />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.title || p.caption.slice(0, 48) || 'Post'}
                  </strong>
                  <div className="stamp">🗓 {new Date(p.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                  <div className="nets" style={{ marginTop: 5 }}>
                    {p.networks.filter(n => PATHS[n]).map(n => <NetPill key={n} net={n} />)}
                  </div>
                </div>
                <span className={`badge ${statusLabel[p.status]?.cls ?? 'off'}`}>{p.results?.tiktok==='lembrete'&&p.networks.length===1?'Manual':statusLabel[p.status]?.txt ?? p.status}</span>
              </div>
              {p.status === 'published' && p.networks.some(n=>n!=='tiktok') && <div className="ok-line">✓ Postado com sucesso</div>}
              {Object.entries(p.results ?? {}).filter(([, v]) => String(v).startsWith('erro')).map(([k2, v]) => (
                <div key={k2} className="err-line">{k2}: {String(v)}</div>
              ))}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm ghost" onClick={e=>{e.stopPropagation();onDuplicate(p)}}>Duplicar texto</button>
                {p.status === 'scheduled' && (
                  <button className="btn sm" onClick={e => { e.stopPropagation(); onPublishNow(p) }}>Publicar agora</button>
                )}
                {p.networks.includes('tiktok') && (
                  <button className="btn ghost sm" onClick={e => { e.stopPropagation(); onTiktok(p) }}>Postar no TikTok</button>
                )}
                <button className="btn danger sm" onClick={e => { e.stopPropagation(); onRemove(p) }}>🗑</button>
              </div>
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}
