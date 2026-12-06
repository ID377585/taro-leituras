import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { json, options, sha256Hex } from '../_shared/http.ts'

const url = Deno.env.get('SUPABASE_URL')!
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return options(request)
  if (request.method !== 'POST') return json(request, { error: 'method_not_allowed' }, 405)
  const readerId = request.headers.get('x-reader-id') ?? ''
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(readerId) || !/^[0-9a-f]{64}$/i.test(token)) return json(request, { error: 'invalid_reader_credentials' }, 401)
  const { data: reader } = await db.from('nfc_readers').select('id,owner_id,enabled,active_session_id').eq('id', readerId).single()
  if (!reader?.enabled) return json(request, { error: 'reader_disabled' }, 403)
  const { data: secret } = await db.from('nfc_reader_secrets').select('sha256_hex').eq('reader_id', readerId).single()
  if (!secret || (await sha256Hex(token)) !== secret.sha256_hex) return json(request, { error: 'invalid_reader_credentials' }, 401)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return json(request, { error: 'invalid_json' }, 400) }
  const uid = String(body.uid_hex ?? '').toUpperCase()
  const eventKey = String(body.event_key ?? '').toUpperCase()
  if (!/^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid) || !/^[0-9A-F]{32}$/.test(eventKey)) return json(request, { error: 'invalid_scan' }, 400)

  const { data: existing } = await db.from('nfc_scan_events').select('id,event_key,outcome,session_card_id,created_at').eq('reader_id', readerId).eq('event_key', eventKey).maybeSingle()
  if (existing) return json(request, { duplicate: true, event: existing })
  const { data: binding } = await db.from('nfc_tag_bindings').select('card_id').eq('owner_id', reader.owner_id).eq('uid_hex', uid).maybeSingle()
  const sessionId = reader.active_session_id as string | null
  const outcome = !sessionId ? 'no_session' : !binding ? 'unmapped' : 'mapped'
  const { data: event, error } = await db.from('nfc_scan_events').insert({
    event_key: eventKey, reader_id: readerId, owner_id: reader.owner_id,
    session_id: sessionId, uid_hex: uid, card_id: binding?.card_id ?? null, outcome,
  }).select('id,event_key,outcome,session_id,card_id,session_card_id,created_at').single()
  if (!error && event) return json(request, { duplicate: false, event }, 201)
  if (error?.code === '23505') {
    const { data: duplicate } = await db.from('nfc_scan_events').select('id,event_key,outcome,session_card_id,created_at').eq('reader_id', readerId).eq('event_key', eventKey).single()
    if (duplicate) return json(request, { duplicate: true, event: duplicate })
  }
  return json(request, { error: 'scan_not_recorded' }, error?.code === '22023' ? 409 : 500)
})
