import {createClient} from 'npm:@supabase/supabase-js@2.49.4'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const origin='https://taro-leituras.vercel.app'
export const validFile=(bucket:string,path:string,id:string,owner:string)=>{
 if(typeof path!=='string'||path.length>1024||path.includes('\\')||path.split('/').some(p=>!p||p==='.'||p==='..'))return false
 return bucket==='session-chat-private'?path.startsWith(id+'/'):bucket==='session-photos'&&path.startsWith(owner+'/'+id+'/')
}
Deno.serve(async req=>{
 const cors={'Access-Control-Allow-Origin':req.headers.get('origin')===origin?origin:'null','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'}
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 if(req.method!=='POST')return reply({error:'Metodo invalido'},405)
 try{
  const auth=req.headers.get('authorization')||''
  if(!auth.startsWith('Bearer '))return reply({error:'Login obrigatorio'},401)
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error:authError}=await db.auth.getUser(auth.slice(7))
  if(authError||!user)return reply({error:'Login invalido'},401)
  if(!req.headers.get('content-type')?.includes('application/json')||!req.body)return reply({error:'JSON obrigatorio'},415)
  const reader=req.body.getReader();let raw='',bytes=0;const decoder=new TextDecoder('utf-8',{fatal:true})
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>1024){await reader.cancel();return reply({error:'Dados excessivos'},413)}raw+=decoder.decode(value,{stream:true})}}finally{reader.releaseLock()}
  let body;try{body=JSON.parse(raw+decoder.decode())}catch{return reply({error:'Dados invalidos'},400)}
  if(!body||typeof body.session_id!=='string'||!uuid.test(body.session_id)||body.confirm_delete!==true)return reply({error:'Confirme a exclusao da leitura'},400)
  const id=body.session_id
  const rateHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('privacy-erase:'+user.id))),b=>b.toString(16).padStart(2,'0')).join('')
  const {data:rate,error:rateError}=await db.rpc('security_guest_rate_consume_internal',{p_key_hash:rateHash,p_limit:10,p_window_seconds:60,p_block_seconds:60})
  if(rateError||!rate?.allowed)return reply({error:'Tente novamente em instantes'},429)
  const {data:prepared,error:prepareError}=await db.rpc('privacy_prepare_reading_erasure',{p_session:id,p_actor:user.id})
  if(prepareError||!prepared){
   if(prepareError?.code==='23514')return reply({error:'Leitura vinculada a agendamento: solicite análise LGPD antes da exclusão.'},409)
   if(prepareError?.code==='55006')return reply({error:'Há um anexo em processamento. Tente novamente.'},409)
   return reply({error:'Leitura indisponível para exclusão.'},403)
  }
  if(!uuid.test(prepared.owner_id)||!Array.isArray(prepared.files)||prepared.files.some(f=>!validFile(f.bucket,f.path,id,prepared.owner_id)))return reply({error:'Não foi possível validar os anexos. Nenhum arquivo adicional foi removido.'},409)
  for(const bucket of ['session-chat-private','session-photos']){
   const paths=prepared.files.filter(f=>f.bucket===bucket).map(f=>f.path)
   for(let i=0;i<paths.length;i+=100){
    const {error}=await db.storage.from(bucket).remove(paths.slice(i,i+100))
    if(error)return reply({error:'Exclusão incompleta. A sala foi encerrada; tente novamente para remover os anexos restantes.'},503)
   }
  }
  const {data:deleted,error:finishError}=await db.rpc('privacy_finish_reading_erasure',{p_session:id,p_actor:user.id})
  if(finishError||deleted!==true)return reply({error:'Exclusão incompleta. A sala permanece encerrada. Tente novamente ou contate o suporte.'},409)
  return reply({deleted:true,files_removed:prepared.files.length})
 }catch{return reply({error:'Não foi possível concluir a exclusão.'},503)}
})
