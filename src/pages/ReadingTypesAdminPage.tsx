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

export default function ReadingTypesAdminPage() {
  const [types, setTypes] = useState<ReadingType[]>([])
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [posText, setPosText] = useState('')
  const [opening, setOpening] = useState('')
  const [msg, setMsg] = useState('')

  const load = () => supabase.from('reading_types').select('*').order('sort')
    .then(({ data }) => setTypes((data as ReadingType[]) ?? []))
  useEffect(() => { void load() }, [])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    const positions = parsePositions(posText)
    if (!name.trim() || positions.length === 0) { setMsg('Informe nome e ao menos uma posição.'); return }
    const { error } = await supabase.from('reading_types').insert({
      slug: slugify(name), name: name.trim(), description: desc.trim(),
      positions, card_count: positions.length,
      opening_text: opening.trim() || `Vamos abrir a leitura ${name.trim()} com ${positions.length} carta${positions.length > 1 ? 's' : ''}.`,
      active: true, sort: types.length,
    })
    if (error) { setMsg('Erro: slug já existe ou dados inválidos.'); return }
    setMsg('Tiragem criada!')
    setName(''); setDesc(''); setPosText(''); setOpening('')
    void load()
  }

  const toggle = async (t: ReadingType) => {
    await supabase.from('reading_types').update({ active: !t.active }).eq('id', t.id)
    void load()
  }

  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <form className="card stack" onSubmit={create}>
        <div>
          <div className="kicker">Admin</div>
          <h2>Cadastrar tipo de leitura</h2>
          <p className="muted">Crie tiragens sem tocar em código. Uma posição por linha no formato <em>Nome: descrição</em>.</p>
        </div>
        <label className="field">Nome
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Tiragem do Amor" />
        </label>
        <label className="field">Descrição resumida
          <textarea value={desc} onChange={e => setDesc(e.target.value)} />
        </label>
        <label className="field">Posições (uma por linha — “Nome: descrição”)
          <textarea rows={6} value={posText} onChange={e => setPosText(e.target.value)}
            placeholder={'Situação: O coração da questão\nDesafio: O obstáculo ou suporte\nConselho: A direção recomendada'} />
        </label>
        <label className="field">Texto de abertura (teleprompter)
          <textarea value={opening} onChange={e => setOpening(e.target.value)} placeholder="Vamos abrir a leitura…" />
        </label>
        {msg && <div className={`alert ${msg.startsWith('Erro') ? 'err' : 'ok'}`}>{msg}</div>}
        <div><button className="btn gold">Salvar tiragem</button></div>
      </form>

      <section className="card stack">
        <div>
          <div className="kicker">Catálogo</div>
          <h2>Tipos existentes</h2>
          <p className="muted">A tela de nova leitura mostra apenas os ativos.</p>
        </div>
        <div className="stack">
          {types.map(t => (
            <div key={t.id} className="pos-chip filled" style={{ alignItems: 'flex-start' }}>
              <span className="n">{t.card_count}</span>
              <div style={{ flex: 1 }}>
                <strong>{t.name}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{t.description}</div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                  {t.positions.map(p => p.name).join(' → ')}
                </div>
              </div>
              <button className={`btn sm ${t.active ? 'ghost' : 'gold'}`} onClick={() => toggle(t)}>
                {t.active ? 'Ativo ✓' : 'Inativo'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
