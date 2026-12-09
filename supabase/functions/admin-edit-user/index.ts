import {createClient} from 'jsr:@supabase/supabase-js@2'
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
Deno.serve(async(req:Request)=>{
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}})
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({error:'Método não permitido'},405)
 try{
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_ANON_KEY')!
  const caller=createClient(url,key,{global:{headers:{Authorization:req.headers.get('Authorization')??''}},auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error}=await caller.auth.getUser()
  if(error||!user)return json({error:'Não autenticado'},401)
  const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:profile}=await admin.from('profiles').select('role,active').eq('id',user.id).single()
  if(!profile?.active||profile.role!=='admin')return json({error:'Apenas administradores ativos'},403)
  if(!req.headers.get('content-type')?.includes('application/json'))return json({error:'JSON obrigatório'},415)
  const reader=req.body?.getReader();if(!reader)return json({error:'Dados inválidos'},400)
  const decoder=new TextDecoder();let raw='',bytes=0
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();return json({error:'Dados excessivos'},413)}raw+=decoder.decode(value,{stream:true})}
  raw+=decoder.decode()
  const body=JSON.parse(raw)
  if(typeof body.user_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.user_id))return json({error:'Usuário inválido'},400)
  const id=body.user_id
  const {data:target,error:targetError}=await admin.from('profiles').select('id,full_name,role,active').eq('id',id).single()
  if(targetError||!target)return json({error:'Usuário não encontrado'},404)
  const {data:authData,error:authError}=await admin.auth.admin.getUserById(id)
  if(authError||!authData.user)return json({error:'Conta não encontrada'},404)
  if(body.action==='get')return json({id,full_name:target.full_name,email:authData.user.email??'',role:target.role})
  if(body.action!=='edit')return json({error:'Ação inválida'},400)
  const name=typeof body.full_name==='string'?body.full_name.trim():''
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
  if(!name||name.length>120||email.length>254||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return json({error:'Nome ou e-mail inválido'},400)
  const changed=email!==(authData.user.email??'').toLowerCase()
  if(changed){
    if(id===user.id)return json({error:'Altere seu próprio e-mail pelo fluxo de segurança da conta.'},400)
    if(body.confirm_email_change!==true)return json({error:'Confirme a troca de e-mail de login.'},400)
    const {error:updateError}=await admin.auth.admin.updateUserById(id,{email})
    if(updateError)return json({error:'Não foi possível alterar o e-mail. Verifique se ele já está em uso.'},400)
  }
  const {error:saveError}=await admin.from('profiles').update({full_name:name}).eq('id',id)
  if(saveError)return json({error:changed?'E-mail alterado, mas o nome não foi salvo. Reabra para conferir.':'Não foi possível salvar o nome.'},500)
  return json({ok:true})
 }catch{return json({error:'Não foi possível concluir a operação'},500)}
})
