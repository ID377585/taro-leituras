import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { attachStream, getCamera, RtcSession } from '../services/webrtc'
import { useFullscreen } from '../hooks/useFullscreen'

type Stage = 'checking' | 'invalid' | 'early' | 'lobby' | 'live' | 'ended'

const GOOGLE_REVIEW_URL = 'https://www.google.com/maps/place/Tar%C3%B3logo+Patrick+Fernandez+-+Especialista+em+Uni%C3%A3o+de+Casal/@-23.5707545,-46.6655141,943m/data=!3m1!1e3!4m16!1m9!3m8!1s0x94ce55a13516cbcf:0xda1fbc7dc35d8e13!2sTar%C3%B3logo+Patrick+Fernandez+-+Especialista+em+Uni%C3%A3o+de+Casal!8m2!3d-23.5707545!4d-46.6629392!9m1!1b1!16s%2Fg%2F11ty7_hzsp!3m5!1s0x94ce55a13516cbcf:0xda1fbc7dc35d8e13!8m2!3d-23.5707545!4d-46.6629392!16s%2Fg%2F11ty7_hzsp?entry=ttu&g_ep=EgoyMDI2MDYyOS4wIKXMDSoASAFQAw%3D%3D'

export default function GuestRoomPage() {
  const { sessionId } = useParams()
  const [params] = useSearchParams()
  const token = params.get('t') ?? ''
  const [stage, setStage] = useState<Stage>('checking')
  const [scheduledAt, setScheduledAt] = useState<string | null>(null)
  const [info, setInfo] = useState<{ reading_type: string; client_first_name: string; room_code: string } | null>(null)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [peerHere, setPeerHere] = useState(false)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [preflight, setPreflight] = useState<'idle' | 'checking' | 'ready' | 'error'>('idle')
  const [rtcState, setRtcState] = useState<RTCPeerConnectionState | 'connecting'>('connecting')
  const [revealedCards, setRevealedCards] = useState<Array<{id:string;position:number;name:string;isReversed:boolean;imageUrl:string}>>([])
  const localRef = useRef<HTMLVideoElement>(null)
  const remoteRef = useRef<HTMLVideoElement>(null)
  const rtcRef = useRef<RtcSession | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const previewStreamRef = useRef<MediaStream | null>(null)
  const activeStreamRef = useRef<MediaStream | null>(null)
  const { isFull, toggle: toggleFull } = useFullscreen(stageRef)

  useEffect(() => {
    if (!sessionId || !token) { setStage('invalid'); return }
    supabase.rpc('get_guest_session', { p_session_id: sessionId, p_token: token }).then(({ data, error }) => {
      if (error || !data) { setStage('invalid'); return }
      if (!data.ok) {
        const reason = String(data.reason ?? '')
        if (reason === 'early' && data.scheduled_at) {
          setScheduledAt(data.scheduled_at)
          setInfo(data)
          setStage('early')
          return
        }
        // leitura já encerrada: mostra o agradecimento (com convite à avaliação)
        const endedReasons = new Set(['done', 'ended', 'closed', 'inactive', 'expired', 'link_inactive'])
        setStage(endedReasons.has(reason) ? 'ended' : 'invalid')
        return
      }
      setInfo(data)
      setStage('lobby')
    })
  }, [sessionId, token])

  // cleanup ao sair da página
  useEffect(() => () => {
    rtcRef.current?.stop()
    previewStreamRef.current?.getTracks().forEach(t => t.stop())
    activeStreamRef.current?.getTracks().forEach(t => t.stop())
  }, [])

  // prende os streams nos elementos de vídeo sempre que mudarem/montarem
  useEffect(() => { attachStream(localRef.current, localStream) }, [localStream, stage])
  useEffect(() => { attachStream(remoteRef.current, remoteStream) }, [remoteStream, stage, peerHere])

  useEffect(() => {
    if (preflight === 'ready') attachStream(previewRef.current, previewStreamRef.current)
  }, [preflight])

  const testDevices = async () => {
    setPreflight('checking')
    setJoinError(null)
    try {
      previewStreamRef.current?.getTracks().forEach(t => t.stop())
      previewStreamRef.current = await getCamera()
      setPreflight('ready')
    } catch {
      setPreflight('error')
      setJoinError('Não foi possível acessar a câmera ou microfone. Confira permissões e conexão HTTPS.')
    }
  }

  const join = async () => {
    if (joining) return
    setJoining(true)
    setJoinError(null)
    try {
      const stream = previewStreamRef.current || activeStreamRef.current || await getCamera()
      previewStreamRef.current = null
      activeStreamRef.current = stream
      rtcRef.current?.stop()
      setPeerHere(false)
      setRemoteStream(null)
      setRtcState('connecting')
      setLocalStream(stream)
      const rtc = new RtcSession(`${sessionId}:${token.slice(0, 12)}`, 'guest', {
        onRemoteStream: s => setRemoteStream(s),
        onPeerJoined: () => setPeerHere(true),
        onPeerLeft: () => setPeerHere(false),
        onState: state => setRtcState(state),
      })
      rtcRef.current = rtc
      await rtc.start(stream)
      rtc.onEvent('session-ended', () => {
        stream.getTracks().forEach(t => t.stop())
        void rtc.stop()
        setStage('ended')
      })
      rtc.onEvent('cards-state', payload => {
        const cards = Array.isArray(payload?.cards) ? payload.cards : []
        setRevealedCards(cards.filter((card: any) =>
          card && typeof card.id === 'string' && typeof card.name === 'string'
          && typeof card.position === 'number' && typeof card.imageUrl === 'string'
        ).slice(0, 12))
      })
      setStage('live')
    } catch {
      setJoinError('Não foi possível acessar câmera/microfone. Verifique as permissões do navegador e tente novamente.')
    } finally {
      setJoining(false)
    }
  }

  const toggle = (kind: 'audio' | 'video') => {
    if (!localStream) return
    const tracks = kind === 'audio' ? localStream.getAudioTracks() : localStream.getVideoTracks()
    tracks.forEach(t => { t.enabled = !t.enabled })
    if (kind === 'audio') setMicOn(v => !v); else setCamOn(v => !v)
  }

  if (stage === 'checking') return <div className="login-wrap"><div className="muted">Verificando seu convite…</div></div>

  if (stage === 'early') {
    return (
      <div className="login-wrap">
        <div className="card login-card stack">
          <img className="logo" src="/logo.png" alt="Tarólogo Fernandez" />
          <div className="kicker">Sua consulta está confirmada</div>
          <h2>Olá, {info?.client_first_name || 'consulente'} ✨</h2>
          <p className="muted">A sala será liberada 30 minutos antes do horário marcado.</p>
          {scheduledAt && <div className="alert info">{new Intl.DateTimeFormat('pt-BR', { dateStyle:'full', timeStyle:'short', timeZone:'America/Sao_Paulo' }).format(new Date(scheduledAt))}</div>}
          <p className="muted">Quando estiver perto do horário, abra novamente o link pela sua área do consulente.</p>
        </div>
      </div>
    )
  }

  if (stage === 'invalid') {
    return (
      <div className="login-wrap">
        <div className="card login-card stack">
          <img className="logo" src="/logo.png" alt="Tarólogo Fernandez" />
          <h2>Link inválido ou expirado</h2>
          <p className="muted">Este convite não está mais ativo. Fale com o Tarólogo Fernandez para receber um novo link.</p>
        </div>
      </div>
    )
  }

  if (stage === 'ended') {
    return (
      <div className="login-wrap">
        <div className="card login-card stack ended-card">
          <img className="logo fade-up d1" src="/logo.png" alt="Tarólogo Fernandez" />
          <h2 className="fade-up d2">Gratidão pela sua presença</h2>
          <p className="muted fade-up d3">
            Foi uma alegria realizar esta leitura com você. Espero que a experiência
            tenha trazido clareza, acolhimento e uma nova percepção sobre o seu momento.
          </p>
          <p className="muted fade-up d4">
            Deixe sua avaliação no Google contando como foi a leitura. Seu depoimento
            ajuda outras pessoas a conhecerem meu trabalho com mais confiança.
          </p>
          <div className="fade-up d5">
            <a
              className="btn gold"
              href={GOOGLE_REVIEW_URL}
              target="_blank" rel="noreferrer"
            >
              Avaliar no Google Maps
            </a>
          </div>
          <p className="muted fade-up d6" style={{ fontSize: 12.5 }}>
            Obrigado pelo carinho e pela confiança.<br />
            <strong>Tarólogo Patrick Fernandez</strong>
          </p>
        </div>
      </div>
    )
  }

  if (stage === 'lobby') {
    return (
      <div className="login-wrap">
        <div className="card login-card stack">
          <img className="logo" src="/logo.png" alt="Tarólogo Fernandez" />
          <div className="kicker">Tarólogo Patrick Fernandez</div>
          <h2>Olá, {info?.client_first_name || 'consulente'} ✨</h2>
          <p className="muted">Sua leitura <strong>{info?.reading_type}</strong> está pronta para começar. Ao entrar, permita o acesso à câmera e ao microfone.</p>
          {joinError && <div className="alert err" role="alert">{joinError}</div>}
          <div className="stack" style={{gap:10}}>
            <button className="btn ghost" onClick={() => void testDevices()} disabled={preflight === 'checking'}>
              {preflight === 'checking' ? 'Testando dispositivos…' : preflight === 'ready' ? 'Testar novamente' : 'Testar câmera e microfone'}
            </button>
            {preflight === 'ready' && <div className="stack" role="status">
              <div className="alert ok">Câmera e microfone autorizados. Confira sua imagem antes de entrar.</div>
              <video ref={previewRef} autoPlay playsInline muted style={{width:'100%',maxHeight:240,objectFit:'cover',borderRadius:12,background:'#123'}} />
            </div>}
            <button className="btn gold" onClick={join} disabled={joining}>{joining ? 'Entrando…' : 'Entrar na leitura'}</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="guest-shell">
      <div className="guest-header">
        <img src="/logo.png" alt="" />
        <div>
          <div className="kicker">Tarólogo Patrick Fernandez</div>
          <h2 style={{ fontSize: 22 }}>Leitura {info?.reading_type}</h2>
        </div>
      </div>
      <p className="muted" role="status" style={{textAlign:'center',padding:'8px 12px'}}>
        {rtcState === 'connected' ? 'Conexão de vídeo estabelecida' :
          rtcState === 'failed' || rtcState === 'disconnected' ? 'Conexão instável. Tente reconectar.' :
          'Preparando a conexão segura de vídeo…'}
      </p>
      {(rtcState === 'failed' || rtcState === 'disconnected') && <button className="btn ghost sm" onClick={() => void join()} disabled={joining} style={{margin:'0 auto 10px'}}>Reconectar videochamada</button>}
      <div className="video-stage" style={{ flex: 1 }} ref={stageRef}>
        <video ref={remoteRef} className="remote" autoPlay playsInline />
        {(!peerHere || !remoteStream) && (
          <div className="waiting">
            <div style={{ fontSize: 34 }}>🔮</div>
            <div>{peerHere ? 'Conectando o vídeo do tarólogo…' : 'Aguardando o tarólogo entrar na sala…'}</div>
          </div>
        )}
        <video ref={localRef} className="local" autoPlay playsInline muted />
        {revealedCards.length > 0 && <div className="guest-card-reveals" aria-live="polite">
          <div className="guest-card-reveal-title">Cartas reveladas · {revealedCards.length}</div>
          <div className="guest-card-reveal-row">
            {revealedCards.slice(-3).map(card => <figure key={card.id} className="guest-card-reveal">
              <img src={card.imageUrl} alt={card.name}
                style={card.isReversed ? {transform:'rotate(180deg)'} : undefined}/>
              <figcaption>{card.position}. {card.name}{card.isReversed ? ' · invertida' : ''}</figcaption>
            </figure>)}
          </div>
        </div>}
        <div className="controls-bar">
          <button className={`ctrl ${micOn ? '' : 'off'}`} onClick={() => toggle('audio')} title="Microfone">{micOn ? '🎙️' : '🔇'}</button>
          <button className={`ctrl ${camOn ? '' : 'off'}`} onClick={() => toggle('video')} title="Câmera">{camOn ? '📷' : '🚫'}</button>
          <button className="ctrl" onClick={toggleFull} title={isFull ? 'Sair da tela cheia' : 'Tela cheia'}>{isFull ? '🗗' : '⛶'}</button>
        </div>
      </div>
    </div>
  )
}
