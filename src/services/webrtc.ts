import { supabase } from '../lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

/**
 * Videochamada 1:1 WebRTC com sinalização via Supabase Realtime (broadcast).
 * O consulente é o peer educado (polite); o tarólogo é o impolite.
 * A sinalização fica independente do WebRTC, então podemos renegociar mesmo
 * quando a conexão P2P falha.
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
  private reconnectTimer: number | null = null
  private reconnectAttempts = 0

  constructor(
    private roomKey: string,
    private role: RtcRole,
    private cb: RtcCallbacks,
  ) {
    this.polite = role === 'guest'
  }

  async start(localStream: MediaStream) {
    this.closed = false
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
        if (this.role === 'host') this.buildPeer()
      }
      if (!present && this.peerPresent) {
        this.peerPresent = false
        this.clearReconnectTimer()
        this.pc?.close()
        this.pc = null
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

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private scheduleReconnect(delay = 2500) {
    if (this.closed || !this.peerPresent || this.reconnectTimer !== null) return
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null
      if (this.closed || !this.peerPresent) return
      this.reconnectAttempts += 1
      if (this.role === 'host') this.buildPeer(true)
      else this.send({ kind: 'restart-request' })
    }, Math.min(delay + this.reconnectAttempts * 1000, 8000))
  }

  private buildPeer(iceRestart = false) {
    this.clearReconnectTimer()
    this.pc?.close()
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 })
    this.pc = pc
    this.makingOffer = false
    this.ignoreOffer = false

    this.localStream?.getTracks().forEach(t => pc.addTrack(t, this.localStream!))

    pc.ontrack = e => {
      const stream = e.streams[0]
      if (stream) this.cb.onRemoteStream(stream)
    }
    pc.onicecandidate = e => {
      if (e.candidate) this.send({ kind: 'ice', candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      this.cb.onState?.(state)
      if (state === 'connected') {
        this.reconnectAttempts = 0
        this.clearReconnectTimer()
      } else if ((state === 'failed' || state === 'disconnected') && !this.closed) {
        this.scheduleReconnect(state === 'failed' ? 1000 : 3000)
      }
    }
    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true
        if (iceRestart && pc.signalingState === 'stable') {
          const offer = await pc.createOffer({ iceRestart: true })
          await pc.setLocalDescription(offer)
        } else {
          await pc.setLocalDescription()
        }
        this.send({ kind: 'sdp', description: pc.localDescription })
      } catch { /* noop */ } finally {
        this.makingOffer = false
      }
    }
    return pc
  }

  private async handleSignal(payload: any) {
    if (payload.kind === 'restart-request') {
      if (this.role === 'host' && this.peerPresent && !this.closed) this.buildPeer(true)
      return
    }

    if (payload.kind === 'sdp') {
      const description: RTCSessionDescriptionInit = payload.description
      if (!this.pc) this.buildPeer()
      const pc = this.pc!

      const readyForOffer = !this.makingOffer &&
        (pc.signalingState === 'stable' || pc.signalingState === 'have-remote-offer')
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
      this.clearReconnectTimer()
      this.peerPresent = false
      this.pc?.close()
      this.pc = null
      this.cb.onPeerLeft?.()
    }
  }

  private send(data: Record<string, unknown>) {
    this.channel?.send({ type: 'broadcast', event: 'signal', payload: { ...data, from: this.myId } })
  }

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
      else this.pc.addTrack(track, stream)
    }
    for (const sender of senders) {
      if (sender.track && !stream.getTracks().some(track => track.kind === sender.track?.kind)) {
        await sender.replaceTrack(null)
      }
    }
  }

  onEvent(event: string, handler: (payload: any) => void) {
    this.channel?.on('broadcast', { event }, ({ payload }) => handler(payload))
  }

  async stop() {
    this.closed = true
    this.clearReconnectTimer()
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

export function attachStream(el: HTMLVideoElement | null, stream: MediaStream | null) {
  if (!el) return
  if (el.srcObject !== stream) el.srcObject = stream
  if (stream) el.play().catch(() => { /* usuário interage e o play destrava */ })
}
