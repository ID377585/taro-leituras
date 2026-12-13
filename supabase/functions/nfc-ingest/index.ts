import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { json, options, readJsonObject, sha256Hex } from '../_shared/http.ts'

const url=Deno.env.get('SUPABASE_URL')!
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}})

Deno.serve(async request=>{
 if(request.method==='OPTIONS')return options(request)
 if(request.method!=='POST')return json(request,{error:'method_not_allowed'},405)
 const readerId=request.headers.get('x-reader-id')??''
 const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')??''
 if(!/^[0-9a-f-]{36}$/i.test(readerId)||!/^[0-9a-f]{64}$/i.test(token))return json(request,{error:'invalid_reader_credentials'},401)
 const ip=(request.headers.get('x-real-ip')||request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()||'unknown').slice(0,128)
 const {data:ipLimit,error:ipError}=await db.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex('nfc-ingest-ip:'+ip),p_limit:240,p_window_seconds:60,p_block_seconds:60})
 if(ipError||!ipLimit)return json(request,{error:'temporarily_unavailable'},503)
 if(!ipLimit.allowed)return json(request,{error:'rate_limited',retry_after:ipLimit.retry_after},429)
 const {data:reader}=await db.from('nfc_readers').select('id,owner_id,enabled,active_session_id,kit_id').eq('id',readerId).single()
 if(!reader)return json(request,{error:'invalid_reader_credentials'},401)
 const {data:secret}=await db.from('nfc_reader_secrets').select('sha256_hex').eq('reader_id',readerId).single()
 if(!secret||(await sha256Hex(token))!==secret.sha256_hex)return json(request,{error:'invalid_reader_credentials'},401)
 const {data:owner}=await db.from('profiles').select('role,active').eq('id',reader.owner_id).maybeSingle()
 if(!owner?.active||!['admin','tarologist'].includes(owner.role))return json(request,{error:'reader_disabled'},403)
 const {data:readerLimit,error:readerRateError}=await db.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex('nfc-ingest-reader:'+readerId),p_limit:120,p_window_seconds:60,p_block_seconds:60})
 if(readerRateError||!readerLimit)return json(request,{error:'temporarily_unavailable'},503)
 if(!readerLimit.allowed)return json(request,{error:'rate_limited',retry_after:readerLimit.retry_after},429)
 let body:Record<string,unknown>
 try{body=await readJsonObject(request,4096)}catch{return json(request,{error:'invalid_json'},400)}

 if(body.action==='heartbeat'){
   const firmware=String(body.firmware_version??'').slice(0,40)
   const wifi=String(body.wifi_ssid??'').slice(0,80)
   const rssi=Number(body.wifi_rssi)
   const setupMode=Boolean(body.setup_mode)
   const d=body.diagnostics
   const diag=(d&&typeof d==='object'&&!Array.isArray(d))?d as Record<string,unknown>:null
   const diagnostics=diag?{
     pn532_ready:typeof diag.pn532_ready==='boolean'?diag.pn532_ready:null,
     queue_count:typeof diag.queue_count==='number'&&Number.isInteger(diag.queue_count)&&diag.queue_count>=0&&diag.queue_count<=12?diag.queue_count:null,
     queue_fault:typeof diag.queue_fault==='boolean'?diag.queue_fault:null,
     queue_blocked:typeof diag.queue_blocked==='boolean'?diag.queue_blocked:null,
     flash_encrypted:typeof diag.flash_encrypted==='boolean'?diag.flash_encrypted:null,
     nvs_encryption_configured:typeof diag.nvs_encryption_configured==='boolean'?diag.nvs_encryption_configured:null,
     secure_boot_enabled:typeof diag.secure_boot_enabled==='boolean'?diag.secure_boot_enabled:null,
     uptime_s:typeof diag.uptime_s==='number'&&Number.isInteger(diag.uptime_s)&&diag.uptime_s>=0&&diag.uptime_s<=4294967?diag.uptime_s:null,
   }:null
   const {error}=await db.from('nfc_readers').update({
     firmware_version:firmware,wifi_ssid:wifi,diagnostics,
     wifi_rssi:Number.isFinite(rssi)?Math.max(-120,Math.min(0,Math.round(rssi))):null,
     last_seen_at:new Date().toISOString(),setup_mode:setupMode,updated_at:new Date().toISOString(),
   }).eq('id',readerId)
   if(error)return json(request,{error:'heartbeat_failed'},500)
   const response=json(request,{ok:true,enabled:reader.enabled})
   if(reader.enabled)response.headers.set('x-taro-scope',reader.owner_id+':'+(reader.active_session_id??'-'))
   return response
 }

 if(!reader.enabled)return json(request,{error:'reader_disabled'},403)

 let kit:any=null
 if(reader.kit_id){
   const {data}=await db.from('nfc_kits').select('id,status,owner_id').eq('id',reader.kit_id).maybeSingle()
   kit=data
   if(!kit)return json(request,{error:'kit_not_found'},409)
   if(['suspended','retired'].includes(kit.status))return json(request,{error:'kit_inactive'},403)
   if(kit.status==='active'&&kit.owner_id!==reader.owner_id)return json(request,{error:'kit_owner_mismatch'},403)
 }

 const queued=body.action==='queued_scan_v1'
 const uid=String((queued?body.queued_uid_hex:body.uid_hex)??'').toUpperCase().replace(/[^0-9A-F]/g,'')
 const eventKey=String(body.event_key??'').toUpperCase()
 const expectedScope=reader.owner_id+':'+(reader.active_session_id??'-')
 if(queued&&body.queue_scope!==expectedScope)return json(request,{error:'scan_scope_mismatch'},409)
 if(!/^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)||!/^[0-9A-F]{32}$/.test(eventKey))
   return json(request,{error:'invalid_scan'},400)

 await db.from('nfc_readers').update({
   last_seen_at:new Date().toISOString(),updated_at:new Date().toISOString(),
 }).eq('id',readerId)

 const {data:existing}=await db.from('nfc_scan_events').select('id,event_key,outcome,session_card_id,created_at').eq('reader_id',readerId).eq('owner_id',reader.owner_id).eq('event_key',eventKey).maybeSingle()
 if(existing)return json(request,{duplicate:true,event:existing})

 let binding:any=null
 if(reader.kit_id){
   const {data}=await db.from('nfc_kit_cards').select('card_id,verified').eq('kit_id',reader.kit_id).eq('uid_hex',uid).maybeSingle()
   binding=data?.verified?data:null
 }else{
   const {data}=await db.from('nfc_tag_bindings').select('card_id').eq('owner_id',reader.owner_id).eq('uid_hex',uid).maybeSingle()
   binding=data
 }

 const sessionId=reader.active_session_id as string|null
 const canMap=Boolean(sessionId)&&(!kit||kit.status==='active')
 const outcome=!sessionId?'no_session':!binding||!canMap?'unmapped':'mapped'
 const cardId=outcome==='mapped'?binding.card_id:null

 const {data:event,error}=await db.from('nfc_scan_events').insert({
   event_key:eventKey,reader_id:readerId,owner_id:reader.owner_id,
   session_id:sessionId,uid_hex:uid,card_id:cardId,outcome,
 }).select('id,event_key,outcome,session_id,card_id,session_card_id,created_at').single()

 if(!error&&event)return json(request,{duplicate:false,event},201)
 if(error?.code==='23505'){
   const {data:duplicate}=await db.from('nfc_scan_events').select('id,event_key,outcome,session_card_id,created_at').eq('reader_id',readerId).eq('owner_id',reader.owner_id).eq('event_key',eventKey).single()
   if(duplicate)return json(request,{duplicate:true,event:duplicate})
 }
 return json(request,{error:'scan_not_recorded'},error?.code==='22023'?409:500)
})
