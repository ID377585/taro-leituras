import { supabase } from '../lib/supabase'

export type PreviewDraft = { opening_text: string; card_texts: string[]; closing_text: string; card_count: number }
export type SavedPreview = Omit<PreviewDraft,'card_texts'> & { card_texts: string[] | null; card_text: string; id: number; created_at: string }
const fields = 'id,opening_text,card_text,card_texts,closing_text,card_count,created_at'

export async function loadPreviewDraft(count?: number): Promise<SavedPreview | null> {
  let query = supabase.from('reading_preview_drafts').select(fields)
  if (count !== undefined) query = query.eq('card_count', count)
  const { data, error } = await query.order('id',{ascending:false}).limit(1).maybeSingle()
  if (error) throw error
  return data as SavedPreview | null
}
export async function savePreviewDraft(draft: PreviewDraft): Promise<SavedPreview> {
  if (!Number.isInteger(draft.card_count) || draft.card_count<1 || draft.card_count>15 || draft.card_texts.length!==draft.card_count) throw new Error('Quantidade de cartas inválida')
  if (draft.card_texts.some(t=>typeof t!=='string'||t.length>30000) || draft.opening_text.length>20000 || draft.closing_text.length>20000) throw new Error('Texto excede o limite')
  const payload = { opening_text: draft.opening_text, card_text: draft.card_texts[0], card_texts: draft.card_texts, closing_text: draft.closing_text, card_count: draft.card_count }
  const { data, error } = await supabase.from('reading_preview_drafts').insert(payload).select(fields).single()
  if (error || !data) throw error ?? new Error('Rascunho não registrado')
  return data as SavedPreview
}
