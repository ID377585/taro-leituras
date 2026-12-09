import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase, cardImageUrl } from '../lib/supabase'
import { attachStream, getCamera, RtcSession } from '../services/webrtc'
import { downloadBlob, startSessionRecording, RecorderHandles } from '../services/recorder'
import { HybridRecognizer, RecognitionResult } from '../vision/recognition'
import { openingText, cardNarration, defaultScriptConfig, normalizeScriptConfig, type ScriptConfig } from '../services/readingText'
import { relationshipContext, bookmarkKey, readBookmark, saveBookmark, clearBookmark } from '../services/readingContext'
import { getActiveScript } from '../services/scriptLibrary'
import { buildSessionReport, copyToClipboard } from '../services/report'
import { createVirtualBackgroundStream } from '../services/virtualBackground'
import CardPicker from '../components/CardPicker'
import AmbientPlayer from '../components/AmbientPlayer'
import SessionChat, {ConsultationTimer} from '../components/SessionChat'
import {usePrivateSessionChat,sessionChatApi} from '../services/privateSessionChat'
import { useFullscreen } from '../hooks/useFullscreen'
import { virtualBackgrounds } from '../data/virtualBackgrounds'
import type { VirtualBackgroundHandle } from '../services/virtualBackground'
import type { CardRow, ReadingType, SessionCardRow, SessionRow } from '../types'

interface TpBlock { id: string; position?: number; html: string }

// Abaixo desse limiar, a carta detectada pela câmera não é adicionada
// automaticamente — o tarólogo precisa confirmar. Os 3 métodos de
// reconhecimento (vision mark, embeddings, template) já normalizam
// `confidence` para 0–1 e descartam internamente leituras muito fracas;
// este valor é uma segunda barreira, pensada para o caso mais frágil
// (embeddings logo acima do limiar interno). Ajuste conforme o uso real.
const LOW_CONFIDENCE_THRESHOLD = 0.55

interface PendingConfirmation {
  card: CardRow
  result: RecognitionResult
  source: SessionCardRow['source']
}

// Escapa HTML antes de renderizar via dangerouslySetInnerHTML. O texto do
// teleprompter mistura conteúdo cadastrado por admin (cartas, tiragens) com
// dados digitados pelo tarólogo sobre o cliente (nome, nome da 2ª pessoa,
// interesses) — sem isso, um nome de cliente com HTML/script vira XSS
// armazenado, executado ao vivo dentro da sala de leitura.
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const mdBold = (t: string) =>
  t.split('**').map((chunk, i) => (i % 2 === 1 ? `<strong>${escapeHtml(chunk)}</strong>` : escapeHtml(chunk))).join('')

const getVideoForFacing = async (facingMode: 'user' | 'environment') => {
  try {
    return await getCamera({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: { exact: facingMode },
      },
      audio: false,
    })
  } catch {
    return getCamera({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: { ideal: facingMode },
      },
      audio: false,
    })
  }
}

