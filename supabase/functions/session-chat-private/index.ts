import {createClient} from 'npm:@supabase/supabase-js@2.49.4'
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const max=10485760,bucket='session-chat-private'
const extAllowed=new Set(['jpg','jpeg','png','webp','gif','heic','heif','avif','bmp','mp4','mov','webm','m4v','avi','mkv','mpeg','mpg','pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv','odt','ods','odp'])
const fields='id,sender,text,file_name,file_type,file_size,created_at'
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('')
async function bounded(req:Request){
 if(!req.body||Number(req.headers.get('content-length')||0)>14000000)throw Error('body')
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw=''
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>14000000){await reader.cancel();throw Error('body')}raw+=decoder.decode(value,{stream:true})}return JSON.parse(raw+decoder.decode())}finally{reader.releaseLock()}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 if(req.method!=='POST')return reply({error:'Método inválido'},405)
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const ip=(req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',').pop()?.trim()||'unknown').slice(0,128)
  const {data:rate,error:rateError}=await db.rpc('security_guest_rate_consume_internal',{p_key_hash:await hash('session-chat-ip:'+ip),p_limit:180,p_window_seconds:60,p_block_seconds:60})
  if(rateError||!rate?.allowed)return reply({error:'Aguarde um momento e tente novamente.'},429)
  let b:any;try{b=await bounded(req)}catch{return reply({error:'Dados inválidos ou arquivo muito grande'},413)}
  if(typeof b.session_id!=='string'||!uuid.test(b.session_id))return reply({error:'Consulta inválida'},400)
  const id=b.session_id
  const {data:s,error:se}=await db.from('sessions').select('id,created_by,status,guest_link_active,consultation_started_at,consultation_duration_seconds,ended_at').eq('id',id).maybeSingle()
  if(se||!s)return reply({error:'Acesso indisponível'},403)
  const guest=typeof b.token==='string'
  if(guest){
    if(!/^[0-9a-f]{32}$/i.test(b.token))return reply({error:'Acesso indisponível'},403)
    const {data:access,error}=await db.rpc('get_guest_session',{p_session_id:id,p_token:b.token})
    if(error||!access?.ok)return reply({error:'Acesso indisponível'},403)
  }else{
    const jwt=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'')
    const {data:{user},error}=await db.auth.getUser(jwt)
    if(error||!user)return reply({error:'Acesso indisponível'},403)
    const {data:p}=await db.from('profiles').select('role,active').eq('id',user.id).maybeSingle()
    if(!p?.active||!(p.role==='admin'||p.role==='tarologist'&&user.id===s.created_by))return reply({error:'Acesso indisponível'},403)
    if(b.action==='start'&&user.id!==s.created_by)return reply({error:'Somente o responsável pode iniciar a consulta'},403)
  }
  const active=s.status==='live'&&s.guest_link_active
  if(b.action==='start'){
    if(guest||!active)return reply({error:'Consulta indisponível'},403)
    if(!s.consultation_started_at){
      const {error}=await db.from('sessions').update({consultation_started_at:new Date(Date.now()+10000).toISOString()}).eq('id',id).eq('status','live').is('consultation_started_at',null)
      if(error)return reply({error:'Não foi possível iniciar o cronômetro'},409)
    }
    const {data}=await db.from('sessions').select('consultation_started_at').eq('id',id).single()
    return reply({started_at:data?.consultation_started_at,server_now:Date.now()})
  }
  if(b.action==='location'){
    if(!guest||b.consent!==true)return reply({error:'Autorização necessária'},403)
    const {latitude,longitude,accuracy_m}=b
    if(![latitude,longitude,accuracy_m].every(v=>typeof v==='number'&&Number.isFinite(v))||Math.abs(latitude)>90||Math.abs(longitude)>180||accuracy_m<0||accuracy_m>100000)return reply({error:'Localização inválida'},400)
    const clean=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):''
    const {error}=await db.from('session_guest_location').upsert({session_id:id,latitude,longitude,accuracy_m,address:clean(b.address,240),house_number:clean(b.house_number,30),postal_code:clean(b.postal_code,30),captured_at:new Date().toISOString()},{onConflict:'session_id',ignoreDuplicates:true})
    return error?reply({error:'Não foi possível salvar a localização'},409):reply({ok:true})
  }
  if(b.action==='list'){
    const result=guest&&!s.consultation_started_at?{data:[],error:null}:await db.from('session_chat_entries').select(fields).eq('session_id',id).eq('ready',true).order('created_at').order('id').limit(500)
    if(result.error)return reply({error:'Não foi possível carregar o chat'},503)
    const location=guest?null:(await db.from('session_guest_location').select('latitude,longitude,accuracy_m,address,house_number,postal_code,captured_at').eq('session_id',id).maybeSingle()).data
    return reply({messages:result.data,started_at:s.consultation_started_at,duration:s.consultation_duration_seconds,location,server_now:Date.now()})
  }
  if(b.action==='download'){
    if(guest&&!s.consultation_started_at)return reply({error:'Acesso indisponível'},403)
    if(typeof b.message_id!=='string'||!uuid.test(b.message_id))return reply({error:'Anexo inválido'},400)
    const {data:m}=await db.from('session_chat_entries').select('file_path,file_name').eq('id',b.message_id).eq('session_id',id).eq('ready',true).maybeSingle()
    if(!m?.file_path)return reply({error:'Anexo indisponível'},404)
    const {data,error}=await db.storage.from(bucket).createSignedUrl(m.file_path,60,{download:m.file_name||'anexo'})
    return error||!data?reply({error:'Anexo indisponível'},404):reply({url:data.signedUrl})
  }
  if(b.action!=='send'||!active||!s.consultation_started_at)return reply({error:'Aguarde o início da consulta'},403)
  const text=typeof b.text==='string'?b.text.trim().slice(0,500):''
  const sender=guest?'guest':'host'
  if(!b.file){
    if(!text)return reply({error:'Mensagem vazia'},400)
    const {data,error}=await db.from('session_chat_entries').insert({session_id:id,sender,text}).select(fields).single()
    return error?reply({error:'Não foi possível enviar. Limite da consulta ou falha de conexão.'},409):reply({message:data})
  }
  const name=typeof b.file.name==='string'?b.file.name.replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,180):''
  const ext=name.split('.').pop()?.toLowerCase()||''
  if(!name||!extAllowed.has(ext)||typeof b.file.data!=='string'||b.file.data.length>13981016)return reply({error:'Formato ou tamanho não permitido'},400)
  let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b.file.data),c=>c.charCodeAt(0))}catch{return reply({error:'Arquivo inválido'},400)}
  if(!bytes.length||bytes.length>max)return reply({error:'Limite de 10 MB por arquivo'},400)
  // All attachments are untrusted binary downloads, never inline HTML or executable content.
  const mid=crypto.randomUUID(),path=id+'/'+mid+'.bin'
  const {error:reserve}=await db.from('session_chat_entries').insert({id:mid,session_id:id,sender,text,file_name:name,file_type:'application/octet-stream',file_size:bytes.length,file_path:path,ready:false})
  if(reserve)return reply({error:'Limite de mensagens ou 50 MB por consulta atingido'},409)
  const {error:upload}=await db.storage.from(bucket).upload(path,bytes,{contentType:'application/octet-stream',upsert:false})
  if(upload){await db.from('session_chat_entries').delete().eq('id',mid);return reply({error:'Não foi possível armazenar o arquivo'},503)}
  const {data,error}=await db.from('session_chat_entries').update({ready:true}).eq('id',mid).select(fields).single()
  if(error){await db.storage.from(bucket).remove([path]);await db.from('session_chat_entries').delete().eq('id',mid);return reply({error:'Não foi possível confirmar o envio'},503)}
  return reply({message:data})
 }catch{return reply({error:'Não foi possível concluir a operação'},503)}
})
