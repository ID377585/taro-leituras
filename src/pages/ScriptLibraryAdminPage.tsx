import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { cardNarration, closingText, defaultScriptConfig, normalizeScriptConfig, openingText, orderedTopics, interludeOptions, type ScriptConfig } from '../services/readingText'
import { listScriptVersions, publishScript, type ScriptVersion } from '../services/scriptLibrary'
import { loadPreviewDraft, savePreviewDraft, type PreviewDraft } from '../services/previewDrafts'
import { completePreviewCards, previewCardCounts } from '../services/previewPositions'
import type { CardRow, SessionRow } from '../types'

const example = { client_name: 'Mariana Exemplo', client_birth_date: '1990-03-21', second_person_name: '', interest_names: [], client_sex: 'nao_informado' } as unknown as SessionRow
const sampleCards = ['A Estrela','O Mago','A Sacerdotisa','A Imperatriz','O Imperador','Os Enamorados','O Carro','A Justiça','O Eremita','A Roda da Fortuna','A Força','O Enforcado','A Temperança','A Lua','O Sol']
  .map(name => ({name,arcana:'maior',suit:null,extra:{}} as CardRow))

export default function ScriptLibraryAdminPage() {
  const { profile } = useAuth()
  const [versions, setVersions] = useState<ScriptVersion[]>([])
  const [draft, setDraft] = useState<ScriptConfig>({ ...defaultScriptConfig })
  const [busy, setBusy] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [count, setCount] = useState(3)
  const [scopeCount, setScopeCount] = useState<number | null>(null)
  const [editedPreview, setEditedPreview] = useState<PreviewDraft | null>(null)
  const [previewBusy, setPreviewBusy] = useState(true)
  const [previewReady, setPreviewReady] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [savedAt, setSavedAt] = useState('')
  const [dirty, setDirty] = useState(false)
  const generatePreview = (size: number): PreviewDraft => ({
    opening_text: openingText(example,'',size,50,scopeCount===size?draft:{...draft,interlude_ids:[]}),
    card_texts: Array.from({length:size},(_,index)=>cardNarration(example,sampleCards[index],false,{index:index+1,name:'Carta '+(index+1),description:'Exemplo'},size,50,scopeCount===size?draft:{...draft,interlude_ids:[]}).replaceAll('**','')),
    closing_text: closingText(example,scopeCount===size?draft:{...draft,interlude_ids:[]}),
    card_count: size,
  })
  const preview = editedPreview ?? generatePreview(count)
  const loadPreview = async (size?: number) => {
    setPreviewBusy(true); setPreviewReady(false); setPreviewError('')
    try {
      const row = await loadPreviewDraft(size)
      if (row) {
        setEditedPreview({opening_text:row.opening_text,card_texts:completePreviewCards(row.card_texts,row.card_text,generatePreview(row.card_count).card_texts),closing_text:row.closing_text,card_count:row.card_count})
        setCount(row.card_count); setSavedAt(row.created_at); setDirty(false)
      } else {
        setEditedPreview(null); setSavedAt(''); setDirty(false)
        if (size !== undefined) setCount(size)
      }
      setPreviewReady(true)
    } catch { setPreviewError('Não foi possível carregar o rascunho. Tente novamente antes de editar.') }
    finally { setPreviewBusy(false) }
  }
  useEffect(() => {
    if (profile?.role === 'admin' && profile.active) void loadPreview()
  }, [profile?.id, profile?.role, profile?.active])
  const editPreview = (field: 'opening_text' | 'closing_text', value: string) => {
    setEditedPreview({...preview,[field]:value})
    setDirty(true)
  }
  const editCard = (index: number, value: string) => {
    const cards = [...preview.card_texts]
    cards[index] = value
    setEditedPreview({...preview,card_texts:cards})
    setDirty(true)
  }
  const changeCount = (size: number) => {
    if (size === count) return
    if (dirty && !window.confirm('Existem alterações não salvas nesta tiragem. Trocar de quantidade e descartar apenas as alterações não salvas?')) return
    void loadPreview(size)
  }
  const savePreview = async () => {
    if (previewBusy || !previewReady || profile?.role !== 'admin' || !profile.active) return
    setPreviewBusy(true); setPreviewError('')
    try {
      const row = await savePreviewDraft(preview)
      setEditedPreview({opening_text:row.opening_text,card_texts:completePreviewCards(row.card_texts,row.card_text,generatePreview(row.card_count).card_texts),closing_text:row.closing_text,card_count:row.card_count})
      setSavedAt(row.created_at); setDirty(false)
    } catch { setPreviewError('Não foi possível salvar. O texto digitado foi preservado; tente novamente.') }
    finally { setPreviewBusy(false) }
  }
  const resetPreview = () => {
    if (editedPreview && !window.confirm('Substituir a edição exibida pelo exemplo gerado? O último rascunho salvo permanece no histórico.')) return
    setEditedPreview(null); setDirty(true)
  }
  const reload = async () => {
    setBusy(true); setError(''); setLoaded(false)
    try {
      const rows = await listScriptVersions()
      setVersions(rows)
      setDraft(normalizeScriptConfig(rows.find(v=>v.card_count===scopeCount) ?? rows.find(v=>v.card_count===null) ?? defaultScriptConfig))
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
      await publishScript({...draft,interlude_ids:scopeCount===null?[]:Array.from({length:scopeCount+2},(_,i)=>draft.interlude_ids?.[i]??'')}, scopeCount)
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
      <p>Versão vigente: <strong>{(versions.find(v=>v.card_count===scopeCount) ?? versions.find(v=>v.card_count===null))?.id ?? 'Padrão da plataforma'}</strong></p>
      {error && <div role="alert" className="alert err">{error} <button className="btn ghost sm" onClick={reload} disabled={busy}>Recarregar</button></div>}
      {message && <div role="status" className="alert">{message}</div>}
      <label className="field">Roteiro revisado para quantidade de cartas<select disabled={busy} value={scopeCount??0} onChange={e=>{const n=Number(e.target.value)||null;setScopeCount(n);setDraft(normalizeScriptConfig(versions.find(v=>v.card_count===n)??versions.find(v=>v.card_count===null)??defaultScriptConfig))}}><option value={0}>Padrão geral</option>{previewCardCounts.map(n=><option key={n} value={n}>{n} cartas</option>)}</select></label>
      <p className="muted">A modalidade usa a versão publicada para sua quantidade, ou o padrão geral se não houver versão específica.</p>
      <div className="grid cols-2">
        <label className="field">Abertura<select disabled={busy} value={draft.opening_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, opening_style:e.target.value}))}><option value="standard">Padrão</option><option value="acolhedor">Acolhedora</option></select></label>
        <label className="field">Interpretação das cartas<select disabled={busy} value={draft.card_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, card_style:e.target.value}))}><option value="standard">Padrão</option><option value="dialogo">Diálogo reflexivo</option></select></label>
        <label className="field">Prioridade dos 26 temas<select disabled={busy} value={draft.theme_order} onChange={e => setDraft(v => normalizeScriptConfig({...v, theme_order:e.target.value}))}><option value="standard">Equilibrada</option><option value="afetivo">Afetiva</option><option value="familia">Familiar e social</option><option value="pratico">Decisões e vida prática</option></select></label>
        <label className="field">Encerramento<select disabled={busy} value={draft.closing_style} onChange={e => setDraft(v => normalizeScriptConfig({...v, closing_style:e.target.value}))}><option value="standard">Síntese</option><option value="pratico">Próximos passos</option></select></label>
      </div>
      <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} disabled={busy} checked={draft.zodiac_enabled} onChange={e => setDraft(v => ({...v,zodiac_enabled:e.target.checked}))}/> Incluir referências astrológicas simbólicas</label>
      {scopeCount!==null && <section className="stack">
        <h3>Curiosidades, humor e acolhimento no roteiro real</h3>
        <p className="muted">Escolha um complemento opcional para cada etapa. Publique a versão para a quantidade de cartas selecionada. Use humor somente quando a pessoa se sentir confortável.</p>
        {Array.from({length:scopeCount+2},(_,i)=><label key={i} className="field">{i===0?'Abertura':i===scopeCount+1?'Encerramento':'Carta '+i}<select disabled={busy} value={draft.interlude_ids?.[i]??''} onChange={e=>setDraft(v=>({...v,interlude_ids:Array.from({length:scopeCount+2},(_,j)=>j===i?e.target.value:v.interlude_ids?.[j]??'')}))}><option value="">Sem complemento</option>{interludeOptions.map(([key,label,phrase])=><option key={key} value={key}>{label} — {phrase}</option>)}</select></label>)}
      </section>}
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="btn gold" disabled={busy || !loaded} onClick={save}>Publicar nova versão</button><button className="btn ghost" disabled={busy} onClick={() => setDraft({...defaultScriptConfig})}>Carregar padrão</button></div>
      <p className="muted">A prévia não altera a versão vigente. O conteúdo automático permanece limitado às variantes revisadas, com complementos opcionais de curiosidades, humor leve e acolhimento por posição.</p>
    </section>
    <section className="card stack"><h2>Pré-visualização fictícia</h2>
      <label className="field">Quantidade de cartas<select disabled={previewBusy || !previewReady} value={count} onChange={e=>changeCount(Number(e.target.value))}>{previewCardCounts.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <p className="muted">Edite cada posição da tiragem e salve um rascunho privado. Cada quantidade de cartas possui seu próprio rascunho. Use apenas dados fictícios. Este editor não altera o roteiro automático das consultas reais.</p>
      {previewError && <div role="alert" className="alert err">{previewError} {!previewReady && <button className="btn ghost sm" disabled={previewBusy} onClick={()=>void loadPreview(count)}>Tentar novamente</button>}</div>}
      <label className="field">Abertura<textarea rows={9} maxLength={20000} disabled={previewBusy || !previewReady} value={preview.opening_text} onChange={e=>editPreview('opening_text',e.target.value)} /></label>
      <div className="stack">
        {preview.card_texts.map((text,index)=><label className="field" key={index}>Carta {index+1} de {preview.card_count} · exemplo<textarea rows={8} maxLength={30000} disabled={previewBusy || !previewReady} value={text} onChange={e=>editCard(index,e.target.value)} /></label>)}
      </div>
      <label className="field">Encerramento<textarea rows={8} maxLength={20000} disabled={previewBusy || !previewReady} value={preview.closing_text} onChange={e=>editPreview('closing_text',e.target.value)} /></label>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button className="btn gold" disabled={previewBusy || !previewReady || !loaded} onClick={savePreview}>{previewBusy ? 'Processando…' : 'Salvar alterações'}</button>
        <button className="btn ghost" disabled={previewBusy || !previewReady} onClick={resetPreview}>Gerar exemplo novamente</button>
      </div>
      <p role="status" className="muted">{dirty ? 'Alterações não salvas.' : savedAt ? 'Rascunho salvo em '+new Date(savedAt).toLocaleString('pt-BR') : 'Nenhum rascunho salvo ainda.'}</p>
      <details><summary>Todos os 26 temas na ordem selecionada</summary><ol>{orderedTopics(draft).map(([label,question])=><li key={label}><strong>{label}</strong> — {question}</li>)}</ol></details>
    </section>
    <section className="card stack"><h2>Histórico de versões</h2>
      <p className="muted">Últimas 100 versões. Carregar uma versão anterior permite pré-visualizar e republicar sua configuração como uma nova versão, preservando o histórico.</p>
      {versions.length === 0 && <p>Nenhuma versão personalizada publicada.</p>}
      {versions.map((v)=><div key={v.id} className="session-row"><div className="grow"><strong>Versão #{v.id}{versions.find(x=>x.card_count===v.card_count)?.id===v.id?' · vigente':''} · {v.card_count===null?'Geral':v.card_count+' cartas'}</strong><div className="muted">{new Date(v.created_at).toLocaleString('pt-BR')} · {v.opening_style} / {v.theme_order} / {v.card_style} / {v.closing_style}</div></div><button className="btn ghost sm" disabled={busy} onClick={()=>{setScopeCount(v.card_count);setDraft(normalizeScriptConfig(v));setMessage('Versão carregada para revisão. Publique para restaurar.')}}>Carregar</button></div>)}
    </section>
  </main>
}
