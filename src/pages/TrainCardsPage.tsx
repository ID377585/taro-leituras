import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, cardImageUrl } from '../lib/supabase'
import { getCamera } from '../services/webrtc'
import {
  countEmbeddings, cropCardFromVideo, deleteEmbeddings, embedCanvas,
  loadArtCanvas, loadModel, rotate180, saveEmbedding,
} from '../vision/embeddingMatcher'
import type { CardRow } from '../types'

export default function TrainCardsPage() {
  const [cards, setCards] = useState<CardRow[]>([])
  const [counts, setCounts] = useState<Map<number, { art: number; sample: number }>>(new Map())
  const [sel, setSel] = useState<CardRow | null>(null)
  const [q, setQ] = useState('')
  const [modelReady, setModelReady] = useState(false)
  const [artBusy, setArtBusy] = useState(false)
  const [artProgress, setArtProgress] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [capMsg, setCapMsg] = useState('')
  const [camOn, setCamOn] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const capturingRef = useRef(false)

  const refreshCounts = () => countEmbeddings().then(setCounts)

  useEffect(() => {
    supabase.from('cards').select('*').order('id').then(({ data }) => setCards((data as CardRow[]) ?? []))
    void refreshCounts()
    void loadModel().then(() => setModelReady(true)).catch(() => setModelReady(false))
    return () => {
      capturingRef.current = false
      streamRef.current?.getTracks().forEach(t => t.stop())
    }
  }, [])

  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim()
    return t ? cards.filter(c => c.name.toLowerCase().includes(t)) : cards
  }, [cards, q])

  const totalArts = useMemo(() => {
    let n = 0
    counts.forEach(v => { if (v.art > 0) n += 1 })
    return n
  }, [counts])

  // ---------- gerar embeddings das artes oficiais ----------
  const generateArtEmbeddings = async () => {
    if (artBusy) return
    setArtBusy(true)
    try {
      for (let i = 0; i < cards.length; i += 1) {
        const card = cards[i]
        setArtProgress(`Processando ${i + 1}/78 — ${card.name}`)
        const existing = counts.get(card.id)
        if (existing && existing.art >= 2) continue
        await deleteEmbeddings(card.id, 'art')
        const canvas = await loadArtCanvas(cardImageUrl(card))
        const up = await embedCanvas(canvas)
        const down = await embedCanvas(rotate180(canvas))
        await saveEmbedding(card.id, 'up', 'art', up)
        await saveEmbedding(card.id, 'down', 'art', down)
      }
      setArtProgress('✓ Embeddings das 78 artes gerados!')
      await refreshCounts()
    } catch (e) {
      setArtProgress(`Erro: ${(e as Error).message}`)
    } finally {
      setArtBusy(false)
    }
  }

  // ---------- câmera / captura de amostras reais ----------
  const startCamera = async () => {
    setCamError(null)
    try {
      const stream = await getCamera({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      streamRef.current = stream
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}) }
      setCamOn(true)
    } catch {
      setCamError('Não foi possível acessar a câmera. Verifique as permissões do navegador.')
    }
  }

  const captureSamples = async (target = 5) => {
    const video = videoRef.current
    if (!sel || !video || capturingRef.current) return
    capturingRef.current = true
    setCapturing(true)
    let saved = 0
    let attempts = 0
    while (saved < target && attempts < 40 && capturingRef.current) {
      attempts += 1
      setCapMsg(`Capturando ${sel.name}: ${saved}/${target} amostras… mostre a carta bem de frente`)
      const crops = cropCardFromVideo(video)
      if (crops.length) {
        const crop = crops[0]
        const up = await embedCanvas(crop)
        const down = await embedCanvas(rotate180(crop))
        await saveEmbedding(sel.id, 'up', 'sample', up)
        await saveEmbedding(sel.id, 'down', 'sample', down)
        saved += 1
      }
      await new Promise(r => setTimeout(r, 450))
    }
    capturingRef.current = false
    setCapturing(false)
    setCapMsg(saved > 0
      ? `✓ ${saved} amostras salvas para ${sel.name} (cada uma vale para carta em pé e invertida).`
      : 'Não encontrei a carta no vídeo. Melhore a iluminação e aproxime a carta.')
    void refreshCounts()
  }

  const clearSamples = async () => {
    if (!sel) return
    if (!window.confirm(`Apagar as amostras de câmera de ${sel.name}?`)) return
    await deleteEmbeddings(sel.id, 'sample')
    void refreshCounts()
  }

  const cnt = sel ? counts.get(sel.id) : undefined

  return (
    <div className="stack">
      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Aprendizado</div>
            <h2>Treinar reconhecimento das cartas</h2>
            <p className="muted">
              O sistema aprende com duas fontes: as <strong>artes oficiais</strong> (1 clique, obrigatório) e
              <strong> amostras reais</strong> do seu baralho capturadas pela câmera (recomendado: 5–10 por carta,
              variando ângulo, distância e luz). Quanto mais amostras, mais perto de 100% a precisão fica.
            </p>
          </div>
          <span className={`badge ${modelReady ? 'live' : 'gold'}`}>{modelReady ? 'IA carregada' : 'Carregando IA…'}</span>
        </div>

        <div className="pos-chip filled" style={{ alignItems: 'center' }}>
          <span className="n">1</span>
          <div style={{ flex: 1 }}>
            <strong>Base: artes oficiais</strong>
            <div className="muted" style={{ fontSize: 12.5 }}>{totalArts}/78 cartas com embedding de arte. {artProgress}</div>
          </div>
          <button className="btn sm gold" onClick={generateArtEmbeddings} disabled={artBusy || !modelReady}>
            {artBusy ? 'Gerando…' : totalArts >= 78 ? 'Regerar' : 'Gerar embeddings das 78 artes'}
          </button>
        </div>

        <div className="pos-chip filled" style={{ alignItems: 'center' }}>
          <span className="n">2</span>
          <div style={{ flex: 1 }}>
            <strong>Refino: amostras do seu baralho pela câmera</strong>
            <div className="muted" style={{ fontSize: 12.5 }}>Escolha uma carta abaixo, ligue a câmera e capture. As amostras ficam salvas no banco e valem para todos os tarólogos.</div>
          </div>
        </div>
      </section>

      <div className="room-shell">
        <section className="card stack">
          <div className="video-stage" style={{ aspectRatio: '16/10' }}>
            <video ref={videoRef} className="remote" autoPlay playsInline muted />
            {!camOn && (
              <div className="waiting">
                <div style={{ fontSize: 34 }}>📷</div>
                <button className="btn gold" onClick={startCamera}>Ligar câmera para treinar</button>
                {camError && <div className="alert err" role="alert" style={{ marginTop: 10 }}>{camError}</div>}
              </div>
            )}
          </div>
          {sel ? (
            <div className="stack">
              <div className="session-row">
                <img src={cardImageUrl(sel)} alt="" style={{ width: 54, borderRadius: 6 }} />
                <div className="grow">
                  <strong>{sel.name}</strong>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Arte: {cnt?.art ?? 0} • Amostras reais: {cnt?.sample ?? 0}
                  </div>
                </div>
              </div>
              <div className={`detect-status ${capturing ? 'scanning' : ''}`}>{capMsg || 'Segure a carta de frente para a câmera, bem iluminada, ocupando boa parte do quadro.'}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn gold sm" disabled={!camOn || capturing || !modelReady} onClick={() => captureSamples(5)}>📸 Capturar 5 amostras</button>
                <button className="btn ghost sm" disabled={!camOn || capturing || !modelReady} onClick={() => captureSamples(10)}>Capturar 10</button>
                {capturing && <button className="btn danger sm" onClick={() => { capturingRef.current = false }}>Parar</button>}
                <button className="btn ghost sm" onClick={clearSamples} disabled={!cnt?.sample}>Limpar amostras</button>
              </div>
            </div>
          ) : (
            <p className="muted">Selecione uma carta ao lado para treinar.</p>
          )}
        </section>

        <aside className="card stack" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
          <input placeholder="Buscar carta…" value={q} onChange={e => setQ(e.target.value)} />
          <div className="spread-track">
            {filtered.map(c => {
              const k = counts.get(c.id)
              const trained = (k?.sample ?? 0) > 0
              return (
                <div key={c.id} className={`pos-chip ${trained ? 'filled' : ''} ${sel?.id === c.id ? 'current' : ''}`}
                  style={{ cursor: 'pointer' }} onClick={() => { setSel(c); setCapMsg('') }}>
                  <img src={cardImageUrl(c)} alt="" style={{ width: 28, borderRadius: 4 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{c.name}</div>
                    <div className="muted" style={{ fontSize: 11 }}>
                      arte {k?.art ?? 0} • reais {k?.sample ?? 0}
                    </div>
                  </div>
                  {trained && <span style={{ color: 'var(--sage-escuro)' }}>✓</span>}
                </div>
              )
            })}
          </div>
        </aside>
      </div>
    </div>
  )
}
