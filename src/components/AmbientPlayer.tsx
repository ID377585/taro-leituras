import { ChangeEvent, useState } from 'react'
import { useAmbientAudio } from '../audio/AmbientAudioProvider'

const fmtTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${String(secs).padStart(2, '0')}`
}

/**
 * UI do player ambiente. O áudio em si é global (AmbientAudioProvider),
 * então esta barra pode montar/desmontar à vontade sem interromper a música.
 * `compact` = mini-player flutuante (usado na sala de leitura).
 */
export default function AmbientPlayer({ compact = false }: { compact?: boolean }) {
  const { track, playing, currentTime, duration, volume, error, hasTracks, play, pause, next, prev, replay, seek, setVolume } = useAmbientAudio()
  const [minimized, setMinimized] = useState(false)

  const onSeek = (e: ChangeEvent<HTMLInputElement>) => seek(Number(e.target.value))

  if (compact && minimized) {
    return (
      <button
        className="ambient-fab"
        title={track ? `Música ambiente: ${track.title}` : 'Música ambiente'}
        onClick={() => setMinimized(false)}
      >
        {playing ? '🎵' : '🔇'}
      </button>
    )
  }

  return (
    <section className={`ambient-player ${compact ? 'compact' : ''}`} aria-label="Player de música ambiente">
      <div className="ambient-meta">
        <div className="kicker">Música ambiente</div>
        <strong>{track?.title ?? 'Nenhuma faixa cadastrada'}</strong>
        {error && <span className="ambient-error">{error}</span>}
      </div>

      <div className="ambient-controls">
        <button type="button" className="ambient-btn" onClick={prev} disabled={!hasTracks} title="Voltar">‹</button>
        {playing
          ? <button type="button" className="ambient-btn main" onClick={pause} disabled={!hasTracks} title="Pausar">II</button>
          : <button type="button" className="ambient-btn main" onClick={() => void play()} disabled={!hasTracks} title="Tocar">▶</button>}
        <button type="button" className="ambient-btn" onClick={next} disabled={!hasTracks} title="Avançar">›</button>
        <button type="button" className="ambient-btn" onClick={() => void replay()} disabled={!hasTracks} title="Replay">↻</button>
        {compact && (
          <button type="button" className="ambient-btn" onClick={() => setMinimized(true)} title="Minimizar">—</button>
        )}
      </div>

      {!compact && (
        <div className="ambient-timeline">
          <span>{fmtTime(currentTime)}</span>
          <input
            type="range"
            min="0"
            max={duration || 0}
            step="1"
            value={Math.min(currentTime, duration || 0)}
            onChange={onSeek}
            disabled={!hasTracks || !duration}
            aria-label="Tempo de reprodução"
          />
          <span>{fmtTime(duration)}</span>
        </div>
      )}

      <label className="ambient-volume">
        <span>Volume</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={volume}
          onChange={e => setVolume(Number(e.target.value))}
          aria-label="Volume"
        />
      </label>
    </section>
  )
}
