export const corsHeaders = (request: Request) => {
  const origin = request.headers.get('origin') ?? ''
  const allowed = (Deno.env.get('ALLOWED_WEB_ORIGINS') ?? '').split(',').map(v => v.trim()).filter(Boolean)
  const allowOrigin = allowed.includes(origin) ? origin : (allowed.length === 0 ? '*' : 'null')
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-reader-id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
  }
}

export const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(request) })

export const options = (request: Request) => new Response(null, { status: 204, headers: corsHeaders(request) })

export const sha256Hex = async (value: string) => {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export const randomHex = (bytes = 32) => {
  const data = new Uint8Array(bytes)
  crypto.getRandomValues(data)
  return [...data].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
