import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { ambientTracks, AmbientTrack } from '../data/ambientTracks'

/**
 * Áudio ambiente GLOBAL.
 * O elemento <audio> é um singleton de módulo — vive fora da árvore do React,
 * então trocar de página (inclusive entrar na sala de leitura) NUNCA
 * interrompe a música. Os componentes de UI apenas observam/controlam.
 */

const audio: HTMLAudioElement = (() => {
  const a = new Audio()
  a.preload = 'metadata'
  a.volume = Number(localStorage.getItem('ambient-volume') ?? '0.45')
  return a
})()

interface AmbientState {
  track: AmbientTrack | null
  trackIndex: number
  playing: boolean
  currentTime: number
  duration: number
  volume: number
  error: string
  hasTracks: boolean
  play: () => Promise<void>
  pause: () => void
  next: () => void
  prev: () => void
  replay: () => Promise<void>
  seek: (t: number) => void
  setVolume: (v: number) => void
}

const Ctx = createContext<AmbientState | null>(null)

export function AmbientAudioProvider({ children }: { children: ReactNode }) {
  const [trackIndex, setTrackIndex] = useState(0)
  const [playing, setPlaying] = useState(!audio.paused)
  const [currentTime, setCurrentTime] = useState(audio.currentTime)
  const [duration, setDuration] = useState(audio.duration || 0)
  const [volume, setVolumeState] = useState(audio.volume)
  const [error, setError] = useState('')

  const hasTracks = ambientTracks.length > 0
  const track = ambientTracks[trackIndex] ?? null

  // garante que o src corresponde à faixa atual (sem reiniciar se já for a mesma)
  useEffect(() => {
    if (!track) return
    const abs = new URL(track.src, window.location.origin).href
    if (audio.src !== abs) {
      const wasPlaying = !audio.paused
      audio.src = track.src
      setCurrentTime(0)
      setDuration(0)
      if (wasPlaying || playing) void audio.play().catch(() => setPlaying(false))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex])

  useEffect(() => {
    const onTime = () => setCurrentTime(audio.currentTime)
    const onMeta = () => setDuration(audio.duration || 0)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onError = () => setError(track ? `Não consegui carregar: ${track.src}` : '')
    const onEnded = () => {
      if (ambientTracks.length <= 1) {
        audio.currentTime = 0
        void audio.play().catch(() => setPlaying(false))
      } else {
        setTrackIndex(i => (i + 1) % ambientTracks.length)
      }
    }
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('error', onError)
    audio.addEventListener('ended', onEnded)
    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('error', onError)
      audio.removeEventListener('ended', onEnded)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex])

  const play = async () => {
    if (!track) return
    setError('')
    if (!audio.src) audio.src = track.src
    try {
      await audio.play()
    } catch {
      setError('Clique novamente para liberar o áudio neste navegador.')
    }
  }
  const pause = () => audio.pause()
  const next = () => hasTracks && setTrackIndex(i => (i + 1) % ambientTracks.length)
  const prev = () => hasTracks && setTrackIndex(i => (i === 0 ? ambientTracks.length - 1 : i - 1))
  const replay = async () => { audio.currentTime = 0; setCurrentTime(0); await play() }
  const seek = (t: number) => { audio.currentTime = t; setCurrentTime(t) }
  const setVolume = (v: number) => {
    audio.volume = v
    setVolumeState(v)
    localStorage.setItem('ambient-volume', String(v))
  }

  return (
    <Ctx.Provider value={{ track, trackIndex, playing, currentTime, duration, volume, error, hasTracks, play, pause, next, prev, replay, seek, setVolume }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAmbientAudio(): AmbientState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAmbientAudio precisa do AmbientAudioProvider')
  return v
}
