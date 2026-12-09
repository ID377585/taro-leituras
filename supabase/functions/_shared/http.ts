export const corsHeaders = (request: Request) => {
  const origin = request.headers.get('origin') ?? ''
  const defaults = ['https://taro-leituras.vercel.app', 'https://taro-leituras-eta.vercel.app', 'http://localhost:5173']
  const allowed = (Deno.env.get('ALLOWED_WEB_ORIGINS') ?? defaults.join(',')).split(',').map(v => v.trim()).filter(Boolean)
  const allowOrigin = allowed.includes(origin) ? origin : 'null'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-reader-id, x-client-info, x-retry-count',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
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

export const readJsonObject = async (request:Request,maxBytes:number):Promise<Record<string,unknown>> => {
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))throw new Error('content_type')
  const size=Number(request.headers.get('content-length')??'0')
  if(!request.body||!Number.isFinite(size)||size<0||size>maxBytes)throw new Error('size')
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let count=0,raw=''
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      count+=value.byteLength
      if(count>maxBytes){await reader.cancel();throw new Error('size')}
      raw+=decoder.decode(value,{stream:true})
    }
    const data=JSON.parse(raw+decoder.decode())
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('invalid_json')
    return data
  }finally{reader.releaseLock()}
}
