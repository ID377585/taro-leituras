import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, cardImageUrl } from '../lib/supabase'
import { reflectionTopics, approvedReflection } from '../services/readingText'
import type { CardRow } from '../types'

export default function CardsAdminPage() {
  const [cards, setCards] = useState<CardRow[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<CardRow | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const opener=useRef<HTMLElement|null>(null)
  const saving=useRef(false)
  const savedTimer=useRef<number|undefined>(undefined)
  const open=!!sel
  useEffect(()=>{if(!open)return;const el=dialog.current;if(!el)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';el.showModal();return()=>{el.close();document.body.style.overflow=old;opener.current?.focus()}},[open])
  useEffect(()=>()=>window.clearTimeout(savedTimer.current),[])
  const close=()=>{if(saving.current)return;window.clearTimeout(savedTimer.current);setSel(null);setSaved(false);setSaveError('')}
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    supabase.from('cards').select('*').order('id').then(({ data }) => setCards((data as CardRow[]) ?? []))
  }, [])

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    return t ? cards.filter(c => c.name.toLowerCase().includes(t) || (c.suit ?? '').includes(t)) : cards
  }, [cards, q])

  const save = async () => {
    if (!sel || saving.current) return
    saving.current=true;setBusy(true);setSaved(false);setSaveError('')
    try {
    const { data, error } = await supabase.from('cards').update({
      light_short: sel.light_short, light_long: sel.light_long,
      shadow_short: sel.shadow_short, shadow_long: sel.shadow_long,
      area_career: sel.area_career, area_love: sel.area_love, area_spiritual: sel.area_spiritual,
      script_text: sel.script_text, keywords: sel.keywords,
      extra: { ...sel.extra, reflection_topic: approvedReflection(sel.extra)?.[0] ?? null },
      updated_at: new Date().toISOString(),
    }).eq('id', sel.id).select('*').single()
    if (!error && data) {
      setCards(prev => prev.map(c => (c.id === sel.id ? data as CardRow : c)))
      setSel(data as CardRow)
      setSaved(true);window.clearTimeout(savedTimer.current);savedTimer.current=window.setTimeout(()=>setSaved(false),2000)
    } else { setSaveError('Não foi possível salvar a carta.') }
    } catch {setSaveError('Não foi possível salvar a carta. Confira a conexão.')} finally {saving.current=false;setBusy(false)}
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Baralho</div>
            <h2>Catálogo — 78 cartas</h2>
            <p className="muted">Clique numa carta para ajustar o catálogo e escolher uma reflexão complementar da biblioteca revisada.</p>
          </div>
          <Link className="btn gold" to="/treinar-cartas">🎯 Treinar reconhecimento</Link>
        </div>
        <input placeholder="Buscar carta…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="cards-grid">
          {filtered.map(c => (
            <button type="button" key={c.id} className={`card-cell ${sel?.id === c.id ? 'sel' : ''}`} onClick={e=>{opener.current=e.currentTarget;setSaved(false);setSaveError('');setSel({...c})}} aria-label={"Abrir carta "+c.name}>
              <img className="card-thumb" src={cardImageUrl(c)} alt={c.name} loading="lazy" />
              <div className="nm">{c.name}</div>
              <div className="muted" style={{ fontSize: 11 }}>{c.arcana === 'maior' ? 'MAIOR' : c.suit?.toUpperCase()}</div>
            </button>
          ))}
        </div>
      </section>

      {sel && (
        <dialog ref={dialog} className="card card-editor-dialog" aria-labelledby="card-editor-title" onCancel={e=>{e.preventDefault();close()}}>
            <header className="session-row card-editor-header">
              <img src={cardImageUrl(sel)} alt="" style={{ width: 64, borderRadius: 8 }} />
              <div className="grow">
                <div className="kicker">{sel.arcana === 'maior' ? 'Arcano Maior' : `Arcano Menor • ${sel.suit}`}</div>
                <h2 id="card-editor-title">{sel.name}</h2>
              </div>
              <button type="button" className="btn ghost sm" disabled={busy} onClick={close}>Fechar</button>
            </header>
            <div className="card-editor-body">
            <fieldset disabled={busy} className="stack" style={{border:0,padding:0,margin:0,minWidth:0}}>
            <h3>Significados da carta</h3>
            <div className="grid cols-2">
              <label className="field">Em luz (curto)
                <input value={sel.light_short} onChange={e => setSel({ ...sel, light_short: e.target.value })} />
              </label>
              <label className="field">Em sombra (curto)
                <input value={sel.shadow_short} onChange={e => setSel({ ...sel, shadow_short: e.target.value })} />
              </label>
            </div>
            <label className="field">Texto em luz (longo)
              <textarea rows={6} value={sel.light_long} onChange={e => setSel({ ...sel, light_long: e.target.value })} />
            </label>
            <label className="field">Texto invertido (longo)
              <textarea rows={6} value={sel.shadow_long} onChange={e => setSel({ ...sel, shadow_long: e.target.value })} />
            </label>
            <h3>Áreas da vida</h3>
            <div className="grid cols-3 card-editor-areas">
              <label className="field">Carreira
                <textarea rows={5} value={sel.area_career} onChange={e => setSel({ ...sel, area_career: e.target.value })} />
              </label>
              <label className="field">Amor
                <textarea rows={5} value={sel.area_love} onChange={e => setSel({ ...sel, area_love: e.target.value })} />
              </label>
              <label className="field">Espiritual
                <textarea rows={5} value={sel.area_spiritual} onChange={e => setSel({ ...sel, area_spiritual: e.target.value })} />
              </label>
            </div>
            <h3>Reflexões e palavras-chave</h3>
            <label className="field">Biblioteca — reflexão complementar
              <select value={approvedReflection(sel.extra)?.[0] ?? ''} onChange={e => setSel({ ...sel, extra: { ...sel.extra, reflection_topic: e.target.value || null } })}>
                <option value="">Somente roteiro padrão</option>
                {reflectionTopics.map(([label]) => <option key={label} value={label}>{label}</option>)}
              </select>
            </label>
            {approvedReflection(sel.extra) && <p className="muted">{approvedReflection(sel.extra)?.[1]}</p>}
            <p className="muted">O roteiro automático utiliza perguntas revisadas, sem afirmações sobre terceiros ou promessas de resultados.</p>
            <label className="field">Palavras-chave (separadas por vírgula)
              <input value={sel.keywords.join(', ')} onChange={e => setSel({ ...sel, keywords: e.target.value.split(',').map(k => k.trim()).filter(Boolean) })} />
            </label>
            </fieldset>
            </div>
            <footer className="card-editor-footer">
              {saveError&&<div role="alert" className="alert err">{saveError}</div>}
              <div className="card-editor-actions"><button type="button" className="btn gold" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':saved?'✓ Salvo!':'Salvar carta'}</button><button type="button" className="btn ghost" disabled={busy} onClick={close}>Fechar</button></div>
              {saved&&<small role="status">Alterações salvas.</small>}
            </footer>
        </dialog>
      )}
    </div>
  )
}
