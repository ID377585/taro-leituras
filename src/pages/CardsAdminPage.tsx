import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, cardImageUrl } from '../lib/supabase'
import { reflectionTopics, approvedReflection } from '../services/readingText'
import type { CardRow } from '../types'

export default function CardsAdminPage() {
  const [cards, setCards] = useState<CardRow[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<CardRow | null>(null)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    supabase.from('cards').select('*').order('id').then(({ data }) => setCards((data as CardRow[]) ?? []))
  }, [])

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    return t ? cards.filter(c => c.name.toLowerCase().includes(t) || (c.suit ?? '').includes(t)) : cards
  }, [cards, q])

  const save = async () => {
    if (!sel) return
    setSaveError('')
    const { error } = await supabase.from('cards').update({
      light_short: sel.light_short, light_long: sel.light_long,
      shadow_short: sel.shadow_short, shadow_long: sel.shadow_long,
      area_career: sel.area_career, area_love: sel.area_love, area_spiritual: sel.area_spiritual,
      script_text: sel.script_text, keywords: sel.keywords,
      extra: { ...sel.extra, reflection_topic: approvedReflection(sel.extra)?.[0] ?? null },
      updated_at: new Date().toISOString(),
    }).eq('id', sel.id)
    if (!error) {
      setCards(prev => prev.map(c => (c.id === sel.id ? sel : c)))
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } else { setSaveError('Não foi possível salvar a carta.') }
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
            <div key={c.id} className={`card-cell ${sel?.id === c.id ? 'sel' : ''}`} onClick={() => setSel({ ...c })}>
              <img className="card-thumb" src={cardImageUrl(c)} alt={c.name} loading="lazy" />
              <div className="nm">{c.name}</div>
              <div className="muted" style={{ fontSize: 11 }}>{c.arcana === 'maior' ? 'MAIOR' : c.suit?.toUpperCase()}</div>
            </div>
          ))}
        </div>
      </section>

      {sel && (
        <div className="modal-back" onClick={() => setSel(null)}>
          <div className="card modal stack" onClick={e => e.stopPropagation()}>
            <div className="session-row">
              <img src={cardImageUrl(sel)} alt="" style={{ width: 64, borderRadius: 8 }} />
              <div className="grow">
                <div className="kicker">{sel.arcana === 'maior' ? 'Arcano Maior' : `Arcano Menor • ${sel.suit}`}</div>
                <h2>{sel.name}</h2>
              </div>
              <button className="btn ghost sm" onClick={() => setSel(null)}>Fechar</button>
            </div>
            <div className="grid cols-2">
              <label className="field">Em luz (curto)
                <input value={sel.light_short} onChange={e => setSel({ ...sel, light_short: e.target.value })} />
              </label>
              <label className="field">Em sombra (curto)
                <input value={sel.shadow_short} onChange={e => setSel({ ...sel, shadow_short: e.target.value })} />
              </label>
            </div>
            <label className="field">Texto em luz (longo)
              <textarea value={sel.light_long} onChange={e => setSel({ ...sel, light_long: e.target.value })} />
            </label>
            <label className="field">Texto invertido (longo)
              <textarea value={sel.shadow_long} onChange={e => setSel({ ...sel, shadow_long: e.target.value })} />
            </label>
            <div className="grid cols-3">
              <label className="field">Carreira
                <textarea value={sel.area_career} onChange={e => setSel({ ...sel, area_career: e.target.value })} />
              </label>
              <label className="field">Amor
                <textarea value={sel.area_love} onChange={e => setSel({ ...sel, area_love: e.target.value })} />
              </label>
              <label className="field">Espiritual
                <textarea value={sel.area_spiritual} onChange={e => setSel({ ...sel, area_spiritual: e.target.value })} />
              </label>
            </div>
            <label className="field">Biblioteca — reflexão complementar
              <select value={approvedReflection(sel.extra)?.[0] ?? ''} onChange={e => setSel({ ...sel, extra: { ...sel.extra, reflection_topic: e.target.value || null } })}>
                <option value="">Somente roteiro padrão</option>
                {reflectionTopics.map(([label]) => <option key={label} value={label}>{label}</option>)}
              </select>
            </label>
            {approvedReflection(sel.extra) && <p className="muted">{approvedReflection(sel.extra)?.[1]}</p>}
            <p className="muted">O roteiro automático utiliza perguntas revisadas, sem afirmações sobre terceiros ou promessas de resultados.</p>
            {saveError && <div className="alert err" role="alert">{saveError}</div>}
            <label className="field">Palavras-chave (separadas por vírgula)
              <input value={sel.keywords.join(', ')} onChange={e => setSel({ ...sel, keywords: e.target.value.split(',').map(k => k.trim()).filter(Boolean) })} />
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn gold" onClick={save}>{saved ? '✓ Salvo!' : 'Salvar carta'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
