import { supabase } from '../lib/supabase'

export type PreviewDraft = { opening_text: string; card_text: string; closing_text: string; card_count: number }
export type SavedPreview = PreviewDraft & { id: number; created_at: string }
const fields = 'id,opening_text,card_text,closing_text,card_count,created_at'

export async function loadPreviewDraft(): Promise<SavedPreview | null> {
  const { data, error } = await supabase.from('reading_preview_drafts').select(fields).order('id',{ascending:false}).limit(1).maybeSingle()
  if (error) throw error
  return data as SavedPreview | null
}
export async function savePreviewDraft(draft: PreviewDraft): Promise<SavedPreview> {
  const payload = { opening_text: draft.opening_text, card_text: draft.card_text, closing_text: draft.closing_text, card_count: draft.card_count }
  const { data, error } = await supabase.from('reading_preview_drafts').insert(payload).select(fields).single()
  if (error || !data) throw error ?? new Error('Rascunho não registrado')
  return data as SavedPreview
}
