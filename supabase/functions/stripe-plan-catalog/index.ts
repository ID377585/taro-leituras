import Stripe from 'npm:stripe@23.2.0'
import {createClient} from 'npm:@supabase/supabase-js@2.49.4'

const origin='https://taro-leituras.vercel.app'
const account='acct_1UNtlEFU4BSKWwYf'
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, stripe-signature','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
async function bounded(req:Request,max:number){
 if(!req.body)throw Error('body')
 const reader=req.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,text=''
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error('size')}text+=decoder.decode(value,{stream:true})}return text+decoder.decode()}finally{reader.releaseLock()}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 if(req.method!=='POST')return reply({error:'Método inválido.'},405)
 const secret=Deno.env.get('STRIPE_KRATELIS_SECRET_KEY')||''
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
 if(!url||!key)return reply({error:'Serviço indisponível.'},503)
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
 try{
   const auth=req.headers.get('authorization')||''
   if(!auth.startsWith('Bearer '))return reply({error:'Acesso não autorizado.'},401)
   const {data:{user},error}=await db.auth.getUser(auth.slice(7))
   if(error||!user)return reply({error:'Acesso não autorizado.'},401)
   const {data:profile}=await db.from('profiles').select('role,active').eq('id',user.id).maybeSingle()
   if(!profile?.active||profile.role!=='admin')return reply({error:'Acesso administrativo necessário.'},403)
   const body=JSON.parse(await bounded(req,2048))
   if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'Solicitação inválida.'},400)
   if(body.action==='catalog_status'||body.action==='catalog_save'){
    if(profile.role!=='admin')return reply({error:'Acesso administrativo necessário.'},403)
    const testSecret=Deno.env.get('STRIPE_SANDBOX_SECRET_KEY')||''
    if(!/^rk_live_/.test(secret)||!/^rk_test_/.test(testSecret))return reply({error:'Credenciais de catálogo indisponíveis.'},503)
    const liveStripe=new Stripe(secret,{apiVersion:'2026-11-18.endive',httpClient:Stripe.createFetchHttpClient()})
    const testStripe=new Stripe(testSecret,{apiVersion:'2026-11-18.endive',httpClient:Stripe.createFetchHttpClient()})
    const [liveAccount,testAccount]=await Promise.all([liveStripe.accounts.retrieve(),testStripe.accounts.retrieve()])
    if(liveAccount.id!==account||testAccount.id!=='acct_1UkqzkFM73GbDqM6')return reply({error:'Contas Stripe divergentes.'},503)
    const environments=[{name:'live',stripe:liveStripe,live:true},{name:'sandbox',stripe:testStripe,live:false}] as const
    const {data:plans,error:plansError}=await db.from('plans').select('id,name,price_cents,period_months,description,active')
    if(plansError||!plans)return reply({error:'Catálogo indisponível.'},503)
    const catalogRow=async(planId:string,amount:number,environment:string)=>{
     const {data,error}=await db.from('stripe_catalog_prices').select('product_id,price_id').eq('plan_id',planId).eq('amount_cents',amount).eq('environment',environment).maybeSingle()
     if(error)throw Error('catalog read')
     return data
    }
    const checkProduct=async(stripe:Stripe,id:string,live:boolean)=>{
     if(!/^prod_taro_leituras_(mensal|trimestral|anual)$/.test(id))throw Error('product id')
     const product=await stripe.products.retrieve(id)
     if(product.deleted||product.livemode!==live||!product.active||product.metadata.app!=='taro_leituras'||id!=='prod_taro_leituras_'+product.metadata.plan_slug)throw Error('product mismatch')
     return product
    }
    const checkPrice=async(stripe:Stripe,id:string,product:string,amount:number,live:boolean)=>{
     const price=await stripe.prices.retrieve(id)
     if(!price.active||price.livemode!==live||price.type!=='one_time'||price.currency!=='brl'||price.unit_amount!==amount||(typeof price.product==='string'?price.product:price.product.id)!==product||price.metadata.app!=='taro_leituras')throw Error('price mismatch')
     return price
    }
    if(body.action==='catalog_status'){
     const results=await Promise.all(plans.map(async plan=>{
      const checks=await Promise.all(environments.map(async env=>{
       try{
        const row=await catalogRow(plan.id,plan.price_cents,env.name)
        if(!row)return {environment:env.name,ok:false}
        const product=await checkProduct(env.stripe,row.product_id,env.live)
        await checkPrice(env.stripe,row.price_id,row.product_id,plan.price_cents,env.live)
        return {environment:env.name,ok:(typeof product.default_price==='string'?product.default_price:product.default_price?.id)===row.price_id}
       }catch{return {environment:env.name,ok:false}}
      }))
      return {plan:plan.name,amount_cents:plan.price_cents,checks}
     }))
     return reply({catalog:results})
    }
    if(!uuid(body.plan_id)||!Number.isInteger(body.expected_amount)||!Number.isInteger(body.price_cents)||body.price_cents<100||body.price_cents>99999999||typeof body.description!=='string'||body.description.length>1000||typeof body.active!=='boolean')return reply({error:'Dados do plano inválidos.'},400)
    const plan=plans.find(p=>p.id===body.plan_id)
    if(!plan||plan.price_cents!==body.expected_amount)return reply({error:'Plano alterado. Atualize e tente novamente.'},409)
    const token=crypto.randomUUID()
    const {data:claimed,error:claimError}=await db.rpc('stripe_catalog_claim',{p_plan:plan.id,p_expected_amount:plan.price_cents,p_token:token})
    if(claimError||claimed!==true)return reply({error:'Sincronização já em andamento. Atualize e tente novamente.'},409)
    const defaults:{stripe:Stripe;productId:string;previous:string;next:string}[]=[]
    let committed=false
    try{
     for(const env of environments){
      const old=await catalogRow(plan.id,plan.price_cents,env.name)
      if(!old)throw Error('unmapped')
      const product=await checkProduct(env.stripe,old.product_id,env.live)
      await checkPrice(env.stripe,old.price_id,old.product_id,plan.price_cents,env.live)
      const existing=await catalogRow(plan.id,body.price_cents,env.name)
      let next:string
      if(existing){
       if(existing.product_id!==old.product_id)throw Error('product mismatch')
       next=existing.price_id
      }else{
       const lookup='taro_leituras_'+product.metadata.plan_slug+'_'+body.price_cents
       const found=await env.stripe.prices.list({lookup_keys:[lookup],limit:2})
       if(found.data.length>1)throw Error('ambiguous price')
       const created=found.data[0]??await env.stripe.prices.create({product:old.product_id,currency:'brl',unit_amount:body.price_cents,tax_behavior:'unspecified',lookup_key:lookup,metadata:{app:'taro_leituras',plan_slug:product.metadata.plan_slug}},{idempotencyKey:lookup})
       next=created.id
      }
      await checkPrice(env.stripe,next,old.product_id,body.price_cents,env.live)
      defaults.push({stripe:env.stripe,productId:old.product_id,previous:old.price_id,next})
     }
     for(const d of defaults)if(d.next!==d.previous)await d.stripe.products.update(d.productId,{default_price:d.next})
     const {error:commitError}=await db.rpc('stripe_catalog_commit',{p_plan:plan.id,p_expected_amount:plan.price_cents,p_token:token,p_amount:body.price_cents,p_description:body.description,p_active:body.active,p_live_price:defaults[0].next,p_sandbox_price:defaults[1].next})
     if(commitError)throw Error('catalog commit')
     committed=true
     return reply({saved:true})
    }catch{
     if(!committed){
      const {data:current}=await db.from('plans').select('price_cents').eq('id',plan.id).maybeSingle()
      const {data:lock}=await db.from('stripe_catalog_sync_locks').select('token').eq('plan_id',plan.id).maybeSingle()
      if(current?.price_cents===plan.price_cents&&lock?.token===token)for(const d of defaults)if(d.next!==d.previous)try{await d.stripe.products.update(d.productId,{default_price:d.previous})}catch{console.error('catalog default restore failed')}
     }
     console.error('catalog sync failed')
     return reply({error:'Não foi possível sincronizar os dois catálogos Stripe. Nenhuma nova cobrança foi criada. Verifique as permissões e tente novamente.'},503)
    }finally{
     if(!committed)await db.from('stripe_catalog_sync_locks').delete().eq('plan_id',plan.id).eq('token',token)
    }
   }
   return reply({error:'Ação inválida.'},400)
 }catch{console.error('catalog request failed');return reply({error:'Catálogo temporariamente indisponível.'},503)}
})
