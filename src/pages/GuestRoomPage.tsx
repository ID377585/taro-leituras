import {validWaitingLogo} from '../services/waitingLogo'
import {captureGuestLocation} from '../components/GuestLocationCapture'
import GuestCardDrawer from '../components/GuestCardDrawer'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { attachStream, getCamera, RtcSession } from '../services/webrtc'
import { googleReviewUrl } from '../services/googleReviewUrl'
import { useFullscreen } from '../hooks/useFullscreen'
import SessionChat, {ConsultationTimer} from '../components/SessionChat'
import {usePrivateSessionChat,sessionChatApi} from '../services/privateSessionChat'

type Stage = 'checking' | 'unavailable' | 'invalid' | 'early' | 'lobby' | 'live' | 'ended'
type GuestInfo = {
  reading_type: string
  client_first_name: string
  room_code: string
  scheduled_at?: string | null
  practitioner_name?: string | null
  review_url?: string | null
  waiting_logo?: string | null
}

const formatDate = (value: string) => new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
}).format(new Date(value))

const formatRemaining = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${String(m).padStart(2,'0')}min`
  return `${m}min ${String(s).padStart(2,'0')}s`
}

export default function GuestRoomPage() {
  const { sessionId } = useParams()
  const [params] = useSearchParams()
  const token = params.get('t') ?? ''
  const [stage, setStage] = useState<Stage>('checking')
  const [reviewSeconds, setReviewSeconds] = useState(10)
  const [reviewCanceled, setReviewCanceled] = useState(false)
  const reviewLinkRef = useRef<HTMLAnchorElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [accessMessage, setAccessMessage] = useState('')
  const [scheduledAt, setScheduledAt] = useState<string | null>(null)
  const [info, setInfo] = useState<GuestInfo | null>(null)
  const [logoError,setLogoError]=useState(false)
  useEffect(()=>{setLogoError(false)},[info?.waiting_logo,sessionId,token])
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [peerHere, setPeerHere] = useState(false)
  const [admitted, setAdmitted] = useState(false)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [locationStatus,setLocationStatus]=useState('')
  const locationAttempt=useRef(false)
  useEffect(()=>{setLocationStatus('');locationAttempt.current=false},[sessionId,token])
  const joiningRef = useRef(false)
  const [preflight, setPreflight] = useState<'idle' | 'checking' | 'ready' | 'error'>('idle')
  const [preflightDetails, setPreflightDetails] = useState<{camera:boolean;microphone:boolean;speaker:boolean;network:boolean;latency:number|null}>({
    camera:false,microphone:false,speaker:false,network:false,latency:null,
  })
  const [rtcState, setRtcState] = useState<RTCPeerConnectionState | 'connecting'>('connecting')
  const [revealedCards, setRevealedCards] = useState<Array<{id:string;position:number;name:string;isReversed:boolean;imageUrl:string}>>([])
  const [now, setNow] = useState(Date.now())
  const [chatOpen, setChatOpen] = useState(false)
  const [chatDraft, setChatDraft] = useState('')
  const chat=usePrivateSessionChat(sessionId,token,'guest',stage==='live',chatOpen)
  const chatRefreshRef=useRef(chat.refresh)
  chatRefreshRef.current=chat.refresh
  const lastChatSignal=useRef(0)
  const [clockStart,setClockStart]=useState<string|null>(null)
  useEffect(()=>{setClockStart(null)},[sessionId,token])
  const localRef = useRef<HTMLVideoElement>(null)
  const remoteRef = useRef<HTMLVideoElement>(null)
  const rtcRef = useRef<RtcSession | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const previewStreamRef = useRef<MediaStream | null>(null)
  const activeStreamRef = useRef<MediaStream | null>(null)
  const { isFull, toggle: toggleFull } = useFullscreen(stageRef)

  useEffect(() => {
    if (!scheduledAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [scheduledAt])

  useEffect(() => {
    if (stage !== 'early' || !scheduledAt) return
    const opensAt = new Date(scheduledAt).getTime() - 30 * 60 * 1000
    const delay = Math.max(1000, opensAt - Date.now() + 1200)
    const timer = window.setTimeout(() => window.location.reload(), delay)
    return () => window.clearTimeout(timer)
  }, [stage, scheduledAt])

  const remaining = useMemo(() => scheduledAt ? new Date(scheduledAt).getTime() - now : null, [scheduledAt, now])

  useEffect(() => {
    if (!sessionId || !token) { setStage('invalid'); return }
    let active = true
    setStage('checking')
    setInfo(null)
    setAccessMessage('')
    supabase.functions.invoke('guest-access', { body: { session_id: sessionId, token } }).then(({ data, error }) => {
      if (!active) return
      if (error || !data || data.reason === 'unavailable' || data.reason === 'rate_limited') {
        setAccessMessage(data?.reason === 'rate_limited' ? 'Muitas tentativas recentes. Aguarde um minuto e tente novamente.' : 'Não foi possível verificar o convite agora. Confira a conexão e tente novamente.')
        setStage('unavailable')
        return
      }
      if (data.scheduled_at) setScheduledAt(data.scheduled_at)
      if (!data.ok) {
        const reason = String(data.reason ?? '')
        if (reason === 'early' && data.scheduled_at) {
          setInfo(data as GuestInfo)
          setStage('early')
          return
        }
        const endedReasons = new Set(['done', 'ended', 'closed', 'inactive', 'expired', 'link_inactive'])
        if (endedReasons.has(reason)) setInfo(data as GuestInfo)
        setStage(endedReasons.has(reason) ? 'ended' : 'invalid')
        return
      }
      setInfo(data as GuestInfo)
      setStage('lobby')
    }).catch(() => { if (active) { setAccessMessage('Falha temporária de conexão. Tente novamente.'); setStage('unavailable') } })
    return () => { active = false }
  }, [sessionId, token, attempt])

  const reviewUrl = stage === 'ended' ? googleReviewUrl(info?.review_url) : null
  useEffect(() => {
    if (!reviewUrl || reviewCanceled) return
    setReviewSeconds(10)
    const started = Date.now()
    const timer = window.setInterval(()=>{
      const left = Math.max(0,10-Math.floor((Date.now()-started)/1000))
      setReviewSeconds(left)
      if(left===0){window.clearInterval(timer);reviewLinkRef.current?.click()}
    },200)
    return ()=>window.clearInterval(timer)
  },[reviewUrl,reviewCanceled])

  useEffect(() => () => {
    void rtcRef.current?.stop()
    previewStreamRef.current?.getTracks().forEach(t => t.stop())
    activeStreamRef.current?.getTracks().forEach(t => t.stop())
  }, [])

  useEffect(() => { attachStream(localRef.current, localStream) }, [localStream, stage])
  useEffect(() => { attachStream(remoteRef.current, remoteStream) }, [remoteStream, stage, peerHere, admitted])
  useEffect(() => { if (preflight === 'ready') attachStream(previewRef.current, previewStreamRef.current) }, [preflight])

  const playSpeakerTest = async () => {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return false
    const ctx = new AudioCtx()
    try {
      await ctx.resume()
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      gain.gain.value = 0.06
      oscillator.frequency.value = 660
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start()
      oscillator.stop(ctx.currentTime + 0.18)
      await new Promise(resolve => window.setTimeout(resolve, 220))
      return true
    } catch {
      return false
    } finally {
      void ctx.close().catch(() => {})
    }
  }

  const testDevices = async (shareLocation:boolean) => {
    setPreflight('checking')
    setJoinError(null)
    setPreflightDetails({camera:false,microphone:false,speaker:false,network:false,latency:null})
    try {
      previewStreamRef.current?.getTracks().forEach(t => t.stop())
      const stream = await getCamera()
      previewStreamRef.current = stream
      const camera = stream.getVideoTracks().some(t => t.readyState === 'live')
      const microphone = stream.getAudioTracks().some(t => t.readyState === 'live')
      const start = performance.now()
      const response = await fetch('/index.html?preflight=' + Date.now(), { cache: 'no-store' })
      const latency = Math.round(performance.now() - start)
      const network = navigator.onLine && response.ok
      const speaker = await playSpeakerTest()
      setPreflightDetails({camera,microphone,speaker,network,latency})
      if (!camera || !microphone || !network) throw new Error('preflight')
      setPreflight('ready')
      await join(stream,shareLocation)
    } catch {
      setPreflight('error')
      setJoinError('O teste encontrou um problema. Confira câmera, microfone, som e conexão e tente novamente.')
    }
  }

  const join = async (testedStream?: MediaStream,shareLocation=false) => {
    if (joiningRef.current) return
    joiningRef.current = true
    setJoining(true)
    setJoinError(null)
    setAdmitted(false)
    try {
      const stream = testedStream || previewStreamRef.current || (activeStreamRef.current?.getTracks().every(t=>t.readyState==='live') ? activeStreamRef.current : null) || await getCamera()
      previewStreamRef.current = null
      activeStreamRef.current = stream
      setLocalStream(stream)
      await rtcRef.current?.stop()
      setPeerHere(false)
      setRemoteStream(null)
      setRtcState('connecting')
      const rtc = new RtcSession(`${sessionId}:${token.slice(0, 12)}`, 'guest', {
        onRemoteStream: s => setRemoteStream(s),
        onPeerJoined: () => { setPeerHere(true); rtcRef.current?.notify('guest-ready', { at: Date.now() }) },
        onPeerLeft: () => { setPeerHere(false); setAdmitted(false); setRemoteStream(null); void rtcRef.current?.replaceLocalStream(new MediaStream()) },
        onState: state => setRtcState(state),
      })
      rtcRef.current = rtc
      rtc.onEvent('admitted', async (payload) => {
        if(typeof payload?.started_at==='string')setClockStart(payload.started_at)
        try { await rtc.replaceLocalStream(stream); setAdmitted(true); rtc.notify('guest-admitted-ack', { at: Date.now() }) }
        catch { setJoinError('Não foi possível ativar o vídeo. Tente reconectar.'); setAdmitted(false) }
      })
      rtc.onEvent('chat-updated',()=>{if(Date.now()-lastChatSignal.current>=1000){lastChatSignal.current=Date.now();void chatRefreshRef.current()}})
      rtc.onEvent('session-ended', () => {
        stream.getTracks().forEach(t => t.stop())
        void rtc.stop()
        setInfo(prev=>prev ? {...prev,review_url:null} : null)
        setAttempt(n=>n+1)
      })
      rtc.onEvent('cards-state', payload => {
        const cards = Array.isArray(payload?.cards) ? payload.cards : []
        setRevealedCards(cards.filter((card: any) =>
          card && typeof card.id === 'string' && typeof card.name === 'string'
          && typeof card.position === 'number' && typeof card.imageUrl === 'string'
        ).slice(0, 15))
      })
      await rtc.start(new MediaStream())
      rtc.notify('guest-ready', { at: Date.now() })
      setStage('live')
      if(sessionId&&shareLocation&&!locationAttempt.current){locationAttempt.current=true;void captureGuestLocation(sessionId,token).then(setLocationStatus)}
    } catch {
      await rtcRef.current?.stop().catch(()=>{})
      rtcRef.current = null
      setJoinError('Não foi possível entrar na sala. Verifique câmera, microfone e conexão e tente novamente.')
    } finally {
      joiningRef.current = false
      setJoining(false)
    }
  }

  const toggle = (kind: 'audio' | 'video') => {
    if (!localStream) return
    const tracks = kind === 'audio' ? localStream.getAudioTracks() : localStream.getVideoTracks()
    tracks.forEach(t => { t.enabled = !t.enabled })
    if (kind === 'audio') setMicOn(v => !v); else setCamOn(v => !v)
  }

  const sendChat = async (file?:File) => {
    if (!admitted) return false
    const ok=await chat.send(chatDraft.trim().slice(0,500),file)
    if(ok){setChatDraft('');rtcRef.current?.notify('chat-updated',{})}
    return ok
  }

  if (stage === 'checking') return <div className="login-wrap"><div className="muted">Verificando seu convite…</div></div>

  if (stage === 'early') {
    return <div className="login-wrap"><div className="card login-card stack">
      <div aria-hidden="true" style={{fontSize:40,lineHeight:1}}>✦</div>
      <div className="kicker">Sala de espera</div>
      <h2>Olá, {info?.client_first_name || 'consulente'} ✨</h2>
      <p className="muted">Sua consulta com <strong>{info?.practitioner_name || 'o profissional responsável'}</strong> está confirmada.</p>
      <div className="alert info">
        <strong>{info?.reading_type || 'Leitura'}</strong><br/>
        {scheduledAt ? formatDate(scheduledAt) : 'Horário confirmado'}
      </div>
      {remaining !== null && <div className="consultation-countdown" aria-live="polite">
        <span>O atendimento começa em</span><strong>{formatRemaining(remaining)}</strong>
      </div>}
      <p className="muted">A sala libera automaticamente 30 minutos antes. Você pode deixar esta tela aberta.</p>
    </div></div>
  }

  if (stage === 'unavailable') {
    return <div className="login-wrap"><div className="card login-card stack">
      <h2>Não foi possível verificar o convite</h2>
      <p className="muted" role="alert">{accessMessage}</p>
      <button className="btn gold" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button>
    </div></div>
  }

  if (stage === 'invalid') {
    return <div className="login-wrap"><div className="card login-card stack">
      <div aria-hidden="true" style={{fontSize:40,lineHeight:1}}>✦</div>
      <h2>Link inválido ou expirado</h2>
      <p className="muted">Este convite não está mais ativo. Entre em contato com o profissional responsável pela sua consulta para receber um novo acesso.</p>
    </div></div>
  }

  if (stage === 'ended') {
    return <div className="login-wrap"><div className="card login-card stack ended-card">
      <div className="fade-up d1" aria-hidden="true" style={{fontSize:42,lineHeight:1}}>✦</div>
      <h2 className="fade-up d2">Gratidão pela sua presença</h2>
      <p className="muted fade-up d3">Sua leitura com <strong>{info?.practitioner_name || 'o profissional responsável'}</strong> foi encerrada. Espero que a experiência tenha trago clareza e novas perspectivas.</p>
      {reviewUrl && <div className="stack fade-up d5" style={{gap:8}}>
        <a ref={reviewLinkRef} className="btn gold" href={reviewUrl} rel="noreferrer" referrerPolicy="no-referrer">Avaliar meu atendimento</a>
        {!reviewCanceled && <><div role="status"><p className="muted">Redirecionamento para o Google Maps em segundos</p><strong style={{display:"block",fontSize:32,fontVariantNumeric:"tabular-nums"}}>{reviewSeconds}</strong></div><button className="btn ghost sm" onClick={()=>setReviewCanceled(true)} aria-label="Permanecer nesta página">Agora não</button></>}
      </div>}
      <p className="muted fade-up d6" style={{fontSize:12.5}}>Obrigado pela confiança.<br/><strong>Tarô Leituras</strong></p>
    </div></div>
  }

  if (stage === 'lobby') {
    return <div className="login-wrap"><div className="card login-card stack">
      <div aria-hidden="true" style={{fontSize:40,lineHeight:1}}>✦</div>
      <div className="kicker">Sala de espera personalizada</div>
      <h2>Olá, {info?.client_first_name || 'consulente'} ✨</h2>
      <p className="muted">Atendimento com <strong>{info?.practitioner_name || 'seu profissional'}</strong>.</p>
      <div className="alert info">
        <strong>{info?.reading_type}</strong>
        {scheduledAt && <><br/>{formatDate(scheduledAt)}{remaining !== null && remaining > 0 ? ` · começa em ${formatRemaining(remaining)}` : ''}</>}
      </div>
      {joinError && <div className="alert err" role="alert">{joinError}</div>}
      <div className="stack" style={{gap:10}}>
        <p className="muted" style={{fontSize:12}}>O navegador solicitará as permissões de câmera, microfone e localização, quando necessárias. A localização de entrada é opcional e fica no histórico privado da consulta. Permissões já concedidas podem ser reutilizadas. Se não quiser compartilhar a localização, recuse a solicitação do navegador; sua consulta continuará normalmente.</p>
        <button className="btn gold" onClick={() => void testDevices(true)} disabled={preflight === 'checking' || joining}>
          {preflight === 'checking' ? 'Preparando sua consulta…' : 'Iniciar minha Consulta'}
        </button>
        {(preflight === 'ready' || preflight === 'error') && <div className="connection-check-grid" role="status">
          <span data-ok={preflightDetails.camera}>Câmera {preflightDetails.camera ? '✓' : '—'}</span>
          <span data-ok={preflightDetails.microphone}>Microfone {preflightDetails.microphone ? '✓' : '—'}</span>
          <span data-ok={preflightDetails.speaker}>Alto-falante {preflightDetails.speaker ? '✓' : '—'}</span>
          <span data-ok={preflightDetails.network}>Conexão {preflightDetails.network ? `✓ ${preflightDetails.latency ?? 0} ms` : '—'}</span>
        </div>}
        {preflight === 'ready' && <video ref={previewRef} autoPlay playsInline muted style={{width:'100%',maxHeight:240,objectFit:'cover',borderRadius:12,background:'#123'}} />}
        {joining && <p role="status">Entrando na sala de espera…</p>}
        <p className="muted" style={{fontSize:12}}>Ao clicar no botão acima você entrará automaticamente na sala de espera. A consulta de Tarot só iniciará quando seu áudio e vídeo forem aceitos para o uso na Video Chamada.</p>
      </div>
    </div></div>
  }

  return <div className="guest-shell">
    <div className="guest-header">
      <div aria-hidden="true" style={{fontSize:28,lineHeight:1}}>✦</div>
      <div><div className="kicker">{info?.practitioner_name || 'Consulta online'}</div><h2 style={{fontSize:22}}>{info?.reading_type}</h2></div>
    </div>
    <p className="muted" role="status" style={{textAlign:'center',padding:'8px 12px'}}>
      {!admitted ? 'Você está na sala de espera. Aguarde o profissional admitir sua entrada.' :
        rtcState === 'connected' ? 'Conexão de vídeo estabelecida' :
        rtcState === 'failed' || rtcState === 'disconnected' ? 'A conexão caiu. O sistema está tentando recuperar automaticamente.' :
        'Preparando a conexão segura de vídeo…'}
    </p>
    {joinError && <div className="alert err" role="alert">{joinError}</div>}
    {(rtcState === 'failed' || rtcState === 'disconnected' || !!joinError) && <div className="reconnect-help">
      <span>Se não voltar sozinho em alguns segundos, confira seu 4G/Wi-Fi e toque em reconectar.</span>
      <button className="btn ghost sm" onClick={() => void join()} disabled={joining}>Reconectar videochamada</button>
    </div>}
    <div className="video-stage" style={{flex:1}} ref={stageRef}>
          {admitted&&<ConsultationTimer startedAt={chat.data?.started_at||clockStart} delta={chat.clockDelta}/ >}
      <video ref={remoteRef} className="remote" autoPlay playsInline muted={!admitted} style={!admitted ? {visibility:'hidden'} : undefined}/>
      {locationStatus&&<small className="guest-location-status" role="status">{locationStatus}</small>}
      {!admitted ? <div className="waiting">
        <div className="guest-waiting-content">
          <div className="guest-waiting-orbit">
            <span className="guest-waiting-halo" aria-hidden="true"/>
            {validWaitingLogo(info?.waiting_logo)&&!logoError?<img className="guest-waiting-logo" src={info.waiting_logo} alt={'Logomarca de '+(info.practitioner_name||'seu profissional')} onError={()=>setLogoError(true)}/>:<div className="guest-waiting-brand" aria-hidden="true">✦</div>}
          </div>
          <span className="guest-waiting-spinner" aria-hidden="true"/>
          <div className="guest-waiting-copy"><strong>Entrada solicitada</strong><span>Aguarde {info?.practitioner_name || 'o profissional'} admitir você.</span></div>
        </div>
      </div> : (!peerHere || !remoteStream) && <div className="waiting">
        <div style={{fontSize:34}}>🔮</div><div>{peerHere ? 'Reconectando o vídeo do profissional…' : 'Aguardando o profissional voltar à sala…'}</div>
      </div>}
      <video ref={localRef} className="local" autoPlay playsInline muted />
      {admitted && <GuestCardDrawer key={sessionId} cards={revealedCards}/>}
      <div className="controls-bar">
        <button className={`ctrl ${micOn ? '' : 'off'}`} onClick={() => toggle('audio')} title="Microfone">{micOn ? '🎙️' : '🔇'}</button>
        <button className={`ctrl ${camOn ? '' : 'off'}`} onClick={() => toggle('video')} title="Câmera">{camOn ? '📷' : '🚫'}</button>
        <button className={`ctrl ${chatOpen ? 'on-gold' : ''}`} onClick={() => setChatOpen(v => !v)} title="Chat da consulta" aria-label={"Chat da consulta, "+chat.unread+" não lidas"} style={{position:"relative"}}>💬{chat.unread>0&&<span className="chat-unread">{chat.unread>99?"99+":chat.unread}</span>}</button>
        <button className="ctrl" onClick={toggleFull} title={isFull ? 'Sair da tela cheia' : 'Tela cheia'}>{isFull ? '🗗' : '⛶'}</button>
      </div>
      <SessionChat open={chatOpen} side="guest" messages={chat.data?.messages??[]} busy={chat.busy} error={chat.error} onDownload={id=>void chat.download(id)} draft={chatDraft} setDraft={setChatDraft} onSend={sendChat} onClose={() => setChatOpen(false)} disabled={!admitted}/>
    </div>
  </div>
}
