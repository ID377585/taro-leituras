import {createClient} from 'https://esm.sh/@supabase/supabase-js@2'
import {json,sha256Hex} from '../_shared/http.ts'
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{autoRefreshToken:false,persistSession:false}})
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
Deno.serve(async request=>{
  if(request.method!=='GET')return json(request,{error:'method_not_allowed'},405)
  // Emergency stop / default off, even if the function is deployed.
  if(Deno.env.get('NFC_OTA_ENABLED')!=='true')return json(request,{error:'ota_disabled'},503)
  const id=request.headers.get('x-reader-id')??''
  const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')??''
  if(!uuid.test(id)||!/^[0-9a-f]{64}$/i.test(token))return json(request,{error:'invalid_reader'},401)
  const ip=(request.headers.get('x-real-ip')||request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()||'unknown').slice(0,128)
  const limit=async(key:string,max:number)=>{
    const {data,error}=await db.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex(key),p_limit:max,p_window_seconds:60,p_block_seconds:60})
    return !error&&data?.allowed===true
  }
  if(!await limit('nfc-ota-ip:'+ip,240))return json(request,{error:'rate_limited'},429)
  const [{data:r},{data:s}]=await Promise.all([
    db.from('nfc_readers').select('id,enabled,owner_id,kit_id,active_session_id').eq('id',id).maybeSingle(),
    db.from('nfc_reader_secrets').select('sha256_hex').eq('reader_id',id).maybeSingle(),
  ])
  if(!r||!s||(await sha256Hex(token))!==s.sha256_hex)return json(request,{error:'invalid_reader'},401)
  if(!r.enabled||!r.kit_id||r.active_session_id)return json(request,{error:'reader_unavailable'},403)
  const [{data:owner},{data:kit}]=await Promise.all([
    db.from('profiles').select('active,role').eq('id',r.owner_id).maybeSingle(),
    db.from('nfc_kits').select('status,owner_id').eq('id',r.kit_id).maybeSingle()
  ])
  if(!owner?.active||!['admin','tarologist'].includes(owner.role)||!kit||kit.status!=='active'||kit.owner_id!==r.owner_id)return json(request,{error:'reader_unavailable'},403)
  if(!await limit('nfc-ota-reader:'+id,80))return json(request,{error:'rate_limited'},429)
  const url=new URL(request.url),kind=url.searchParams.get('artifact')
  if(kind!=='manifest'&&kind!=='image'&&kind!=='chunk')return json(request,{error:'invalid_artifact'},400)
  const bucket=db.storage.from('nfc-firmware-private')
  const {data:manifest,error}=await bucket.download(id+'/current.manifest')
  if(error||!manifest||manifest.size>512)return json(request,{error:'no_release'},404)
  const raw=await manifest.text()
  const parts=raw.split('\n')
  if(parts.length!==7||parts[0]!=='TARO-OTA-1'||parts[1]!==id||!/^[1-9][0-9]{0,9}$/.test(parts[2])||Number(parts[2])>=2147483648||!/^[1-9][0-9]{0,6}$/.test(parts[3])||Number(parts[3])>1310720||!/^[0-9a-f]{64}$/.test(parts[4])||!/^[0-9a-f]{16,160}$/.test(parts[5])||parts[6]!=='')return json(request,{error:'bad_release'},503)
  // The device independently verifies the signature and image hash.
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
  if(kind==='manifest')return new Response(raw,{headers:{...headers,'Content-Type':'text/plain','Content-Length':String(manifest.size)}})
  if(url.searchParams.get('sequence')!==parts[2])return json(request,{error:'release_changed'},409)
  let offset=0,length=Number(parts[3])
  if(kind==='chunk'){
    const o=url.searchParams.get('offset')??'',n=url.searchParams.get('length')??''
    if(!/^(0|[1-9][0-9]{0,6})$/.test(o)||!/^[1-9][0-9]{0,4}$/.test(n))return json(request,{error:'invalid_range'},400)
    offset=Number(o);length=Number(n)
    if(length>32768||offset+length>Number(parts[3]))return json(request,{error:'invalid_range'},416)
  }
  const {data:image,error:err}=await bucket.download(id+'/'+parts[2]+'.bin')
  if(err||!image||image.size!==Number(parts[3]))return json(request,{error:'bad_image'},503)
  const payload=kind==='chunk'?image.slice(offset,offset+length):image
  return new Response(payload,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':String(payload.size)}})
})
