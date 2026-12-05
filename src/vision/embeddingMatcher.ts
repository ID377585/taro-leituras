import { expandCropVariants, locateLargestBrightComponent, scaleCropBox } from './brightComponentCrop'
import { supabase } from '../lib/supabase'

/**
 * Reconhecimento por APRENDIZADO (embeddings de rede neural).
 *
 * Usa MobileNet (TensorFlow.js, carregado sob demanda) para transformar a
 * imagem da carta num vetor de 1280 números ("embedding"). Cada carta tem:
 *  - embeddings da ARTE oficial (gerados na página Treinar Cartas), e
 *  - embeddings de AMOSTRAS reais capturadas pela câmera do tarólogo.
 * Quanto mais amostras reais, mais próximo de 100% o reconhecimento fica.
 * A comparação é por similaridade de cosseno (kNN) contra todas as amostras.
 */

export interface EmbeddingRecord {
  card_id: number
  orientation: 'up' | 'down'
  kind: 'art' | 'sample'
  vec: Float32Array
}

export interface EmbeddingMatch {
  cardId: number
  isReversed: boolean
  confidence: number
  similarity: number
  source: 'embedding'
}

const INPUT = 224

// ---------- modelo (lazy) ----------
let modelPromise: Promise<any> | null = null
export function loadModel(): Promise<any> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs')
      await tf.ready()
      const mobilenet = await import('@tensorflow-models/mobilenet')
      return mobilenet.load({ version: 2, alpha: 1.0 })
    })()
  }
  return modelPromise
}

export async function embedCanvas(canvas: HTMLCanvasElement): Promise<Float32Array> {
  const model = await loadModel()
  const t = model.infer(canvas, true)
  const data = (await t.data()) as Float32Array
  t.dispose()
  // normaliza (cosine = dot)
  let norm = 0
  for (let i = 0; i < data.length; i += 1) norm += data[i] * data[i]
  norm = Math.sqrt(norm) || 1
  const out = new Float32Array(data.length)
  for (let i = 0; i < data.length; i += 1) out[i] = data[i] / norm
  return out
}

// ---------- captura de recortes da carta ----------
const makeCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return { c, ctx }
}

export function rotate180(src: HTMLCanvasElement): HTMLCanvasElement {
  const { c, ctx } = makeCanvas(src.width, src.height)
  ctx.translate(src.width, src.height)
  ctx.rotate(Math.PI)
  ctx.drawImage(src, 0, 0)
  return c
}

/** Localiza a carta no vídeo e devolve recortes 224x224 (melhor variação). */
export function cropCardFromVideo(video: HTMLVideoElement): HTMLCanvasElement[] {
  const vw = video.videoWidth, vh = video.videoHeight
  if (!vw || !vh) return []
  const probeW = 360
  const probeH = Math.max(1, Math.round(probeW * (vh / vw)))
  const { c: probe, ctx: probeCtx } = makeCanvas(probeW, probeH)
  probeCtx.drawImage(video, 0, 0, probeW, probeH)
  const probeImage = probeCtx.getImageData(0, 0, probeW, probeH)
  const crop = locateLargestBrightComponent(probeImage, {
    targetRatio: 2 / 3,
    brightnessThreshold: 0.46,
    chromaThreshold: 0.58,
    cellSize: 3,
    minHits: 30,
    padRatio: 0.022,
  })
  if (!crop) return []
  const scaled = scaleCropBox(crop, vw / probeW, vh / probeH)
  const variants = expandCropVariants(scaled, vw, vh).slice(0, 2)
  return variants.map(v => {
    const { c, ctx } = makeCanvas(INPUT, INPUT)
    ctx.drawImage(video, v.sx, v.sy, v.sw, v.sh, 0, 0, INPUT, INPUT)
    return c
  })
}

/** Recorta uma imagem de arte (para gerar embeddings das 78 artes). */
export async function loadArtCanvas(url: string): Promise<HTMLCanvasElement> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image()
    i.crossOrigin = 'anonymous'
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error(`Falha ao carregar ${url}`))
    i.src = url
  })
  const { c, ctx } = makeCanvas(INPUT, INPUT)
  ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, INPUT, INPUT)
  return c
}

