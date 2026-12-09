import RichDescriptionEditor, {PublicDescription} from '../components/RichDescriptionEditor'
import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { ReadingPosition, ReadingType } from '../types'

const slugify = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function parsePositions(text: string): ReadingPosition[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map((line, i) => {
    const [name, description = ''] = line.split(':').map(p => p.trim())
    return { index: i + 1, name: name || `Posição ${i + 1}`, description }
  })
}
function sizedPositions(text: string, count: number): ReadingPosition[] {
  const parsed = parsePositions(text)
  return Array.from({length:count},(_,i)=>parsed[i] ?? {index:i+1,name:'Carta '+(i+1),description:'Posição da tiragem'})
}
const countOptions = Array.from({length:15},(_,i)=>i+1)
const moneyToCents = (value: string) => {
  const n = Number(value.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN
}
const money = (cents: number) => cents > 0
  ? (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  : 'Valor a confirmar'

export default function ReadingTypesAdminPage() {
  const [types, setTypes] = useState<ReadingType[]>([])
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [posText, setPosText] = useState('')
  const [count, setCount] = useState(3)
  const [editCount, setEditCount] = useState(3)
  const [editPositions, setEditPositions] = useState('')
  const [opening, setOpening] = useState('')
  const [duration, setDuration] = useState('60')
  const [price, setPrice] = useState('')
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState<ReadingType | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editDuration, setEditDuration] = useState('60')
  const [editPrice, setEditPrice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => supabase.from('reading_types').select('*').order('sort')
    .then(({ data }) => setTypes((data as ReadingType[]) ?? []))
  useEffect(() => { void load() }, [])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    const positions = sizedPositions(posText,count)
    const cents = moneyToCents(price || '0')
    const minutes = Number(duration)
    if (!name.trim() || positions.length === 0 || !Number.isInteger(minutes) || minutes < 15 || minutes > 240 || !Number.isInteger(cents)) {
      setMsg('Informe nome, posições, duração e um valor válido.')
      return
    }
    setBusy(true)
    const { error } = await supabase.from('reading_types').insert({
      slug: slugify(name), name: name.trim(), description: desc.trim(),
      positions, card_count: positions.length,
      opening_text: opening.trim() || `Vamos abrir a leitura ${name.trim()} com ${positions.length} carta${positions.length > 1 ? 's' : ''}.`,
      duration_minutes: minutes, price_cents: cents,
      active: true, sort: types.length,
    })
    setBusy(false)
    if (error) { setMsg('Erro: verifique se o nome/slug já existe e se os dados estão válidos.'); return }
    setMsg('Modalidade criada.')
    setName(''); setDesc(''); setPosText(''); setCount(3); setOpening(''); setDuration('60'); setPrice('')
    void load()
  }

  const toggle = async (t: ReadingType) => {
    await supabase.from('reading_types').update({ active: !t.active }).eq('id', t.id)
    void load()
  }

  const startEdit = (t: ReadingType) => {
    setEditing(t)
    setEditName(t.name)
    setEditCount(t.card_count)
    setEditPositions(t.positions.map(p=>p.name+': '+p.description).join('\n'))
    setEditDesc(t.description)
    setEditDuration(String(t.duration_minutes || 60))
    setEditPrice(t.price_cents > 0 ? String((t.price_cents / 100).toFixed(2)).replace('.', ',') : '')
    setMsg('')
  }

  const saveEdit = async () => {
    if (!editing) return
    const cents = moneyToCents(editPrice || '0')
    const minutes = Number(editDuration)
    if (!editName.trim() || !Number.isInteger(editCount) || editCount<1 || editCount>15 || !Number.isInteger(minutes) || minutes < 15 || minutes > 240 || !Number.isInteger(cents)) {
      setMsg('Confira nome, duração e valor da modalidade.')
      return
    }
    setBusy(true)
    const { error } = await supabase.from('reading_types').update({
      name: editName.trim(),
      card_count: editCount,
      positions: sizedPositions(editPositions,editCount),
      description: editDesc.trim(),
      duration_minutes: minutes,
      price_cents: cents,
    }).eq('id', editing.id)
    setBusy(false)
    if (error) { setMsg('Não foi possível atualizar a modalidade.'); return }
    setMsg('Modalidade atualizada.')
    setEditing(null)
    await load()
  }

  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <form className="card stack" onSubmit={create}>
        <div>
          <div className="kicker">Catálogo comercial</div>
          <h2>Cadastrar modalidade de leitura</h2>
          <p className="muted">Defina tiragem, duração e preço. Esses dados passam a acompanhar o agendamento, a sala e o histórico do cliente.</p>
        </div>
        <label className="field">Nome
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Consulta completa" />
        </label>
        <div className="field">Descrição pública<RichDescriptionEditor value={desc} onChange={setDesc}/></div>
        <div className="grid cols-2">
          <label className="field">Duração em minutos
            <input type="number" min={15} max={240} step={15} value={duration} onChange={e => setDuration(e.target.value)} />
          </label>
          <label className="field">Preço em R$ (0 = a confirmar)
            <input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="Ex.: 150,00" />
          </label>
        </div>
        <label className="field">Quantidade de cartas<select value={count} onChange={e=>setCount(Number(e.target.value))}>{countOptions.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
        <p className="muted">As posições não preenchidas recebem nomes numerados automaticamente. O roteiro revisado segue a quantidade definida.</p>
        <label className="field">Posições (uma por linha — “Nome: descrição”)
          <textarea rows={6} value={posText} onChange={e => setPosText(e.target.value)}
            placeholder={'Situação: O coração da questão\nDesafio: O obstáculo ou suporte\nConselho: A direção recomendada'} />
        </label>
        <label className="field">Texto de abertura (teleprompter)
          <textarea value={opening} onChange={e => setOpening(e.target.value)} placeholder="Vamos abrir a leitura…" />
        </label>
        {msg && <div className={`alert ${msg.startsWith('Erro') || msg.startsWith('Não') ? 'err' : 'ok'}`}>{msg}</div>}
        <div><button className="btn gold" disabled={busy}>Salvar modalidade</button></div>
      </form>

      <section className="card stack">
        <div>
          <div className="kicker">Catálogo</div>
          <h2>Modalidades existentes</h2>
          <p className="muted">Ativas aparecem no site público e podem ser vinculadas aos agendamentos.</p>
        </div>
        <div className="stack">
          {types.map(t => (
            <div key={t.id} className="pos-chip filled" style={{ alignItems: 'flex-start' }}>
              <span className="n">{t.card_count}</span>
              <div style={{ flex: 1 }}>
                <strong>{t.name}</strong>
                <PublicDescription className="muted" style={{fontSize:12}} value={t.description}/>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 5 }}>
                  {t.card_count} cartas · {t.duration_minutes || 60} min · {money(t.price_cents || 0)}
                </div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                  {t.positions.map(p => p.name).join(' → ')}
                </div>
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <button className="btn ghost sm" type="button" onClick={() => startEdit(t)}>Editar</button>
                <button className={`btn sm ${t.active ? 'ghost' : 'gold'}`} type="button" onClick={() => toggle(t)}>
                  {t.active ? 'Ativo ✓' : 'Inativo'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {editing && <div className="modal-back" onClick={() => setEditing(null)}>
        <div className="card modal stack" onClick={e => e.stopPropagation()}>
          <div className="session-row">
            <div className="grow"><div className="kicker">Editar modalidade</div><h2>{editing.name}</h2></div>
            <button className="btn ghost sm" type="button" onClick={() => setEditing(null)}>Fechar</button>
          </div>
          <label className="field">Nome
            <input value={editName} onChange={e => setEditName(e.target.value)} />
          </label>
          <div className="field">Descrição pública<RichDescriptionEditor value={editDesc} onChange={setEditDesc}/></div>
          <div className="grid cols-2">
            <label className="field">Duração
              <input type="number" min={15} max={240} step={15} value={editDuration} onChange={e => setEditDuration(e.target.value)} />
            </label>
            <label className="field">Preço em R$
              <input inputMode="decimal" value={editPrice} onChange={e => setEditPrice(e.target.value)} placeholder="0,00" />
            </label>
          </div>
          <label className="field">Quantidade de cartas<select value={editCount} onChange={e=>setEditCount(Number(e.target.value))}>{countOptions.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
          <label className="field">Posições (uma por linha — Nome: descrição)<textarea rows={8} value={editPositions} onChange={e=>setEditPositions(e.target.value)} /></label>
          <p className="muted">O roteiro revisado é distribuído pela quantidade escolhida. Mudanças valem para novas sessões.</p>
          <div><button className="btn gold" type="button" onClick={() => void saveEdit()} disabled={busy}>Salvar alterações</button></div>
        </div>
      </div>}
    </div>
  )
}
