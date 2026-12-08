import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {...cors, 'Content-Type': 'application/json'},
})
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('')
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:cors})
  if (req.method !== 'POST') return reply({ok:false,reason:'invalid'},405)
  try {
    const raw = await req.text()
    if (raw.length > 1024) return reply({ok:false,reason:'invalid'},400)
    let body: any
    try { body = JSON.parse(raw) } catch { return reply({ok:false,reason:'invalid'},400) }
    const sessionId = body?.session_id
    const token = body?.token
    if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId) || typeof token !== 'string' || !/^[0-9a-f]{32}$/i.test(token)) return reply({ok:false,reason:'invalid'})
    const url = Deno.env.get('SUPABASE_URL')
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !key) return reply({ok:false,reason:'unavailable'},503)
    const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
    const ip = (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'unknown').slice(0,128)
    const rateKey = await hash('guest-access:v1:'+ip+':'+sessionId.toLowerCase())
    const {data: limit,error: rateError} = await db.rpc('security_guest_rate_consume_internal',{p_key_hash:rateKey,p_limit:30,p_window_seconds:60,p_block_seconds:60})
    if (rateError || !limit) return reply({ok:false,reason:'unavailable'},503)
    if (!limit.allowed) return reply({ok:false,reason:'rate_limited',retry_after:limit.retry_after})
    const {data,error} = await db.rpc('get_guest_session',{p_session_id:sessionId,p_token:token})
    if (error || !data) return reply({ok:false,reason:'unavailable'},503)
    return reply(data)
  } catch {
    return reply({ok:false,reason:'unavailable'},503)
  }
})
