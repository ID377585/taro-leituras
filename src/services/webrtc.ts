import { supabase } from '../lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

/**
 * Videochamada 1:1 WebRTC com sinalização via Supabase Realtime (broadcast).
 * Segue o padrão "perfect negotiation": o consulente é o peer educado (polite),
 * o tarólogo é o impolite. Sala com no máximo 2 participantes.
 */

export type RtcRole = 'host' | 'guest'

export interface RtcCallbacks {
  onRemoteStream: (stream: MediaStream) => void
  onPeerJoined?: () => void
  onPeerLeft?: () => void
  onState?: (state: RTCPeerConnectionState) => void
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  // TURN público gratuito (Open Relay / Metered) para redes com NAT restrito.
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
]

export class RtcSession {
  private pc: RTCPeerConnection | null = null
  private channel: RealtimeChannel | null = null
  private localStream: MediaStream | null = null
  private makingOffer = false
  private ignoreOffer = false
  private polite: boolean
  private myId = Math.random().toString(36).slice(2, 10)
  private peerPresent = false
  private closed = false

  constructor(
    private roomKey: string,
    private role: RtcRole,
    private cb: RtcCallbacks,
  ) {
    this.polite = role === 'guest'
  }

  async start(localStream: MediaStream) {
    this.localStream = localStream
    this.channel = supabase.channel(`rtc:${this.roomKey}`, {
      config: { broadcast: { self: false }, presence: { key: this.myId } },
    })

    this.channel.on('broadcast', { event: 'signal' }, async ({ payload }) => {
      if (!payload || payload.from === this.myId) return
      try { await this.handleSignal(payload) } catch { /* segue o fluxo */ }
    })

    this.channel.on('presence', { event: 'sync' }, () => {
      const others = Object.keys(this.channel!.presenceState()).filter(k => k !== this.myId)
      const present = others.length > 0
      if (present && !this.peerPresent) {
        this.peerPresent = true
        this.cb.onPeerJoined?.()
        // host (impolite) inicia a negociação quando o convidado chega
        if (this.role === 'host') this.buildPeer()
      }
      if (!present && this.peerPresent) {
        this.peerPresent = false
        this.cb.onPeerLeft?.()
      }
    })

    await new Promise<void>((resolve, reject) => {
      this.channel!.subscribe(status => {
        if (status === 'SUBSCRIBED') resolve()
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error('Falha na sinalização'))
      })
    })
    await this.channel.track({ role: this.role, at: Date.now() })
  }

  private buildPeer() {
    this.pc?.close()
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 })
    this.pc = pc
    this.makingOffer = false
    this.ignoreOffer = false

    this.localStream?.getTracks().forEach(t => pc.addTrack(t, this.localStream!))

    pc.ontrack = e => {
      const stream = e.streams[0]
      if (stream) {
        this.cb.onRemoteStream(stream)
      }
    }
    pc.onicecandidate = e => {
      if (e.candidate) this.send({ kind: 'ice', candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      this.cb.onState?.(pc.connectionState)
      if ((pc.connectionState === 'failed') && this.role === 'host' && !this.closed) {
        setTimeout(() => { if (this.peerPresent && !this.closed) this.buildPeer() }, 2000)
      }
    }
    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true
        await pc.setLocalDescription()
        this.send({ kind: 'sdp', description: pc.localDescription })
      } catch { /* noop */ } finally {
        this.makingOffer = false
      }
    }
    return pc
  }

  private async handleSignal(payload: any) {
    if (payload.kind === 'sdp') {
      const description: RTCSessionDescriptionInit = payload.description
      if (!this.pc) this.buildPeer()
      const pc = this.pc!

      const readyForOffer = !this.makingOffer && (pc.signalingState === 'stable' || pc.signalingState === 'have-remote-offer')
      const offerCollision = description.type === 'offer' && !readyForOffer
      this.ignoreOffer = !this.polite && offerCollision
      if (this.ignoreOffer) return

      await pc.setRemoteDescription(description)
      if (description.type === 'offer') {
        await pc.setLocalDescription()
        this.send({ kind: 'sdp', description: pc.localDescription })
      }
    } else if (payload.kind === 'ice') {
      try {
        await this.pc?.addIceCandidate(payload.candidate)
      } catch (err) {
        if (!this.ignoreOffer) throw err
      }
    } else if (payload.kind === 'bye') {
      this.cb.onPeerLeft?.()
    }
  }

  private send(data: Record<string, unknown>) {
    this.channel?.send({ type: 'broadcast', event: 'signal', payload: { ...data, from: this.myId } })
  }

  /** Envia um evento de dados leve pela sinalização (ex.: encerramento). */
  notify(event: string, payload: Record<string, unknown> = {}) {
    this.channel?.send({ type: 'broadcast', event, payload: { ...payload, from: this.myId } })
  }

  async replaceLocalStream(stream: MediaStream) {
    this.localStream = stream
    if (!this.pc) return
    const senders = this.pc.getSenders()
    for (const track of stream.getTracks()) {
      const sender = senders.find(s => s.track?.kind === track.kind)
      if (sender) await sender.replaceTrack(track)
    }
  }

  onEvent(event: string, handler: (payload: any) => void) {
    this.channel?.on('broadcast', { event }, ({ payload }) => handler(payload))
  }

  async stop() {
    this.closed = true
    try { this.send({ kind: 'bye' }) } catch { /* noop */ }
    this.pc?.close()
    this.pc = null
    if (this.channel) await supabase.removeChannel(this.channel)
    this.channel = null
  }
}

export async function getCamera(constraints?: MediaStreamConstraints): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia(
    constraints ?? {
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: { echoCancellation: true, noiseSuppression: true },
    },
  )
}

/** Prende um MediaStream a um <video>, com play() defensivo (autoplay policies). */
export function attachStream(el: HTMLVideoElement | null, stream: MediaStream | null) {
  if (!el) return
  if (el.srcObject !== stream) el.srcObject = stream
  if (stream) el.play().catch(() => { /* usuário interage e o play destrava */ })
}
