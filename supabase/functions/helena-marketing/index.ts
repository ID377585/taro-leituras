import {createClient} from 'jsr:@supabase/supabase-js@2'
import {json,options,readJsonObject} from '../_shared/http.ts'
import {cleanCopy,normalizeSchedule,makePrompt} from './adapters.ts'

Deno.serve(async req=>{
  if(req.method==='OPTIONS')return options(req)
  if(req.method!=='POST')return json(req,{},405)
  const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if(!token)return json(req,{},401)
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const {data:{user}}=await db.auth.getUser(token)
  if(!user)return json(req,{},401)
  const {data:profile}=await db.from('profiles').select('id').eq('id',user.id).eq('active',true).in('role',['admin','tarologist']).maybeSingle()
  if(!profile)return json(req,{},403)
  try{
    const input=await readJsonObject(req,1400)
    const operation=input.operation
    if(operation!=='copy'&&operation!=='schedule')return json(req,{},400)
    const prompt=operation==='copy'?makePrompt(input):''
    const {data:cfg}=await db.from('integration_settings').select('value').eq('key','helena:'+user.id).maybeSingle()
    const config=cfg?.value
    const ai=Deno.env.get('HELENA_OPENAI_KEY')
    const model=Deno.env.get('HELENA_OPENAI_MODEL')
    if(operation==='copy'&&(!ai||!model||config?.allow_ai!==true))return json(req,{error:'IA não configurada'},409)
    if(operation==='schedule'&&(!config?.metricool_token||!/^\d+$/.test(config.user_id)||!/^\d+$/.test(config.blog_id)))return json(req,{error:'Metricool não configurado'},409)
    const {data:allowed,error}=await db.rpc('helena_allow',{practitioner:user.id,operation})
    if(error||!allowed)return json(req,{error:'Cota indisponível'},429)
    if(operation==='schedule'){
      const url=new URL('https://app.metricool.com/api/v2/scheduler/posts')
      const now=Date.now()
      url.search=new URLSearchParams({userId:String(config.user_id),blogId:String(config.blog_id),start:new Date(now).toISOString(),
        end:new Date(now+31*86400000).toISOString(),timezone:'America/Sao_Paulo'}).toString()
      const res=await fetch(url,{headers:{'X-Mc-Auth':config.metricool_token},signal:AbortSignal.timeout(12000),redirect:'error'})
      if(!res.ok)throw Error()
      return json(req,{origin:'Metricool',events:normalizeSchedule(await res.json())})
    }
    const res=await fetch('https://api.openai.com/v1/responses',{
      method:'POST',signal:AbortSignal.timeout(30000),redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+ai},
      body:JSON.stringify({model,store:false,max_output_tokens:900,input:prompt,
        instructions:'Escreva apenas uma legenda original em português brasileiro para o canal e objetivo indicados. Use a carta de tarô indicada pelo slug, uma cena cotidiana específica, uma pergunta e um exercício curto. Até 900 caracteres. Use tom acolhedor. Sem links, assinatura, promessas, coerção, previsões certas, diagnósticos, inventar horários ou depoimentos. Para Agendar, convide a conhecer a consulta pelo perfil.'})
    })
    if(!res.ok)throw Error()
    return json(req,{caption:cleanCopy(await res.json())})
  }catch{return json(req,{error:'Não foi possível concluir. A versão anterior foi preservada.'},502)}
})
