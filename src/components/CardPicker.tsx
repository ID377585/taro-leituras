import { useMemo, useState } from 'react'
import { cardImageUrl } from '../lib/supabase'
import type { CardRow } from '../types'

interface Props {
  cards: CardRow[]
  onPick: (card: CardRow, isReversed: boolean) => void
  onClose: () => void
}

export default function CardPicker({ cards, onPick, onClose }: Props) {
  const [q, setQ] = useState('')
  const [reversed, setReversed] = useState(false)

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    if (!t) return cards
    return cards.filter(c => c.name.toLowerCase().includes(t) || c.slug.includes(t) || (c.suit ?? '').includes(t))
  }, [cards, q])

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal stack" onClick={e => e.stopPropagation()}>
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Seleção manual</div>
            <h2>Escolher carta</h2>
          </div>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={reversed} onChange={e => setReversed(e.target.checked)} />
            Invertida
          </label>
          <button className="btn ghost sm" onClick={onClose}>Fechar</button>
        </div>
        <input autoFocus placeholder="Buscar carta… (ex.: louco, copas, rainha)" value={q} onChange={e => setQ(e.target.value)} />
        <div className="cards-grid">
          {filtered.map(c => (
            <div key={c.id} className="card-cell" onClick={() => onPick(c, reversed)}>
              <img className="card-thumb" src={cardImageUrl(c)} alt={c.name} loading="lazy"
                style={reversed ? { transform: 'rotate(180deg)' } : undefined} />
              <div className="nm">{c.name}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