export default function HostRoomPage() {
  const { sessionId } = useParams()
  const nav = useNavigate()

  const [s, setS] = useState<SessionRow | null>(null)
  const [rt, setRt] = useState<ReadingType | null>(null)
  const [scriptConfig, setScriptConfig] = useState<ScriptConfig>(defaultScriptConfig)
  const [cards, setCards] = useState<CardRow[]>([])
  const [drawn, setDrawn] = useState<SessionCardRow[]>([])
  const [blocks, setBlocks] = useState<TpBlock[]>([])
  const [loadedSessionId, setLoadedSessionId] = useState<string | null>(null)
  const [declaredRelationships, setDeclaredRelationships] = useState<ReturnType<typeof relationshipContext>>([])
  const finishedBookmarkRef = useRef<string | null>(null)
  const [peerHere, setPeerHere] = useState(false)
  const [guestAdmitted, setGuestAdmitted] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatDraft, setChatDraft] = useState('')
  const chat=usePrivateSessionChat(sessionId,undefined,'host',!!sessionId,chatOpen)
  const chatRefreshRef=useRef(chat.refresh)
  chatRefreshRef.current=chat.refresh
  const lastChatSignal=useRef(0)
  const [clockStart,setClockStart]=useState<string|null>(null)
  useEffect(()=>{setClockStart(null)},[sessionId])
  const [rtcState, setRtcState] = useState('novo')
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [scanMsg, setScanMsg] = useState('Reconhecimento pausado')
  const [pending, setPending] = useState<PendingConfirmation | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [stageError, setStageError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [videoAttempt, setVideoAttempt] = useState(0)
  const [tpOn, setTpOn] = useState(true)
  const [tpFont, setTpFont] = useState(() => {
    const value = Number(window.localStorage.getItem('taro_tp_font'))
    return Number.isFinite(value) && value >= 15 && value <= 40 ? value : 22
  })
  const [autoScroll, setAutoScroll] = useState(false)
  const [wpm, setWpm] = useState(() => {
    const value = Number(window.localStorage.getItem('taro_tp_wpm'))
    return Number.isFinite(value) && value >= 60 && value <= 300 ? value : 140
  })
  useEffect(() => {
    window.localStorage.setItem('taro_tp_font', String(tpFont))
    window.localStorage.setItem('taro_tp_wpm', String(wpm))
  }, [tpFont, wpm])
  const [linkCopied, setLinkCopied] = useState(false)
  const [ending, setEnding] = useState(false)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [recording, setRecording] = useState(false)
  const [recordingAllowed, setRecordingAllowed] = useState(true)
  const [recPreparing, setRecPreparing] = useState(false)
  const [rawLocalStream, setRawLocalStream] = useState<MediaStream | null>(null)
  const [backgroundId, setBackgroundId] = useState('')
  const [backgroundBusy, setBackgroundBusy] = useState(false)
  const [backgroundMsg, setBackgroundMsg] = useState('')
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user')
  const [cameraSwitching, setCameraSwitching] = useState(false)
  const recRef = useRef<RecorderHandles | null>(null)

  const localRef = useRef<HTMLVideoElement>(null)
  const scanSourceRef = useRef<HTMLVideoElement>(null)
  const remoteRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const { enter: enterFull, isFull, toggle: toggleFull } = useFullscreen(stageRef)
  const tpScrollRef = useRef<HTMLDivElement>(null)
  const rtcRef = useRef<RtcSession | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rawStreamRef = useRef<MediaStream | null>(null)
  const virtualBackgroundRef = useRef<VirtualBackgroundHandle | null>(null)
  const recogRef = useRef<HybridRecognizer | null>(null)
  const scanTimerRef = useRef<number | null>(null)
  const scrollRaf = useRef<number | null>(null)

  const cardById = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards])
  const positions = rt?.positions ?? []
  const nextPosition = useMemo(() => {
    const used = new Set(drawn.map(d => d.position))
    for (const p of positions) if (!used.has(p.index)) return p
    return null
  }, [drawn, positions])

  // ---------- carga inicial ----------
  useEffect(() => {
    if (!sessionId) return
    setLoadedSessionId(null)
    setLoadError(false)
    setDeclaredRelationships([])
    let cancel = false
    const load = async () => {
      const { data: sess } = await supabase.from('sessions').select('*').eq('id', sessionId).single()
      if (cancel) return
      if (!sess) { setLoadError(true); return }
      let sessionRow = sess as SessionRow
      if (sessionRow.status === 'scheduled') {
        const startedAt = new Date().toISOString()
        const { data: activated } = await supabase.from('sessions')
          .update({ status: 'live', started_at: startedAt })
          .eq('id', sessionRow.id).eq('status', 'scheduled').select('*').maybeSingle()
        if (activated) sessionRow = activated as SessionRow
      }
      if (sessionRow.booking_id) {
        const { data: booking } = await supabase.from('consultation_bookings')
          .select('recording_consent_at,recording_consent_revoked_at')
          .eq('id', sessionRow.booking_id).maybeSingle()
        setRecordingAllowed(Boolean(booking?.recording_consent_at && !booking?.recording_consent_revoked_at))
      } else {
        setRecordingAllowed(true)
      }
      setS(sessionRow)
      const [{ data: t }, { data: cs }, { data: dcs }, config] = await Promise.all([
        sessionRow.reading_type_id
          ? supabase.from('reading_types').select('*').eq('id', sessionRow.reading_type_id).single()
          : Promise.resolve({ data: null } as any),
        supabase.from('cards').select('*').order('id'),
        supabase.from('session_cards').select('*').eq('session_id', sessionId).order('position'),
        getActiveScript().catch(() => ({ ...defaultScriptConfig })),
      ])
      if (cancel) return
      const baseType = (t as ReadingType) ?? null
      const readingType: ReadingType | null = sessionRow.spread_card_count && sessionRow.spread_positions ? { ...(baseType ?? { id: sessionRow.reading_type_id ?? '', slug: '', name: sessionRow.reading_type_name, description: '', opening_text: '', active: false, sort: 0, price_cents: 0 }), card_count: sessionRow.spread_card_count, positions: sessionRow.spread_positions, duration_minutes: sessionRow.spread_duration_minutes ?? baseType?.duration_minutes ?? 50 } : baseType
      const sessionConfig = sessionRow.spread_script_config ? normalizeScriptConfig(sessionRow.spread_script_config) : config
      const allCards = (cs as CardRow[]) ?? []
      const drawnRows = (dcs as SessionCardRow[]) ?? []
      setRt(readingType)
      setScriptConfig(sessionConfig)
      setCards(allCards)
      setDrawn(drawnRows)

      // teleprompter inicial: abertura + cartas já reveladas
      const cardMap = new Map(allCards.map(c => [c.id, c]))
      const init: TpBlock[] = [{ id: 'open', html: mdBold(openingText(sessionRow, readingType?.opening_text || '', readingType?.card_count ?? 1, readingType?.duration_minutes ?? 50, sessionConfig)) }]
      for (const dc of drawnRows) {
        const card = cardMap.get(dc.card_id)
        if (!card) continue
        const pos = (readingType?.positions ?? []).find(p => p.index === dc.position) ?? null
        init.push({ id: dc.id, position: dc.position, html: mdBold(cardNarration(sessionRow, card, dc.is_reversed, pos, readingType?.card_count ?? 1, readingType?.duration_minutes ?? 50, sessionConfig)) })
      }
      setBlocks(init)
      setLoadedSessionId(sessionRow.id)
      // Vínculos declarados no cadastro, restritos ao proprietário da sessão.
      if (sessionRow.client_id) {
        void supabase.from('clients').select('interest_people')
          .eq('id', sessionRow.client_id).eq('created_by', sessionRow.created_by).maybeSingle()
          .then(({ data, error }) => {
            if (!cancel && !error) setDeclaredRelationships(relationshipContext(data?.interest_people))
          })
      }

      // reconhecimento
      const recog = new HybridRecognizer(allCards.map(c => ({ cardId: c.id, url: cardImageUrl(c) })))
      recogRef.current = recog
      void recog.warmupTemplates()
    }
    void load().catch(()=>{if(!cancel) setLoadError(true)})
    return () => { cancel = true }
  }, [sessionId, loadAttempt])

  // ---------- vídeo ----------
  useEffect(() => {
    if (!s) return
    let disposed = false
    const boot = async () => {
      setStageError(null)
      setPeerHere(false); setGuestAdmitted(false); setRemoteStream(null); setRtcState('connecting')
      try {
        const stream = await getCamera()
        if (disposed) { stream.getTracks().forEach(t => t.stop()); return }
        rawStreamRef.current = stream
        streamRef.current = stream
        setRawLocalStream(stream)
        setLocalStream(stream)
        const rtc = new RtcSession(`${s.id}:${s.guest_token.slice(0, 12)}`, 'host', {
          onRemoteStream: st => setRemoteStream(st),
          onPeerJoined: () => setPeerHere(true),
          onPeerLeft: () => { setPeerHere(false); setGuestAdmitted(false); setRemoteStream(null); setRtcState('connecting') },
          onState: st => setRtcState(st),
        })
        rtcRef.current = rtc
        rtc.onEvent('guest-ready', () => setPeerHere(true))
        rtc.onEvent('chat-updated',()=>{if(Date.now()-lastChatSignal.current>=1000){lastChatSignal.current=Date.now();void chatRefreshRef.current()}})
        rtc.onEvent('guest-admitted-ack', () => setGuestAdmitted(true))
        await rtc.start(stream)
        if (disposed) { await rtc.stop(); return }
      } catch {
        if (!disposed) { void rtcRef.current?.stop(); setStageError('Não foi possível conectar à sala. Confira câmera, microfone e conexão. Use Reconectar vídeo para tentar novamente.'); setRtcState('failed') }
      }
    }
    void boot()
    return () => {
      disposed = true
      if (recRef.current) { void recRef.current.stop(); recRef.current = null }
      virtualBackgroundRef.current?.stop()
      rtcRef.current?.stop()
      rawStreamRef.current?.getTracks().forEach(t => t.stop())
      stageRef.current?.classList.remove('fs-fake')
      document.body.style.overflow = ''
      if (scanTimerRef.current) window.clearInterval(scanTimerRef.current)
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current)
    }
  }, [s?.id, videoAttempt])

  // mobile: entra automaticamente em tela cheia ao abrir a sala
  const autoFsDone = useRef(false)
  useEffect(() => {
    if (!s || autoFsDone.current) return
    const isMobile = window.matchMedia('(max-width: 960px), (pointer: coarse)').matches
    if (isMobile) {
      autoFsDone.current = true
      window.setTimeout(() => { if (!isFull) void enterFull({ forceFallback: true }) }, 350)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.id])

  // prende streams nos elementos de vídeo sempre que mudarem/montarem
  useEffect(() => { attachStream(localRef.current, localStream) }, [localStream, s?.id])
  useEffect(() => { attachStream(scanSourceRef.current, rawLocalStream) }, [rawLocalStream, s?.id])
  useEffect(() => { attachStream(remoteRef.current, remoteStream) }, [remoteStream, peerHere, s?.id])

  // O trigger NFC grava em session_cards; a sala apenas escuta, sem inserir
  // novamente. Reconciliamos tambem apos reconexao/foco para nao perder cartas.
  useEffect(() => {
    if (!s?.id || loadedSessionId !== s.id) return
    let active = true

    const receiveNfcRow = (row: SessionCardRow) => {
      if (row.source !== 'nfc') return
      setDrawn(prev => prev.some(item => item.id === row.id)
        ? prev
        : [...prev, row].sort((a, b) => a.position - b.position))
      const card = cardById.get(row.card_id)
      if (!card) return
      setBlocks(prev => prev.some(block => block.id === row.id)
        ? prev
        : [...prev, {
          id: row.id,
          position: row.position,
          html: mdBold(cardNarration(s, card, row.is_reversed, positions.find(p => p.index === row.position) ?? null, rt?.card_count ?? 1, rt?.duration_minutes ?? 50, scriptConfig)),
        }])
      setScanMsg(`✓ ${card.name}${row.is_reversed ? ' (invertida)' : ''} — NFC`)
    }

    const catchUp = async () => {
      const { data, error } = await supabase.from('session_cards').select('*')
        .eq('session_id', s.id).eq('source', 'nfc').order('position')
      if (error || !active) return
      for (const row of (data ?? []) as SessionCardRow[]) receiveNfcRow(row)
    }

    const channel = supabase.channel(`nfc-session:${s.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'session_cards',
        filter: `session_id=eq.${s.id}`,
      }, payload => receiveNfcRow(payload.new as SessionCardRow))
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void catchUp()
      })

    const onFocus = () => { void catchUp() }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void catchUp()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [s, cardById, positions, rt, scriptConfig, loadedSessionId])

  useEffect(() => {
    const raw = rawStreamRef.current
    if (!raw) return
    let cancel = false

    const applyBackground = async () => {
      setBackgroundMsg('')
      virtualBackgroundRef.current?.stop()
      virtualBackgroundRef.current = null

      if (!backgroundId) {
        streamRef.current = raw
        setLocalStream(raw)
        await rtcRef.current?.replaceLocalStream(raw)
        return
      }

      const bg = virtualBackgrounds.find(b => b.id === backgroundId)
      if (!bg) return
      setBackgroundBusy(true)
      setBackgroundMsg('Preparando recorte de fundo…')
      try {
        const handle = await createVirtualBackgroundStream(raw, bg.src, bg.type)
        if (cancel) { handle.stop(); return }
        virtualBackgroundRef.current = handle
        streamRef.current = handle.stream
        setLocalStream(handle.stream)
        await rtcRef.current?.replaceLocalStream(handle.stream)
        setBackgroundMsg(`Fundo ativo: ${bg.name}`)
      } catch (err) {
        if (cancel) return
        streamRef.current = raw
        setLocalStream(raw)
        await rtcRef.current?.replaceLocalStream(raw)
        const detail = err instanceof Error ? err.message : 'erro desconhecido'
        setBackgroundMsg(`Não foi possível ativar o fundo virtual: ${detail}`)
      } finally {
        if (!cancel) setBackgroundBusy(false)
      }
    }

    void applyBackground()
    return () => { cancel = true }
  }, [backgroundId, rawLocalStream])

  // ---------- gravação da consulta (somente tarólogo) ----------
  const stopRecording = useCallback(async (autoDownload = true) => {
    const rec = recRef.current
    if (!rec) return
    recRef.current = null
    setRecording(false)
    const { blob, ext } = await rec.stop()
    if (autoDownload && s) {
      const date = new Date().toISOString().slice(0, 10)
      const person = (s.client_name || 'consulta').normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      downloadBlob(blob, `consulta-${date}-${person}-1080x1920.${ext}`)
    }
  }, [s])

  const toggleRecording = useCallback(() => {
    if (recording) { void stopRecording(true); return }
    if (!recordingAllowed) {
      setStageError('O consulente ainda não autorizou a gravação desta consulta.')
      return
    }
    if (!localRef.current || !remoteRef.current) return
    setRecPreparing(true)
    setStageError(null)
    try {
      recRef.current = startSessionRecording({
        localVideo: localRef.current,
        remoteVideo: remoteRef.current,
        localStream,
        remoteStream,
        title: `${s?.reading_type_name ?? 'Leitura de Tarô'} • ${new Date().toLocaleDateString('pt-BR')}`,
      })
      setRecording(true)
    } catch {
      setStageError('Não foi possível iniciar a gravação neste navegador.')
    } finally {
      setRecPreparing(false)
    }
  }, [recording, recordingAllowed, localStream, remoteStream, s?.reading_type_name, stopRecording])

  // Consentimento de gravação pode ser alterado pelo consulente em tempo real.
  useEffect(() => {
    if (!s?.booking_id) return
    const refresh = async () => {
      const { data } = await supabase.from('consultation_bookings')
        .select('recording_consent_at,recording_consent_revoked_at')
        .eq('id', s.booking_id).maybeSingle()
      const allowed = Boolean(data?.recording_consent_at && !data?.recording_consent_revoked_at)
      setRecordingAllowed(allowed)
      if (!allowed && recRef.current) {
        await stopRecording(true)
        setStageError('A autorização de gravação foi revogada pelo consulente. A gravação foi encerrada.')
      }
    }
    void refresh()
    const channel = supabase.channel('recording-consent:' + s.booking_id)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'consultation_bookings',
        filter: 'id=eq.' + s.booking_id,
      }, () => { void refresh() }).subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [s?.booking_id, stopRecording])

  // Compartilha somente a apresentação visual das cartas com o consulente.
  // Nenhum texto de teleprompter, interpretação ou nota interna sai da sala do tarólogo.
  useEffect(() => {
    if (!peerHere || !rtcRef.current) return
    const visualCards = [...drawn].sort((a,b) => a.position-b.position).map(row => {
      const card = cardById.get(row.card_id)
      if (!card) return null
      return {
        id: row.id,
        position: row.position,
        name: card.name,
        isReversed: row.is_reversed,
        imageUrl: cardImageUrl(card),
      }
    }).filter(Boolean)
    rtcRef.current.notify('cards-state', { cards: visualCards })
  }, [peerHere, drawn, cardById])

  // ---------- reconhecimento contínuo ----------

  /** Inserção efetiva na tiragem — usada tanto pelo caminho automático
   *  (alta confiança / confirmado pelo tarólogo) quanto pela seleção manual. */
  const insertDrawnCard = useCallback(async (
    card: CardRow,
    isReversed: boolean,
    source: SessionCardRow['source'],
    confidence: number,
  ) => {
    if (!s || !nextPosition) return
    const { data, error } = await supabase.from('session_cards').insert({
      session_id: s.id,
      position: nextPosition.index,
      card_id: card.id,
      is_reversed: isReversed,
      source,
      confidence,
    }).select().single()
    if (error || !data) return
    const row = data as SessionCardRow
    setDrawn(prev => [...prev, row].sort((a, b) => a.position - b.position))
    setBlocks(prev => [...prev, {
      id: row.id,
      position: row.position,
      html: mdBold(cardNarration(s, card, row.is_reversed, nextPosition, rt?.card_count ?? 1, rt?.duration_minutes ?? 50, scriptConfig)),
    }])
    setScanMsg(`✓ ${card.name}${row.is_reversed ? ' (invertida)' : ''} — posição ${nextPosition.index}`)
  }, [s, nextPosition, rt, scriptConfig])

  const confirmCard = useCallback(async (result: RecognitionResult) => {
    if (!s || !nextPosition) return
    const card = cardById.get(result.cardId)
    if (!card) return
    // evita duplicar a mesma carta na tiragem
    if (drawn.some(d => d.card_id === result.cardId)) {
      setScanMsg(`${card.name} já está na mesa — mostre a próxima carta`)
      return
    }
    const source: SessionCardRow['source'] = result.source === 'template' ? 'template' : 'camera'

    // baixa confiança: pausa a detecção e exige confirmação do tarólogo
    // antes de gravar a carta na tiragem (evita erro silencioso ao vivo).
    if (result.confidence < LOW_CONFIDENCE_THRESHOLD) {
      setScanning(false)
      setPending({ card, result, source })
      setScanMsg(`Confiança baixa (${Math.round(result.confidence * 100)}%) — confirme a carta detectada`)
      return
    }

    await insertDrawnCard(card, result.isReversed, source, result.confidence)
  }, [s, nextPosition, cardById, drawn, insertDrawnCard])

  const acceptPending = useCallback(async () => {
    if (!pending) return
    const { card, result, source } = pending
    setPending(null)
    await insertDrawnCard(card, result.isReversed, source, result.confidence)
  }, [pending, insertDrawnCard])

  const rejectPending = useCallback(() => {
    setPending(null)
    setScanMsg('Detecção descartada — mostre a carta novamente ou escolha manualmente')
    recogRef.current?.reset()
  }, [])

  useEffect(() => {
    if (!scanning) {
      if (scanTimerRef.current) { window.clearInterval(scanTimerRef.current); scanTimerRef.current = null }
      return
    }
    setScanMsg('Procurando carta na câmera…')
    recogRef.current?.reset()
    scanTimerRef.current = window.setInterval(async () => {
      const video = localRef.current
      const sourceVideo = scanSourceRef.current?.srcObject ? scanSourceRef.current : video
      const recog = recogRef.current
      if (!sourceVideo || !recog) return
      const hit = await recog.scan(sourceVideo)
      if (hit) await confirmCard(hit)
    }, 650)
    return () => { if (scanTimerRef.current) window.clearInterval(scanTimerRef.current) }
  }, [scanning, confirmCard])

  // para automaticamente quando a tiragem completa
  useEffect(() => {
    if (!nextPosition && positions.length > 0 && scanning) {
      setScanning(false)
      setScanMsg('Tiragem completa ✨')
    }
  }, [nextPosition, positions.length, scanning])

  // ---------- marcador privado de rolagem (mesmo navegador/dispositivo) ----------
  useEffect(() => {
    const el = tpScrollRef.current
    if (!tpOn || !el || !s || loadedSessionId !== s.id || s.status === 'done') return
    const key = bookmarkKey(s.created_by, s.id)
    let store: Storage
    try { store = window.localStorage } catch { return }
    el.scrollTop = Math.min(readBookmark(store, key), Math.max(0, el.scrollHeight - el.clientHeight))
    let pending: ReturnType<typeof setTimeout> | null = null
    const flush = () => {
      if (pending !== null) { clearTimeout(pending); pending = null }
      if (finishedBookmarkRef.current !== key) saveBookmark(store, key, el.scrollTop)
    }
    const onScroll = () => { if (pending === null) pending = setTimeout(flush, 250) }
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', flush)
    return () => {
      flush()
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
    }
  }, [tpOn, loadedSessionId, s?.id, s?.created_by, s?.status])

  // ---------- teleprompter: rolagem automática ----------
  useEffect(() => {
    if (!autoScroll) {
      if (scrollRaf.current) { cancelAnimationFrame(scrollRaf.current); scrollRaf.current = null }
      return
    }
    let last = performance.now()
    let pos = tpScrollRef.current?.scrollTop ?? 0 // posição em float (mobile arredonda scrollTop)
    const step = (now: number) => {
      const el = tpScrollRef.current
      if (el) {
        // se o tarólogo arrastou com o dedo, ressincroniza com a posição real
        if (Math.abs(el.scrollTop - pos) > 40) pos = el.scrollTop
        // ~5.2 palavras por linha média; converte WPM em px/s conforme fonte
        const lineHeight = tpFont * 1.55
        const pxPerSec = (wpm / 60 / 5.2) * lineHeight
        const max = el.scrollHeight - el.clientHeight
        pos = Math.min(max, pos + (pxPerSec * (now - last)) / 1000)
        // 'auto' = instantâneo: ignora qualquer scroll suave (que trava o iOS)
        el.scrollTo({ top: pos, behavior: 'auto' })
      }
      last = now
      scrollRaf.current = requestAnimationFrame(step)
    }
    scrollRaf.current = requestAnimationFrame(step)
    return () => { if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current) }
  }, [autoScroll, wpm, tpFont])

  // Ao entrar carta nova, o texto é ADICIONADO ao final sem mexer na rolagem:
  // a leitura continua exatamente de onde está (manual ou automática).

  const manualPick = async (card: CardRow, isReversed: boolean) => {
    setPickerOpen(false)
    await insertDrawnCard(card, isReversed, 'manual', 1)
  }

  const removeCard = async (row: SessionCardRow) => {
    await supabase.from('session_cards').delete().eq('id', row.id)
    setDrawn(prev => prev.filter(d => d.id !== row.id))
    setBlocks(prev => prev.filter(b => b.id !== row.id))
  }

  const toggleTrack = (kind: 'audio' | 'video') => {
    const st = streamRef.current
    if (!st) return
    const tracks = kind === 'audio' ? st.getAudioTracks() : st.getVideoTracks()
    tracks.forEach(t => { t.enabled = !t.enabled })
    if (kind === 'video') rawStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled })
    if (kind === 'audio') setMicOn(v => !v); else setCamOn(v => !v)
  }

  const flipCamera = async () => {
    if (cameraSwitching) return
    const currentRaw = rawStreamRef.current
    if (!currentRaw) return
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user'
    setCameraSwitching(true)
    setStageError(null)
    try {
      const nextVideoOnly = await getVideoForFacing(nextFacing)
      const nextVideoTrack = nextVideoOnly.getVideoTracks()[0]
      if (!nextVideoTrack) throw new Error('Câmera indisponível')
      nextVideoTrack.enabled = camOn

      currentRaw.getVideoTracks().forEach(t => t.stop())
      const nextRaw = new MediaStream([
        nextVideoTrack,
        ...currentRaw.getAudioTracks(),
      ])
      rawStreamRef.current = nextRaw
      setRawLocalStream(nextRaw)
      setCameraFacing(nextFacing)
      setBackgroundMsg(backgroundId ? 'Reaplicando fundo na nova câmera…' : '')
    } catch {
      setStageError('Não foi possível alternar a câmera neste dispositivo.')
    } finally {
      setCameraSwitching(false)
    }
  }

  const endSession = async () => {
    if (!s || ending) return
    const total = s.spread_card_count ?? rt?.card_count ?? positions.length
    const registered = new Set(drawn.filter(d=>d.position>=1 && d.position<=total).map(d=>d.position)).size
    const incomplete = total < 1 || registered < total
    const prompt = incomplete
      ? 'A tiragem ainda está incompleta (' + registered + '/' + (total || '?') + '). Encerrar como interrompida? As cartas já registradas serão preservadas e o convite será desativado. A consulta não será marcada como concluída.'
      : 'Encerrar a leitura? O guest link será desativado e o relatório final será gerado.'
    if (!window.confirm(prompt)) return
    setEnding(true)
    setStageError(null)
    try {
      const report = buildSessionReport(s, drawn, cardById, rt, scriptConfig)
      const partialReport = 'LEITURA INTERROMPIDA — ' + registered + '/' + (total || '?') + ' cartas registradas.\n\n' + report
      const { data: finished, error: finishError } = await supabase.from('sessions').update({
        status: incomplete ? 'canceled' : 'done', ended_at: new Date().toISOString(),
        guest_link_active: false, report_text: incomplete ? partialReport : report,
      }).eq('id', s.id).eq('status','live').select('id,status').maybeSingle()
      if (finishError || !finished) throw new Error('Encerramento não confirmado')
      // O encerramento no banco tem prioridade: uma falha no download não mantém o convite ativo.
      rtcRef.current?.notify('session-ended')
      if (recRef.current) {
        try { await stopRecording(true) } catch { /* falha local não impede encerramento */ }
      }
      const key = bookmarkKey(s.created_by, s.id)
      finishedBookmarkRef.current = key
      try { clearBookmark(window.localStorage, key) } catch { /* armazenamento indisponível */ }
      // Sessões interrompidas não alteram agendamento nem pagamento automaticamente.
      if (!incomplete && s.booking_id) {
        const {error: bookingError} = await supabase.from('consultation_bookings').update({ status: 'completed' }).eq('id', s.booking_id)
        if (bookingError) window.alert('A leitura foi encerrada, mas o agendamento não foi atualizado. Confira a agenda.')
      }
      nav('/historico/' + s.id)
    } catch {
      setStageError('Não foi possível confirmar o encerramento. Confira sua conexão e tente novamente.')
    } finally {
      setEnding(false)
    }
  }

  const admitGuest = async () => {
    if (!peerHere||!sessionId) return
    try{const result=await sessionChatApi(sessionId,undefined,'start');setClockStart(result.started_at);rtcRef.current?.notify('admitted',{at:Date.now(),started_at:result.started_at});void chat.refresh()}
    catch{setStageError('Não foi possível iniciar a consulta. Tente novamente.')}
  }

  const sendChat = async (file?:File) => {
    if (!guestAdmitted) return false
    const ok=await chat.send(chatDraft.trim().slice(0,500),file)
    if(ok){setChatDraft('');rtcRef.current?.notify('chat-updated',{})}
    return ok
  }

  if (loadError) return <div className="login-wrap"><div className="card stack" role="alert"><h2>Não foi possível abrir a sala</h2><p>Confira sua conexão e tente novamente.</p><button className="btn gold" onClick={()=>setLoadAttempt(v=>v+1)}>Tentar novamente</button><button className="btn ghost" onClick={()=>nav('/')}>Voltar ao painel</button></div></div>
  if (!s) return <div className="login-wrap"><div className="muted">Abrindo sala…</div></div>

  const guestLink = `${window.location.origin}/sala/${s.id}?t=${s.guest_token}`

  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <header className="topbar" style={{ position: 'static' }}>
        <div className="brand">
          <div aria-hidden="true" style={{fontSize:28,lineHeight:1}}>✦</div>
          <div>
            <div className="kicker">Sala {s.room_code} • {s.reading_type_name}</div>
            <h1 style={{ fontSize: 19 }}>{s.client_name}{s.second_person_name ? ` & ${s.second_person_name}` : ''}</h1>
          </div>
        </div>
        <span className={`badge ${peerHere ? 'live' : 'off'}`}>{!peerHere ? 'Aguardando consulente' : guestAdmitted ? 'Consulente conectado' : 'Consulente na sala de espera'}</span>
        <span className="badge gold">{rtcState === 'connected' ? 'Vídeo conectado' : `Conexão: ${rtcState}`}</span>
        <button className="btn ghost sm" onClick={()=>setVideoAttempt(v=>v+1)}>Reconectar vídeo</button>
        <button className="btn ghost sm" onClick={async () => { setLinkCopied(await copyToClipboard(guestLink)); setTimeout(() => setLinkCopied(false), 2000) }}>
          {linkCopied ? '✓ Copiado' : 'Copiar guest link'}
        </button>
        <button className="btn ghost sm" onClick={() => nav('/')}>← Painel</button>
      </header>

      <div className="room-shell">
        {/* ---------- Palco de vídeo + teleprompter ---------- */}
        <div className="video-stage" ref={stageRef}>
          {guestAdmitted&&<ConsultationTimer startedAt={chat.data?.started_at||clockStart} delta={chat.clockDelta}/ >}
          <video ref={remoteRef} className="remote" autoPlay playsInline />
          {!peerHere && (
            <div className="waiting">
              <div style={{ fontSize: 34 }}>🕯️</div>
              <div>Aguardando {s.client_name.split(' ')[0]} solicitar entrada…</div>
            </div>
          )}
          {peerHere && !guestAdmitted && (
            <div className="waiting admission-waiting">
              <div style={{ fontSize: 34 }}>🔔</div>
              <strong>{s.client_name.split(' ')[0]} está na sala de espera.</strong>
              <span>Admita quando estiver preparado para iniciar o atendimento.</span>
              <button className="btn gold sm" type="button" onClick={admitGuest}>Iniciar Consulta</button>
            </div>
          )}

          {tpOn && (
            <div className="tp-overlay">
              <div className="tp-toolbar">
                <button className={autoScroll ? 'on' : ''} onClick={() => setAutoScroll(v => !v)}>{autoScroll ? '⏸ Pausar rolagem' : '▶ Rolagem automática'}</button>
                <span className="sp">Velocidade</span>
                <button onClick={() => setWpm(w => Math.max(70, w - 15))}>−</button>
                <span className="sp">{wpm} wpm</span>
                <button onClick={() => setWpm(w => Math.min(280, w + 15))}>+</button>
                <span className="sp">Fonte</span>
                <button onClick={() => setTpFont(f => Math.max(15, f - 2))}>A−</button>
                <button onClick={() => setTpFont(f => Math.min(40, f + 2))}>A+</button>
                <button onClick={() => setTpOn(false)}>Ocultar</button>
                <span className="tp-spacer" />
                <button
                  className="tp-icon-btn"
                  onClick={flipCamera}
                  disabled={cameraSwitching}
                  title={cameraFacing === 'user' ? 'Usar câmera traseira' : 'Usar câmera frontal'}
                >
                  {cameraSwitching ? '…' : '🔄'}
                </button>
              </div>
              <div className="tp-scroll" ref={tpScrollRef} style={{ ['--tp-font' as any]: `${tpFont}px` }}>
                {blocks.map(b => (
                  <div key={b.id}>
                    {typeof b.position === 'number' && (
                      <p className="tp-pos">— Posição {b.position} —</p>
                    )}
                    {b.html.split('\n\n').map((par, i) => (
                      <p key={i} dangerouslySetInnerHTML={{ __html: par }} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!tpOn && (
            <button className="btn sm gold" style={{ position: 'absolute', top: 12, right: 12, zIndex: 7 }} onClick={() => setTpOn(true)}>
              Mostrar teleprompter
            </button>
          )}

          <video ref={localRef} className="local" autoPlay playsInline muted />
          <video ref={scanSourceRef} style={{ display: 'none' }} autoPlay playsInline muted />

          <div className="controls-bar">
            <div className="ctrl-group">
              <button className={`ctrl ${micOn ? '' : 'off'}`} onClick={() => toggleTrack('audio')} title="Microfone">{micOn ? '🎙️' : '🔇'}</button>
              <button className={`ctrl ${camOn ? '' : 'off'}`} onClick={() => toggleTrack('video')} title="Câmera">{camOn ? '📷' : '🚫'}</button>
              <button className={`ctrl ${chatOpen ? 'on-gold' : ''}`} onClick={() => setChatOpen(v => !v)} title="Chat da consulta" aria-label={"Chat da consulta, "+chat.unread+" não lidas"} style={{position:"relative"}}>💬{chat.unread>0&&<span className="chat-unread">{chat.unread>99?"99+":chat.unread}</span>}</button>
              <button
                className={`ctrl ${recording ? 'off' : ''}`}
                onClick={toggleRecording}
                disabled={recPreparing || (!recording && !recordingAllowed)}
                title={recording ? 'Parar gravação e baixar vídeo' : recordingAllowed ? 'Gravar consulta (1080x1920)' : 'Aguardando autorização do consulente'}
              >
                {recording ? '⏺' : '🎬'}
              </button>
            </div>
            <div className="ctrl-group">
              <button
                className={`ctrl ${scanning ? 'on-gold' : ''}`}
                onClick={() => setScanning(v => !v)}
                disabled={!nextPosition}
                title={scanning ? 'Parar detecção de carta' : 'Detectar carta na câmera'}
              >
                🃏
              </button>
              <button
                className="ctrl"
                onClick={() => setPickerOpen(true)}
                disabled={!nextPosition}
                title="Escolher carta manualmente"
              >
                ✋
              </button>
              <button className="ctrl" onClick={toggleFull} title={isFull ? 'Sair da tela cheia' : 'Tela cheia'}>
                {isFull ? '🗗' : '⛶'}
              </button>
              <button className="ctrl end" onClick={endSession} disabled={ending} title={nextPosition ? 'Encerrar como interrompida' : 'Encerrar consulta'}>{ending ? 'Encerrando…' : 'Encerrar leitura'}</button>
            </div>
          </div>
          <SessionChat open={chatOpen} side="host" messages={chat.data?.messages??[]} busy={chat.busy} error={chat.error} onDownload={id=>void chat.download(id)} draft={chatDraft} setDraft={setChatDraft} onSend={sendChat} onClose={() => setChatOpen(false)} disabled={!guestAdmitted}/>
          {recording && (
            <div className="stage-tag" style={{ top: 'auto', bottom: 76, left: 12, background: 'rgba(235,34,63,0.85)' }}>
              ⏺ GRAVANDO — o download começa ao parar/encerrar
            </div>
          )}
          {scanning && (
            <div className="stage-tag" style={{ top: 'auto', bottom: 76, right: 12, left: 'auto', background: 'rgba(250,175,24,0.92)', color: '#402c00' }}>
              🃏 {scanMsg}
            </div>
          )}

          {stageError && (
            <div className="stage-alert alert err" role="alert">
              <span style={{ flex: 1 }}>{stageError}</span>
              <button className="btn ghost sm" onClick={() => setStageError(null)}>Fechar</button>
            </div>
          )}

          {pending && (
            <div className="confirm-banner" role="alert" style={stageError ? { top: 84 } : undefined}>
              <img
                className="confirm-thumb"
                src={cardImageUrl(pending.card)}
                alt=""
                style={pending.result.isReversed ? { transform: 'rotate(180deg)' } : undefined}
              />
              <div className="confirm-info">
                <div className="confirm-title">
                  Confirmar carta? <strong>{pending.card.name}{pending.result.isReversed ? ' (invertida)' : ''}</strong>
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Confiança da detecção: {Math.round(pending.result.confidence * 100)}%. Confirme se estiver correta ou escolha manualmente.
                </div>
                <div className="confirm-actions">
                  <button className="btn sm gold" onClick={acceptPending}>✓ Confirmar</button>
                  <button className="btn ghost sm" onClick={rejectPending}>Não é essa</button>
                  <button className="btn ghost sm" onClick={() => { setPending(null); setPickerOpen(true) }}>Escolher manualmente</button>
                </div>
              </div>
            </div>
          )}

          {/* dentro do palco para funcionar também em tela cheia nativa */}
          {pickerOpen && <CardPicker cards={cards} onClose={() => setPickerOpen(false)} onPick={manualPick} />}
        </div>

        {/* ---------- Painel lateral ---------- */}
        <aside className="side-panel">
          {declaredRelationships.length > 0 && (
            <section className="card stack" style={{ padding: 18 }}>
              <div className="kicker">Contexto declarado · privado</div>
              <h2 style={{ fontSize: 20 }}>Vínculos da consulta</h2>
              <p className="muted" style={{ fontSize: 12 }}>Referências do cadastro, não revelações sobre outras pessoas. Pergunte se deseja abordar cada assunto.</p>
              {declaredRelationships.map(group => (
                <div key={group.label}>
                  <strong>{group.label}</strong>
                  <p className="muted">{group.relationships.join(' · ')}</p>
                  <p>{group.question}</p>
                </div>
              ))}
            </section>
          )}
          <div className="card stack" style={{ padding: 18 }}>
            <div>
              <div className="kicker">Filtro de fundo</div>
              <h2 style={{ fontSize: 20 }}>Fundo virtual</h2>
            </div>
            <div className="bg-picker">
              <button
                className={`bg-option ${!backgroundId ? 'sel' : ''}`}
                onClick={() => setBackgroundId('')}
                disabled={backgroundBusy}
              >
                <span className="bg-none">Sem filtro</span>
                <strong>Original</strong>
              </button>
              {virtualBackgrounds.map(bg => (
                <button
                  key={bg.id}
                  className={`bg-option ${backgroundId === bg.id ? 'sel' : ''}`}
                  onClick={() => setBackgroundId(bg.id)}
                  disabled={backgroundBusy}
                >
                  {bg.type === 'video'
                    ? <video src={bg.src} muted playsInline loop autoPlay preload="metadata" />
                    : <img src={bg.src} alt="" />}
                  <strong>{bg.name}</strong>
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12 }}>
              O recorte preserva o tarólogo e troca apenas o fundo. Se for usar reconhecimento de cartas, o sistema continua lendo a câmera original.
            </p>
            {backgroundMsg && <div className={`detect-status ${backgroundBusy ? 'scanning' : ''}`}>{backgroundMsg}</div>}
          </div>

          <div className="card stack" style={{ padding: 18 }}>
            <div className="session-row">
              <div className="grow">
                <div className="kicker">Reconhecimento</div>
                <h2 style={{ fontSize: 20 }}>Cartas na câmera</h2>
              </div>
            </div>
            <div className={`detect-status ${scanning ? 'scanning' : ''}`}>{scanMsg}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className={`btn sm ${scanning ? 'danger' : 'gold'}`} onClick={() => setScanning(v => !v)} disabled={!nextPosition}>
                {scanning ? '⏹ Parar detecção' : '📷 Detectar carta'}
              </button>
              <button className="btn ghost sm" onClick={() => setPickerOpen(true)} disabled={!nextPosition}>✋ Escolher manualmente</button>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>
              Mostre a carta para a SUA câmera, bem iluminada e de frente. Vision Mark primeiro; se não achar, o sistema compara com as artes oficiais. Você sempre pode corrigir manualmente.
            </p>
          </div>

          <div className="card stack" style={{ padding: 18 }}>
            <div className="kicker">Tiragem — {positions.filter(p=>drawn.some(d=>d.position===p.index)).length}/{positions.length || '?'}</div>
            <p className="muted" role="status">{nextPosition ? "Aguardando carta "+nextPosition.index+" · "+positions.filter(p=>!drawn.some(d=>d.position===p.index)).length+" pendentes" : positions.length ? "Tiragem completa. Você já pode encerrar a leitura." : "Carregando modalidade…"}</p>
            <div className="spread-track">
              {positions.map(p => {
                const dc = drawn.find(d => d.position === p.index)
                const card = dc ? cardById.get(dc.card_id) : null
                const isCurrent = nextPosition?.index === p.index
                return (
                  <div key={p.index} className={`pos-chip ${dc ? 'filled' : ''} ${isCurrent ? 'current' : ''}`}>
                    <span className="n">{p.index}</span>
                    {card && <img src={cardImageUrl(card)} alt="" style={dc!.is_reversed ? { transform: 'rotate(180deg)' } : undefined} />}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        {card ? <>{card.name}{dc!.is_reversed && <span className="rev"> • INVERTIDA</span>}</> : <>Pendente · {p.description}</>}
                      </div>
                    </div>
                    {dc && <button className="btn ghost sm" style={{ padding: '3px 10px' }} title="Remover" onClick={() => removeCard(dc)}>✕</button>}
                  </div>
                )
              })}
            </div>
          </div>
        </aside>
      </div>

      <AmbientPlayer compact />

    </div>
  )
}