// ---------- banco de embeddings ----------
export async function fetchEmbeddings(): Promise<EmbeddingRecord[]> {
  const { data, error } = await supabase.from('card_embeddings').select('card_id, orientation, kind, embedding')
  if (error || !data) return []
  return (data as any[]).map(r => ({
    card_id: r.card_id,
    orientation: r.orientation,
    kind: r.kind,
    vec: Float32Array.from(r.embedding as number[]),
  }))
}

const round4 = (v: Float32Array) => Array.from(v, x => Math.round(x * 10000) / 10000)

export async function saveEmbedding(cardId: number, orientation: 'up' | 'down', kind: 'art' | 'sample', vec: Float32Array) {
  await supabase.from('card_embeddings').insert({
    card_id: cardId, orientation, kind, embedding: round4(vec),
  })
}

export async function deleteEmbeddings(cardId: number, kind?: 'art' | 'sample') {
  let q = supabase.from('card_embeddings').delete().eq('card_id', cardId)
  if (kind) q = q.eq('kind', kind)
  await q
}

export async function countEmbeddings(): Promise<Map<number, { art: number; sample: number }>> {
  const { data } = await supabase.from('card_embeddings').select('card_id, kind')
  const map = new Map<number, { art: number; sample: number }>()
  for (const r of (data as any[]) ?? []) {
    const cur = map.get(r.card_id) ?? { art: 0, sample: 0 }
    if (r.kind === 'art') cur.art += 1; else cur.sample += 1
    map.set(r.card_id, cur)
  }
  return map
}

// ---------- matcher ----------
export class EmbeddingMatcher {
  private records: EmbeddingRecord[] = []
  ready = false

  async load() {
    const [records] = await Promise.all([fetchEmbeddings(), loadModel()])
    this.records = records
    this.ready = records.length > 0
    return this.ready
  }

  get sampleCount() { return this.records.length }

  private best(vec: Float32Array): { rec: EmbeddingRecord; sim: number; margin: number } | null {
    let best: EmbeddingRecord | null = null
    let bestSim = -1
    let secondSim = -1 // melhor de OUTRA carta
    for (const r of this.records) {
      let dot = 0
      const n = Math.min(vec.length, r.vec.length)
      for (let i = 0; i < n; i += 1) dot += vec[i] * r.vec[i]
      if (dot > bestSim) {
        if (best && best.card_id !== r.card_id) secondSim = bestSim
        best = r
        bestSim = dot
      } else if (best && r.card_id !== best.card_id && dot > secondSim) {
        secondSim = dot
      }
    }
    if (!best) return null
    return { rec: best, sim: bestSim, margin: bestSim - Math.max(secondSim, 0) }
  }

  /** Reconhece a carta no frame atual. Null se não houver confiança suficiente. */
  async match(video: HTMLVideoElement): Promise<EmbeddingMatch | null> {
    if (!this.ready) return null
    const crops = cropCardFromVideo(video)
    if (!crops.length) return null

    let winner: { cardId: number; isReversed: boolean; sim: number; margin: number } | null = null
    for (const crop of crops) {
      const vec = await embedCanvas(crop)
      const hit = this.best(vec)
      if (hit && (!winner || hit.sim > winner.sim)) {
        winner = {
          cardId: hit.rec.card_id,
          isReversed: hit.rec.orientation === 'down',
          sim: hit.sim,
          margin: hit.margin,
        }
      }
    }
    if (!winner) return null
    // limiares conservadores: alta similaridade E distância da 2ª melhor carta
    if (winner.sim < 0.72 || winner.margin < 0.025) return null
    const confidence = Math.max(0, Math.min(1, (winner.sim - 0.7) / 0.25 + winner.margin))
    return { cardId: winner.cardId, isReversed: winner.isReversed, confidence, similarity: winner.sim, source: 'embedding' }
  }
}
