// Mantém textos legados e edições vazias intencionais; gera somente posições ausentes.
export function completePreviewCards(saved: readonly string[] | null | undefined, legacyFirst: string | null | undefined, generated: readonly string[]): string[] {
  return generated.map((text,index)=>saved?.[index] ?? (index===0 ? legacyFirst ?? text : text))
}
export const previewCardCounts = Array.from({length:15},(_,index)=>index+1)
