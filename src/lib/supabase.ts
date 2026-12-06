import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !anonKey) {
  // eslint-disable-next-line no-console
  console.error('Supabase: configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY')
}

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
  realtime: { params: { eventsPerSecond: 20 } },
})

export const SUPABASE_URL = url

/** URL pública de uma carta no Storage (bucket `cards`) com fallback local. */
export function cardImageUrl(card: { image_url: string | null; slug: string }): string {
  if (card.image_url) return card.image_url
  return `${url}/storage/v1/object/public/cards/${card.slug}.webp`
}
