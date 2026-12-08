import { supabase } from '../lib/supabase'
import { defaultScriptConfig, normalizeScriptConfig, type ScriptConfig } from './readingText'

export type ScriptVersion = ScriptConfig & { id: number; created_at: string }
const fields = 'id,opening_style,card_style,closing_style,theme_order,zodiac_enabled,created_at'
export async function listScriptVersions(): Promise<ScriptVersion[]> {
  const { data, error } = await supabase.from('reading_script_versions').select(fields).order('id', { ascending: false }).limit(100)
  if (error) throw error
  return (data ?? []).map(row => ({ ...normalizeScriptConfig(row), id: Number(row.id), created_at: row.created_at }))
}
export async function getActiveScript(): Promise<ScriptConfig> {
  const { data, error } = await supabase.from('reading_script_versions').select(fields).order('id', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data ? normalizeScriptConfig(data) : { ...defaultScriptConfig }
}
export async function publishScript(config: ScriptConfig): Promise<void> {
  const { error } = await supabase.from('reading_script_versions').insert(normalizeScriptConfig(config))
  if (error) throw error
}
