/**
 * Gravador da consulta — exclusivo da sala do tarólogo.
 * Compõe um vídeo vertical 1080x1920 (9:16) num canvas:
 *   consulente (remoto) em cima, tarólogo embaixo, com marca no rodapé.
 * Áudio: microfone do tarólogo + áudio remoto, mixados via WebAudio.
 * Saída: MP4 (H.264/AAC) quando o navegador suportar; senão WebM.
 */

const W = 1080
const H = 1920

export interface RecorderHandles {
  stop: () => Promise<{ blob: Blob; ext: string }>
  mimeType: string
}

function pickMime(): { mime: string; ext: string } {
  const candidates: Array<{ mime: string; ext: string }> = [
    { mime: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs="vp9,opus"', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) return c
  }
  return { mime: '', ext: 'webm' }
}

/** Desenha um vídeo em "cover" dentro do retângulo destino. */
function drawCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, dx: number, dy: number, dw: number, dh: number) {
  const vw = video.videoWidth, vh = video.videoHeight
  if (!vw || !vh) { ctx.fillStyle = '#0c1f1e'; ctx.fillRect(dx, dy, dw, dh); return }
  const scale = Math.max(dw / vw, dh / vh)
  const sw = dw / scale, sh = dh / scale
  const sx = (vw - sw) / 2, sy = (vh - sh) / 2
  ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh)
}

export function startSessionRecording(opts: {
  localVideo: HTMLVideoElement
  remoteVideo: HTMLVideoElement
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  title: string
}): RecorderHandles {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  let running = true
  const draw = () => {
    if (!running) return
    ctx.fillStyle = '#0c1f1e'
    ctx.fillRect(0, 0, W, H)
    const half = Math.floor((H - 120) / 2)
    // consulente (remoto) em cima
    drawCover(ctx, opts.remoteVideo, 0, 0, W, half)
    // tarólogo embaixo
    drawCover(ctx, opts.localVideo, 0, half, W, half)
    // divisor dourado
    ctx.fillStyle = '#FAAF18'
    ctx.fillRect(0, half - 3, W, 6)
    // rodapé com marca
    ctx.fillStyle = '#17786C'
    ctx.fillRect(0, H - 120, W, 120)
    ctx.fillStyle = '#FCF5D0'
    ctx.font = '600 44px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('Tarólogo Patrick Fernandez', W / 2, H - 68)
    ctx.font = '28px Arial, sans-serif'
    ctx.fillText(opts.title, W / 2, H - 26)
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)

  // --- áudio mixado ---
  const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext)
  const audioCtx: AudioContext = new AudioCtx()
  const dest = audioCtx.createMediaStreamDestination()
  for (const stream of [opts.localStream, opts.remoteStream]) {
    if (stream && stream.getAudioTracks().length) {
      try { audioCtx.createMediaStreamSource(stream).connect(dest) } catch { /* noop */ }
    }
  }

  const out = canvas.captureStream(30)
  dest.stream.getAudioTracks().forEach(t => out.addTrack(t))

  const { mime, ext } = pickMime()
  const rec = new MediaRecorder(out, {
    ...(mime ? { mimeType: mime } : {}),
    videoBitsPerSecond: 8_000_000,
    audioBitsPerSecond: 128_000,
  })
  const chunks: Blob[] = []
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  rec.start(1000)

  return {
    mimeType: mime || 'video/webm',
    stop: () =>
      new Promise(resolve => {
        rec.onstop = () => {
          running = false
          out.getTracks().forEach(t => t.stop())
          void audioCtx.close().catch(() => {})
          resolve({ blob: new Blob(chunks, { type: mime || 'video/webm' }), ext })
        }
        rec.stop()
      }),
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
