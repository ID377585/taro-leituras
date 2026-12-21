import {createClient} from 'jsr:@supabase/supabase-js@2'
import {json,options,readJsonObject} from '../_shared/http.ts'
import {normalizeSchedule} from '../helena-marketing/adapters.ts'
import {matchBrand,matchPage,tiktok,confirmed,reconcile,registration} from './providers.ts'
const base=Deno.env.get('SUPABASE_URL')!
const db=createClient(base,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const zone='America/Sao_Paulo'
const local=(ms:number)=>new Date(ms-10800000).toISOString().slice(0,19)
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return options(req)
  const reply=(body:unknown,status=200)=>json(req,body,status)
  if(req.method!=='POST')return reply({},405)
  let cronOwner='',reserved=false
  try{
    const input=await readJsonObject(req,12000)
    const action=input.action
    let owner=''
    if(action==='cron'){
      const key=req.headers.get('x-helena-sync')
      if(!key||typeof input.owner!=='string')return reply({},401)
      const {data}=await db.from('helena_channels').select('owner_id').eq('owner_id',input.owner).eq('sync_key',key).eq('syncing',true).maybeSingle()
      if(!data)return reply({},403)
      owner=cronOwner=data.owner_id
    }else{
      const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
      if(!token)return reply({},401)
      const {data:{user}}=await db.auth.getUser(token)
      if(!user)return reply({},401)
      owner=user.id
    }
    const {data:p}=await db.from('profiles').select('id').eq('id',owner).eq('active',true).in('role',['admin','tarologist']).maybeSingle()
    if(!p)return reply({},403)
    const channels=()=>db.from('helena_channels')
    const {data:existing,error}=await channels().select('*').eq('owner_id',owner).maybeSingle()
    if(error)throw error
    if(!existing&&action==='status'){
      const {data:meta,error:metaError}=await db.from('integration_settings').select('value').eq('key','meta:'+owner).maybeSingle()
      if(metaError)throw metaError
      return reply({available:false,fb:meta?.value?.page_id||'',ig:meta?.value?.ig_username||''})
    }
    if(!existing&&action!=='meta'&&action!=='connect')return reply({},409)
    const a=existing??registration(input)
    const conflict={message:'Não foi possível vincular esses destinos. Confira o perfil e se a conta já foi cadastrada.'}
    const update=async(patch:Record<string,unknown>)=>{
      const {error}=await channels().update(patch).eq('owner_id',owner)
      if(error)throw error
    }
    async function history(){
      const {data,error}=await db.from('helena_external_calendar').select('snapshot').eq('owner_id',owner).maybeSingle()
      if(error)throw error
      return data?.snapshot?.deliveries??data?.snapshot?.events??[]
    }
    if(action==='status'){
      const {data:queue,error}=await db.from('helena_dispatch').select('slot,state,remote_id').eq('owner_id',owner).gte('slot',local(Date.now()-7*86400000).slice(0,10))
      if(error)throw error
      return reply({available:true,brand:a.brand,fb:a.fb,ig:a.ig,tt:a.tt,connected:!!a.metricool_token,syncing:a.syncing,last:a.last_sync,failed:a.sync_error,queue,deliveries:await history()})
    }
    if(action==='resume'&&a.metricool_token){await update({syncing:true,sync_error:false});return reply({ok:true})}
    if(action==='pause'){await update({syncing:false});return reply({ok:true})}
    if(!['meta','connect','sync','cron','schedule'].includes(String(action)))return reply({},400)
    const quota=await db.rpc('helena_allow',{practitioner:owner,operation:'schedule'})
    if(quota.error||!quota.data)return reply({message:'Limite diário da Central atingido.'})
    const secret=typeof input.secret==='string'?input.secret.trim():''
    if(action==='meta'){
      if(!secret)return reply({},400)
      const response=await fetch('https://graph.facebook.com/v23.0/me?fields=id,instagram_business_account{id,username}',{
        headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(12000)})
      if(!response.ok)throw Error()
      const id=matchPage(await response.json(),a)
      const linked=await db.rpc('helena_link_verified',{actor:owner,provider:'meta',account:{fb:a.fb,ig:a.ig,ig_id:id,secret}})
      if(linked.error||!linked.data)return reply(conflict)
      return reply({ok:true})
    }
    const api=action==='connect'?secret:a.metricool_token
    if(!api)return reply({message:'Vincule a API do Metricool.'})
    async function call(path:string,params:Record<string,string>,payload?:unknown){
      const url=new URL('https://app.metricool.com/api/'+path)
      url.search=new URLSearchParams({userId:a.mc_user,...params}).toString()
      const res=await fetch(url,{method:payload?'POST':'GET',headers:{'X-Mc-Auth':api,'Content-Type':'application/json'},
        body:payload?JSON.stringify(payload):undefined,redirect:'error',signal:AbortSignal.timeout(12000)})
      if(!res.ok)throw Error([402,429].includes(res.status)?'quota':'api')
      return res.json()
    }
    matchBrand(await call('admin/simpleProfiles',{}),a)
    const path='v2/scheduler/posts'
    async function refresh(){
      const now=Date.now()
      const result=await call(path,{blogId:a.brand,start:local(now-7*86400000).slice(0,10)+'T00:00:00',end:local(now+31*86400000),timezone:zone})
      if(result.page?.next||result.page?.hasNext||result.page?.totalElements>result.data.length||result.data.length>=500)throw Error('partial')
      const events=normalizeSchedule(result)
      const deliveries=reconcile(await history(),result.data,now)
      const snapshot={origin:'Metricool',events,synced:true,deliveries}
      const captured_at=new Date().toISOString()
      if(!existing&&action==='connect'){
        const linked=await db.rpc('helena_link_verified',{actor:owner,provider:'metricool',account:{...a,secret,endpoint:base+'/functions/v1/helena-channels'}})
        if(linked.error||!linked.data)throw Error('conflict')
      }
      const {error}=await db.from('helena_external_calendar').upsert({owner_id:owner,snapshot,captured_at})
      if(error)throw error
      await update({last_sync:captured_at,sync_error:false,...(action==='connect'?{metricool_token:api,syncing:true}:{})})
      return {events,rows:result.data}
    }
    if(action!=='schedule'){await refresh();return reply({ok:true})}
    const day=String(input.day),file=String(input.file)
    if(input.approved!==true||!new RegExp('^'+owner+'/[0-9a-f-]{36}\\.mp4$').test(file))return reply({},400)
    const payload=tiktok(day,String(input.title??''),String(input.caption??''),base+'/storage/v1/object/public/post-media/'+file)
    const {data:media,error:mediaError}=await db.storage.from('post-media').list(owner,{search:file.split('/')[1]})
    if(mediaError||!media?.some(m=>m.name===file.split('/')[1]&&m.metadata?.mimetype==='video/mp4'&&m.metadata?.size>0))throw Error('media')
    const {rows}=await refresh()
    const start=Date.parse(day+'T00:00:00-03:00')
    const {data:busy,error:readError}=await db.from('scheduled_posts').select('id').eq('created_by',owner).gte('scheduled_at',new Date(start).toISOString()).lt('scheduled_at',new Date(start+86400000).toISOString()).limit(1)
    if(readError)throw readError
    if(busy?.length||rows.some((r:any)=>r.publicationDate?.dateTime?.slice(0,10)===day))return reply({message:'Dia ocupado. Nenhum envio.'})
    const lock=await db.from('helena_dispatch').insert({owner_id:owner,slot:day})
    if(lock.error)return reply({message:'Data bloqueada. Confira a fila antes de prosseguir.'})
    reserved=true
    const result=await call(path,{blogId:a.brand},payload)
    const id=String(result.data?.id??result.id??'')
    if(!confirmed((await refresh()).events,id,day))throw Error()
    const saved=await db.from('helena_dispatch').update({state:'scheduled',remote_id:id}).eq('owner_id',owner).eq('slot',day)
    if(saved.error)throw saved.error
    return reply({ok:true,id})
  }catch(e){
    if(cronOwner)await db.from('helena_channels').update({sync_error:true,syncing:false}).eq('owner_id',cronOwner)
    if(e instanceof Error&&e.message==='conflict')return reply({message:'Conta vinculada a outro perfil ou cadastro incompatível. Nenhuma publicação enviada.'})
    const limit=e instanceof Error&&e.message==='quota'
    return reply({message:(limit?'Limite do provedor. ':'')+(reserved?'Envio sem confirmação. Data bloqueada. Confira o Metricool sem reenviar.':'Validação falhou. Confira a conta, o plano e as permissões.')})
  }
})
