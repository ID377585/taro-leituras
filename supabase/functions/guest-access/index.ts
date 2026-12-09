import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const readBoundedBody = async (req: Request): Promise<string | null> => {
  const declared = Number(req.headers.get('content-length') || '0')
  if (!Number.isFinite(declared) || declared > 1024 || declared < 0 || !req.body) return null
  const reader = req.body.getReader()
  const decoder = new TextDecoder('utf-8',{fatal:true})
  let size=0, text=''
  try {
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>1024){ await reader.cancel(); return null }
      text+=decoder.decode(value,{stream:true})
    }
    return text+decoder.decode()
  } catch { return null }
  finally {reader.releaseLock()}
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {...cors, 'Content-Type': 'application/json'},
})
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('')
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:cors})
  if (req.method !== 'POST') return reply({ok:false,reason:'invalid'},405)
  try {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') ?? '')) return reply({ok:false,reason:'invalid'},415)
    const raw = await readBoundedBody(req)
    if (raw === null) return reply({ok:false,reason:'invalid'},413)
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
    // Aggregate requests before creating a per-room limiter row, including arbitrary room IDs.
    const ipKey = await hash('guest-access:ip:v2:'+ip)
    const {data: ipLimit,error: ipError} = await db.rpc('security_guest_rate_consume_internal',{p_key_hash:ipKey,p_limit:120,p_window_seconds:60,p_block_seconds:60})
    if (ipError || !ipLimit) return reply({ok:false,reason:'unavailable'},503)
    if (!ipLimit.allowed) return reply({ok:false,reason:'rate_limited',retry_after:ipLimit.retry_after})
    const rateKey = await hash('guest-access:v1:'+ip+':'+sessionId.toLowerCase())
    const {data: limit,error: rateError} = await db.rpc('security_guest_rate_consume_internal',{p_key_hash:rateKey,p_limit:30,p_window_seconds:60,p_block_seconds:60})
    if (rateError || !limit) return reply({ok:false,reason:'unavailable'},503)
    if (!limit.allowed) return reply({ok:false,reason:'rate_limited',retry_after:limit.retry_after})
    const {data,error} = await db.rpc('get_guest_session',{p_session_id:sessionId,p_token:token})
    if (error || !data) return reply({ok:false,reason:'unavailable'},503)
    if (data.ok === true) {
      const {data:logo,error:logoError}=await db.rpc('guest_waiting_logo',{p_session_id:sessionId,p_token:token})
      if(!logoError&&typeof logo==='string'&&logo.length<=240000)data.waiting_logo=logo
    }
    return reply(data)
  } catch {
    return reply({ok:false,reason:'unavailable'},503)
  }
})
