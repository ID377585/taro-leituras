import { detectTarotVisionMarkFromVideo } from './detectCardFromImage'
import { matchOfficialDeckFromVideo, preloadDeckTemplates, DeckTemplateSource } from './templateMatcher'
import { EmbeddingMatcher } from './embeddingMatcher'

export interface RecognitionResult {
  cardId: number
  isReversed: boolean
  confidence: number
  source: 'camera' | 'template'
}

/**
 * Orquestrador híbrido em 3 camadas:
 * 1. Vision Mark (marcadores impressos na moldura) — precisão máxima.
 * 2. Embeddings de IA (MobileNet) treinados com as artes + amostras reais
 *    capturadas na página "Treinar Cartas" — melhora quanto mais se treina.
 * 3. Template matcher clássico contra as artes oficiais (último recurso).
 * Exige 2 leituras consecutivas iguais (votação) antes de confirmar.
 */
export class HybridRecognizer {
  private lastVote: string | null = null
  private markFailStreak = 0
  private embedding = new EmbeddingMatcher()
  private embeddingBusy = false
  templatesReady = false
  embeddingsReady = false

  constructor(private templates: DeckTemplateSource[]) {}

  async warmupTemplates() {
    // carrega embeddings (aprendizado) e templates em paralelo
    void this.embedding.load()
      .then(ok => { this.embeddingsReady = ok })
      .catch(() => { this.embeddingsReady = false })
    try {
      await preloadDeckTemplates(this.templates)
      this.templatesReady = true
    } catch {
      this.templatesReady = false
    }
  }

  reset() {
    this.lastVote = null
    this.markFailStreak = 0
  }

  private vote(key: string, result: RecognitionResult): RecognitionResult | null {
    if (this.lastVote === key) {
      this.lastVote = null
      return result
    }
    this.lastVote = key
    return null
  }

  /** Analisa o frame atual do vídeo. Retorna null enquanto não houver confirmação estável. */
  async scan(video: HTMLVideoElement): Promise<RecognitionResult | null> {
    if (!video.videoWidth) return null

    // 1) Vision Mark
    const mark = detectTarotVisionMarkFromVideo(video)
    if (mark) {
      this.markFailStreak = 0
      return this.vote(`vm:${mark.cardId}:${mark.isReversed ? 1 : 0}`, {
        cardId: mark.cardId, isReversed: mark.isReversed, confidence: mark.confidence, source: 'camera',
      })
    }
    this.markFailStreak += 1
    if (this.markFailStreak < 3) return null

    // 2) Embeddings de IA (aprendizado) — prioridade sobre o template clássico
    if (this.embeddingsReady && !this.embeddingBusy) {
      this.embeddingBusy = true
      try {
        const hit = await this.embedding.match(video)
        if (hit) {
          return this.vote(`em:${hit.cardId}:${hit.isReversed ? 1 : 0}`, {
            cardId: hit.cardId, isReversed: hit.isReversed, confidence: hit.confidence, source: 'template',
          })
        }
      } finally {
        this.embeddingBusy = false
      }
    }

    // 3) Template matcher clássico (último recurso)
    if (this.templatesReady && this.markFailStreak >= 5 && !this.embeddingsReady) {
      const match = await matchOfficialDeckFromVideo(video, this.templates)
      if (match) {
        return this.vote(`tm:${match.cardId}:${match.isReversed ? 1 : 0}`, {
          cardId: match.cardId, isReversed: match.isReversed, confidence: match.confidence, source: 'template',
        })
      }
    }
    return null
  }
}
