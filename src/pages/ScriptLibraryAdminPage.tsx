import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { cardNarration, closingText, defaultScriptConfig, normalizeScriptConfig, openingText, orderedTopics, type ScriptConfig } from '../services/readingText'
import { listScriptVersions, publishScript, type ScriptVersion } from '../services/scriptLibrary'
import type { CardRow, SessionRow } from '../types'

const example = { client_name: 'Mariana Exemplo', client_birth_date: '1990-03-21', second_person_name: '', interest_names: [], client_sex: 'nao_informado' } as unknown as SessionRow
const sampleCard = { name: 'A Estrela', arcana: 'maior', suit: null, number: 17, extra: {} } as CardRow

export default function ScriptLibraryAdminPage() {
  const { profile } = useAuth()
  const [versions, setVersions] = useState<ScriptVersion[]>([])
  const [draft, setDraft] = useState<ScriptConfig>({ ...defaultScriptConfig })
  const [busy, setBusy] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [count, setCount] = useState(3)
  const reload = async () => {
    setBusy(true); setError(''); setLoaded(false)
    try {
      const rows = await listScriptVersions()
      setVersions(rows)
      setDraft(normalizeScriptConfig(rows[0] ?? defaultScriptConfig))
      setLoaded(true)
    } catch { setError('Não foi possível carregar a biblioteca. Nenhuma versão foi publicada.') }
    finally { setBusy(false) }
  }
  useEffect(() => { void reload() }, [])
  const save = async () => {
    if (!loaded || busy || profile?.role !== 'admin' || !profile.active) return
    if (!window.confirm('Publicar esta configuração revisada para as próximas salas abertas?')) return
    setBusy(true); setError(''); setMessage('')
    try {
      await publishScript(draft)
      setMessage('Nova versão publicada na biblioteca.')
      await reload()
    } catch { setError('Não foi possível publicar a versão. Tente novamente.'); setBusy(false) }
  }
  if (profile?.role !== 'admin' || !profile.active) return <div className="card" role="alert">Acesso exclusivo de administradores.</div>
  return <main className="stack">
    <section className="card stack">
      <div className="kicker">Administração · Teleprompter</div>
      <h1>Biblioteca de roteiros</h1>
      <p className="muted">Configure o roteiro simbólico central com variantes revisadas. O texto completo aparece na prévia, sem usar dados reais. As configurações publicadas são compartilhadas com os profissionais.</p>
      <p>Versão vigente: <strong>{versions[0] ? '#' + versions[0].id : 'Padrão da plataforma'}</strong></p>
      {error && <div role="alert" className="alert err">{error} <button className="btn ghost sm" onClick={reload} disabled={busy}>Recarregar</button></div>}
      {message && <div role="status" className="alert">{message}</div>}
      <div className="grid cols-2">
        <label className="field">Abertura<select disabled={busy} value={draft.opening_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, opening_style:e.target.value}))}><option value="standard">Padrão</option><option value="acolhedor">Acolhedora</option></select></label>
        <label className="field">Interpretação das cartas<select disabled={busy} value={draft.card_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, card_style:e.target.value}))}><option value="standard">Padrão</option><option value="dialogo">Diálogo reflexivo</option></select></label>
        <label className="field">Prioridade dos 26 temas<select disabled={busy} value={draft.theme_order} onChange={e => setDraft(v => normalizeScriptConfig({...v, theme_order:e.target.value}))}><option value="standard">Equilibrada</option><option value="afetivo">Afetiva</option><option value="familia">Familiar e social</option><option value="pratico">Decisões e vida prática</option></select></label>
        <label className="field">Encerramento<select disabled={busy} value={draft.closing_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, closing_style:e.target.value}))}><option value="standard">Síntese</option><option value="pratico">Próximos passos</option></select></label>
      </div>
      <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} disabled={busy} checked={draft.zodiac_enabled} onChange={e => setDraft(v => ({...v,zodiac_enabled:e.target.checked}))}/> Incluir referências astrológicas simbólicas</label>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="btn gold" disabled={busy || !loaded} onClick={save}>Publicar nova versão</button><button className="btn ghost" disabled={busy} onClick={() => setDraft({...defaultScriptConfig})}>Carregar padrão</button></div>
      <p className="muted">A prévia não altera a versão vigente. O conteúdo automático permanece limitado às variantes revisadas, sem edição de afirmações livres.</p>
    </section>
    <section className="card stack"><h2>Pré-visualização fictícia</h2>
      <label className="field">Quantidade de cartas<select value={count} onChange={e=>setCount(Number(e.target.value))}>{[1,3,5,7,10].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <h3>Abertura</h3><div style={{whiteSpace:'pre-wrap'}}>{openingText(example,'',count,50,draft)}</div>
      <h3>Primeira carta · exemplo</h3><div style={{whiteSpace:'pre-wrap'}}>{cardNarration(example,sampleCard,false,{index:1,name:'Situação',description:'Exemplo'},count,50,draft).replaceAll('**','')}</div>
      <h3>Encerramento</h3><div style={{whiteSpace:'pre-wrap'}}>{closingText(example,draft)}</div>
      <details><summary>Todos os 26 temas na ordem selecionada</summary><ol>{orderedTopics(draft).map(([label,question])=><li key={label}><strong>{label}</strong> — {question}</li>)}</ol></details>
    </section>
    <section className="card stack"><h2>Histórico de versões</h2>
      <p className="muted">Últimas 100 versões. Carregar uma versão anterior permite pré-visualizar e republicar sua configuração como uma nova versão, preservando o histórico.</p>
      {versions.length === 0 && <p>Nenhuma versão personalizada publicada.</p>}
      {versions.map((v,i)=><div key={v.id} className="session-row"><div className="grow"><strong>Versão #{v.id}{i===0?' · vigente':''}</strong><div className="muted">{new Date(v.created_at).toLocaleString('pt-BR')} · {v.opening_style} / {v.theme_order} / {v.card_style} / {v.closing_style}</div></div><button className="btn ghost sm" disabled={busy} onClick={()=>{setDraft(normalizeScriptConfig(v));setMessage('Versão carregada para revisão. Publique para restaurar.')}}>Carregar</button></div>)}
    </section>
  </main>
}
