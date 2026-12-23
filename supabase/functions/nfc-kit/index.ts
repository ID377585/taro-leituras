import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { json, options, readJsonObject, randomHex, sha256Hex } from '../_shared/http.ts'

const url=Deno.env.get('SUPABASE_URL')!
const anon=Deno.env.get('SUPABASE_ANON_KEY')!
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}})

const normalizeCode=(value:unknown)=>String(value??'').toUpperCase().replace(/[^A-Z0-9]/g,'')
const activationCode=()=>{
  const value=randomHex(6).toUpperCase()
  return 'TARO-'+value.slice(0,4)+'-'+value.slice(4,8)+'-'+value.slice(8,12)
}
const setupPin=()=>{
  const bytes=new Uint32Array(1); crypto.getRandomValues(bytes)
  return String(10000000+(bytes[0]%90000000))
}
const authContext=async(request:Request)=>{
  const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')
  if(!token)return null
  const client=createClient(url,anon,{auth:{autoRefreshToken:false,persistSession:false}})
  const {data:{user}}=await client.auth.getUser(token)
  if(!user)return null
  const {data:profile}=await admin.from('profiles').select('id,role,active,full_name').eq('id',user.id).single()
  if(!profile?.active)return null
  return {user,profile}
}
const kitDetails=async(kitRow:any,showSecret:boolean)=>{
  const [{data:reader},{count},{data:secret}]=await Promise.all([
    admin.from('nfc_readers').select('id,label,enabled,device_serial,firmware_version,wifi_ssid,wifi_rssi,last_seen_at,setup_mode,active_session_id,sensor_ready,sensor_reported_at').eq('kit_id',kitRow.id).maybeSingle(),
    admin.from('nfc_kit_cards').select('*',{count:'exact',head:true}).eq('kit_id',kitRow.id),
    showSecret?admin.from('nfc_kit_secrets').select('setup_pin,activation_used_at').eq('kit_id',kitRow.id).maybeSingle():Promise.resolve({data:null}),
  ])
  return {...kitRow,reader,mapped_cards:count??0,setup_pin:showSecret?secret?.setup_pin:null,activation_used_at:showSecret?secret?.activation_used_at:null}
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return options(request)
  if(request.method!=='POST')return json(request,{error:'method_not_allowed'},405)
  const ctx=await authContext(request)
  if(!ctx)return json(request,{error:'unauthorized'},401)
  const {data:rate,error:rateError}=await admin.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex('nfc-kit:'+ctx.user.id),p_limit:180,p_window_seconds:60,p_block_seconds:60})
  if(rateError||!rate)return json(request,{error:'temporarily_unavailable'},503)
  if(!rate.allowed)return json(request,{error:'rate_limited',retry_after:rate.retry_after},429)
  let body:Record<string,unknown>
  try{body=await readJsonObject(request,32768)}catch{return json(request,{error:'invalid_json'},400)}
  const action=String(body.action??'')
  const isAdmin=ctx.profile.role==='admin'
  const isProfessional=ctx.profile.role==='admin'||ctx.profile.role==='tarologist'
  if(!isProfessional)return json(request,{error:'professional_account_required'},403)

  if(action==='list'){
    let query=admin.from('nfc_kits').select('*').order('created_at',{ascending:false})
    if(!isAdmin)query=query.eq('owner_id',ctx.user.id)
    const {data,error}=await query
    if(error)return json(request,{error:'kit_list_failed'},500)
    const kits=await Promise.all((data??[]).map(row=>kitDetails(row,isAdmin||row.owner_id===ctx.user.id)))
    return json(request,{kits})
  }

  if(action==='activate'){
    const {data:activationRate,error:activationRateError}=await admin.rpc('security_guest_rate_consume_internal',{p_key_hash:await sha256Hex('nfc-kit-activation:'+ctx.user.id),p_limit:10,p_window_seconds:600,p_block_seconds:600})
    if(activationRateError||!activationRate)return json(request,{error:'temporarily_unavailable'},503)
    if(!activationRate.allowed)return json(request,{error:'rate_limited',retry_after:activationRate.retry_after},429)
    const normalized=normalizeCode(body.activation_code)
    if(normalized.length<12||normalized.length>32)return json(request,{error:'invalid_activation_code'},400)
    const hash=await sha256Hex(normalized)
    const {data,error}=await admin.rpc('nfc_activate_kit_internal',{
      p_user_id:ctx.user.id,p_email:ctx.user.email??'',p_activation_hash:hash,
    })
    if(error||!data?.[0]){
      const message=String(error?.message??'')
      if(message.includes('another account'))return json(request,{error:'activation_email_mismatch'},403)
      if(message.includes('professional account'))return json(request,{error:'professional_account_required'},403)
      return json(request,{error:'activation_failed'},409)
    }
    return json(request,{kit:data[0]})
  }

  if(!isAdmin)return json(request,{error:'admin_required'},403)

  if(action==='create_kit'){
    const label=String(body.label??'').trim()
    const deckName=String(body.deck_name??'').trim()
    const intendedEmail=String(body.intended_email??'').trim().toLowerCase()||null
    const total=Number(body.card_total??78)
    if(label.length<1||label.length>100||deckName.length<1||deckName.length>120||!Number.isInteger(total)||total<1||total>200)
      return json(request,{error:'invalid_kit_data'},400)
    const suffix=randomHex(4).toUpperCase()
    const kitCode='KIT-'+suffix
    const apSsid='TaroKit-'+suffix.slice(-6)
    const code=activationCode()
    const pin=setupPin()
    const readerToken=randomHex(32)
    const serial='TL-'+randomHex(4).toUpperCase()
    let readerId:string|null=null
    let kitId:string|null=null
    try{
      const {data:reader,error:readerError}=await admin.from('nfc_readers').insert({
        owner_id:ctx.user.id,label:label+' · leitor',enabled:true,device_serial:serial,
      }).select('id').single()
      if(readerError||!reader)throw new Error('reader_create_failed')
      readerId=reader.id
      const {error:secretError}=await admin.from('nfc_reader_secrets').insert({
        reader_id:reader.id,sha256_hex:await sha256Hex(readerToken),
      })
      if(secretError)throw new Error('reader_secret_failed')
      const {data:kitRow,error:kitError}=await admin.from('nfc_kits').insert({
        kit_code:kitCode,label,deck_name:deckName,card_total:total,status:'draft',
        intended_email:intendedEmail,owner_id:null,created_by:ctx.user.id,wifi_ap_ssid:apSsid,
      }).select('*').single()
      if(kitError||!kitRow)throw new Error('kit_create_failed')
      kitId=kitRow.id
      const {error:linkError}=await admin.from('nfc_readers').update({kit_id:kitId}).eq('id',readerId)
      if(linkError)throw new Error('reader_link_failed')
      const {error:kitSecretError}=await admin.from('nfc_kit_secrets').insert({
        kit_id:kitId,activation_sha256:await sha256Hex(normalizeCode(code)),setup_pin:pin,
      })
      if(kitSecretError)throw new Error('kit_secret_failed')
      await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:'created',details:{deck_name:deckName,card_total:total}})
      return json(request,{
        kit:await kitDetails(kitRow,true),
        activation_code_once:code,reader_token_once:readerToken,
        reader_id:readerId,setup_pin:pin,wifi_ap_ssid:apSsid,
        ingest_url:url+'/functions/v1/nfc-ingest',
        firmware_values:{KIT_CODE:kitCode,DEVICE_AP_SSID:apSsid,DEVICE_SETUP_PIN:pin,NFC_READER_ID:readerId,NFC_READER_TOKEN:readerToken,NFC_INGEST_URL:url+'/functions/v1/nfc-ingest'},
      },201)
    }catch(error){
      if(kitId)await admin.from('nfc_kits').delete().eq('id',kitId)
      if(readerId)await admin.from('nfc_readers').delete().eq('id',readerId)
      return json(request,{error:(error as Error).message||'kit_create_failed'},500)
    }
  }

  const kitId=String(body.kit_id??'')
  if(!/^[0-9a-f-]{36}$/i.test(kitId))return json(request,{error:'invalid_kit_id'},400)
  const {data:kitRow}=await admin.from('nfc_kits').select('*').eq('id',kitId).maybeSingle()
  if(!kitRow)return json(request,{error:'kit_not_found'},404)

  if(action==='bind_card'){
    if(!['draft','ready'].includes(kitRow.status))return json(request,{error:'kit_not_editable'},409)
    const uid=String(body.uid_hex??'').toUpperCase().replace(/[^0-9A-F]/g,'')
    const cardId=Number(body.card_id)
    if(!/^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)||!Number.isInteger(cardId))
      return json(request,{error:'invalid_binding'},400)
    const {data:card}=await admin.from('cards').select('id').eq('id',cardId).maybeSingle()
    if(!card)return json(request,{error:'card_not_found'},404)
    await admin.from('nfc_kit_cards').delete().eq('kit_id',kitId).or('uid_hex.eq.'+uid+',card_id.eq.'+cardId)
    const {data,error}=await admin.from('nfc_kit_cards').insert({kit_id:kitId,uid_hex:uid,card_id:cardId,verified:false}).select('*').single()
    if(error)return json(request,{error:'binding_failed'},409)
    await admin.from('nfc_kits').update({status:'draft',verified_at:null,updated_at:new Date().toISOString()}).eq('id',kitId)
    await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:'card_bound',details:{uid_hex:uid,card_id:cardId}})
    return json(request,{binding:data})
  }

  if(action==='verify_kit'){
    const {count}=await admin.from('nfc_kit_cards').select('*',{count:'exact',head:true}).eq('kit_id',kitId)
    if((count??0)!==kitRow.card_total)return json(request,{error:'card_count_mismatch',expected:kitRow.card_total,mapped:count??0},409)
    const now=new Date().toISOString()
    await admin.from('nfc_kit_cards').update({verified:true,verified_at:now}).eq('kit_id',kitId)
    const {data,error}=await admin.from('nfc_kits').update({status:'ready',verified_at:now,updated_at:now}).eq('id',kitId).select('*').single()
    if(error)return json(request,{error:'verify_failed'},500)
    await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:'verified',details:{mapped:count}})
    return json(request,{kit:await kitDetails(data,true)})
  }

  if(action==='mark_shipped'){
    if(kitRow.status!=='ready')return json(request,{error:'kit_not_ready'},409)
    const intended=String(body.intended_email??kitRow.intended_email??'').trim().toLowerCase()||null
    const now=new Date().toISOString()
    const {data,error}=await admin.from('nfc_kits').update({status:'shipped',shipped_at:now,intended_email:intended,updated_at:now}).eq('id',kitId).select('*').single()
    if(error)return json(request,{error:'ship_failed'},500)
    await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:'shipped',details:{intended_email:intended}})
    return json(request,{kit:await kitDetails(data,true)})
  }

  if(action==='reissue_activation'){
    if(kitRow.owner_id||!['draft','ready','shipped'].includes(kitRow.status))return json(request,{error:'kit_already_owned'},409)
    const code=activationCode()
    const intended=String(body.intended_email??kitRow.intended_email??'').trim().toLowerCase()||null
    await admin.from('nfc_kits').update({intended_email:intended,updated_at:new Date().toISOString()}).eq('id',kitId)
    const {error}=await admin.from('nfc_kit_secrets').update({
      activation_sha256:await sha256Hex(normalizeCode(code)),activation_used_at:null,activation_expires_at:null,updated_at:new Date().toISOString(),
    }).eq('kit_id',kitId)
    if(error)return json(request,{error:'activation_reissue_failed'},500)
    return json(request,{activation_code_once:code,intended_email:intended})
  }

  if(action==='transfer_reset'){
    if(!kitRow.owner_id)return json(request,{error:'kit_has_no_owner'},409)
    const code=activationCode()
    const intended=String(body.intended_email??'').trim().toLowerCase()||null
    const {data:reader}=await admin.from('nfc_readers').select('id').eq('kit_id',kitId).maybeSingle()
    if(!reader)return json(request,{error:'reader_not_found'},409)
    await admin.from('nfc_kits').update({owner_id:null,status:'ready',intended_email:intended,activated_at:null,updated_at:new Date().toISOString()}).eq('id',kitId)
    await admin.from('nfc_readers').update({owner_id:ctx.user.id,enabled:false,active_session_id:null,updated_at:new Date().toISOString()}).eq('id',reader.id)
    await admin.from('nfc_kit_secrets').update({activation_sha256:await sha256Hex(normalizeCode(code)),activation_used_at:null,activation_expires_at:null,updated_at:new Date().toISOString()}).eq('kit_id',kitId)
    await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:'transfer_reset',details:{intended_email:intended}})
    return json(request,{activation_code_once:code,intended_email:intended})
  }

  if(action==='set_status'){
    const status=String(body.status??'')
    if(!['suspended','active','retired'].includes(status))return json(request,{error:'invalid_status'},400)
    if(status==='active'&&!kitRow.owner_id)return json(request,{error:'owner_required'},409)
    const {data:reader}=await admin.from('nfc_readers').select('id').eq('kit_id',kitId).maybeSingle()
    const next=status==='active'?'active':status
    await admin.from('nfc_kits').update({status:next,updated_at:new Date().toISOString()}).eq('id',kitId)
    if(reader)await admin.from('nfc_readers').update({enabled:status==='active'}).eq('id',reader.id)
    await admin.from('nfc_kit_events').insert({kit_id:kitId,actor_id:ctx.user.id,event_type:status==='active'?'reactivated':status,details:{}})
    return json(request,{ok:true,status:next})
  }

  if(action==='recent_scans'){
    const {data:reader}=await admin.from('nfc_readers').select('id').eq('kit_id',kitId).maybeSingle()
    if(!reader)return json(request,{scans:[]})
    const {data,error}=await admin.from('nfc_scan_events')
      .select('id,uid_hex,outcome,card_id,created_at')
      .eq('reader_id',reader.id).order('created_at',{ascending:false}).limit(30)
    return error?json(request,{error:'scans_load_failed'},500):json(request,{scans:data??[]})
  }

  if(action==='kit_cards'){
    const {data,error}=await admin.from('nfc_kit_cards').select('uid_hex,card_id,verified,verified_at,cards(name)').eq('kit_id',kitId).order('card_id')
    return error?json(request,{error:'cards_load_failed'},500):json(request,{cards:data??[]})
  }

  return json(request,{error:'unknown_action'},400)
})
