import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { json, options, readJsonObject, randomHex, sha256Hex } from '../_shared/http.ts'

const url=Deno.env.get('SUPABASE_URL')!
const anon=Deno.env.get('SUPABASE_ANON_KEY')!
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}})

const context=async(request:Request)=>{
  const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')
  if(!token)return null
  const client=createClient(url,anon,{auth:{autoRefreshToken:false,persistSession:false}})
  const {data:{user}}=await client.auth.getUser(token)
  if(!user)return null
  const {data:profile}=await admin.from('profiles').select('id,active,role').eq('id',user.id).single()
  return profile?.active?{user,profile}:null
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return options(request)
  if(request.method!=='POST')return json(request,{error:'method_not_allowed'},405)
  const ctx=await context(request)
  if(!ctx)return json(request,{error:'unauthorized'},401)
  const {data:rate,error:rateError}=await admin.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex('nfc-admin:'+ctx.user.id),p_limit:180,p_window_seconds:60,p_block_seconds:60})
  if(rateError||!rate)return json(request,{error:'temporarily_unavailable'},503)
  if(!rate.allowed)return json(request,{error:'rate_limited',retry_after:rate.retry_after},429)
  let body:Record<string,unknown>
  try{body=await readJsonObject(request,8192)}catch{return json(request,{error:'invalid_json'},400)}
  const action=String(body.action??'')
  const isAdmin=ctx.profile.role==='admin'

  if(action==='create_reader'&&!isAdmin)return json(request,{error:'kit_provisioning_required'},403)

  if(action==='create_reader'){
    const label=String(body.label??'').trim()
    if(label.length<1||label.length>80)return json(request,{error:'invalid_label'},400)
    const token=randomHex(32)
    const {data:reader,error}=await admin.from('nfc_readers').insert({owner_id:ctx.user.id,label}).select('id,label,enabled,created_at').single()
    if(error||!reader)return json(request,{error:'reader_create_failed'},500)
    const {error:secretError}=await admin.from('nfc_reader_secrets').insert({reader_id:reader.id,sha256_hex:await sha256Hex(token)})
    if(secretError){await admin.from('nfc_readers').delete().eq('id',reader.id);return json(request,{error:'reader_secret_failed'},500)}
    return json(request,{reader,token_once:token,ingest_url:url+'/functions/v1/nfc-ingest'},201)
  }

  const readerId=String(body.reader_id??'')
  if(!/^[0-9a-f-]{36}$/i.test(readerId))return json(request,{error:'invalid_reader_id'},400)
  const {data:reader}=await admin.from('nfc_readers').select('id,label,enabled,active_session_id,kit_id,owner_id').eq('id',readerId).eq('owner_id',ctx.user.id).single()
  if(!reader)return json(request,{error:'reader_not_found'},404)

  if(action==='set_session'){
    if(reader.kit_id){
      const {data:kit}=await admin.from('nfc_kits').select('status,owner_id').eq('id',reader.kit_id).maybeSingle()
      if(!kit||kit.status!=='active'||kit.owner_id!==ctx.user.id)return json(request,{error:'kit_not_active'},409)
    }
    const sessionId=body.session_id?String(body.session_id):null
    if(sessionId){
      const {data:session}=await admin.from('sessions').select('id').eq('id',sessionId).eq('created_by',ctx.user.id).eq('status','live').single()
      if(!session)return json(request,{error:'session_not_found_or_not_live'},409)
    }
    const {error}=await admin.from('nfc_readers').update({active_session_id:sessionId,updated_at:new Date().toISOString()}).eq('id',readerId).eq('owner_id',ctx.user.id)
    return error?json(request,{error:'session_update_failed'},500):json(request,{reader_id:readerId,active_session_id:sessionId})
  }

  if(['rotate_token','disable','enable','bind_tag'].includes(action)&&!isAdmin)return json(request,{error:'admin_required'},403)

  if(action==='rotate_token'){
    const token=randomHex(32)
    const {error}=await admin.from('nfc_reader_secrets').upsert({reader_id:readerId,sha256_hex:await sha256Hex(token),rotated_at:new Date().toISOString()})
    return error?json(request,{error:'token_rotation_failed'},500):json(request,{reader_id:readerId,token_once:token})
  }
  if(action==='disable'||action==='enable'){
    const {error}=await admin.from('nfc_readers').update({enabled:action==='enable',updated_at:new Date().toISOString()}).eq('id',readerId)
    return error?json(request,{error:'reader_update_failed'},500):json(request,{reader_id:readerId,enabled:action==='enable'})
  }
  if(action==='bind_tag'){
    if(reader.kit_id)return json(request,{error:'kit_managed_binding_use_kits_admin'},409)
    const uid=String(body.uid_hex??'').toUpperCase()
    const cardId=Number(body.card_id)
    if(!/^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)||!Number.isInteger(cardId))return json(request,{error:'invalid_binding'},400)
    const {data:card}=await admin.from('cards').select('id').eq('id',cardId).single()
    if(!card)return json(request,{error:'card_not_found'},404)
    const {data,error}=await admin.from('nfc_tag_bindings').upsert({owner_id:ctx.user.id,uid_hex:uid,card_id:cardId},{onConflict:'owner_id,uid_hex'}).select('uid_hex,card_id,created_at').single()
    return error?json(request,{error:'binding_failed'},409):json(request,{binding:data})
  }
  return json(request,{error:'unknown_action'},400)
})
