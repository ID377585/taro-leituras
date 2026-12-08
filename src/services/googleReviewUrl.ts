// Aceita somente destinos HTTPS de mapas e avaliação do Google.
export function googleReviewUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const url = value.trim()
  if (url.length > 2048 || !/^https:\/\/(maps\.app\.goo\.gl\/[A-Za-z0-9_-]+|g\.page\/r\/[A-Za-z0-9_-]+\/review|www\.google\.com\/maps\/[^\s<>]+|maps\.google\.com\/[^\s<>]+)$/.test(url)) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null
    if (!['maps.app.goo.gl','g.page','www.google.com','maps.google.com'].includes(parsed.hostname)) return null
    return url
  } catch { return null }
}
