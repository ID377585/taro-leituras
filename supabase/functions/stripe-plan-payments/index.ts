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
 const signing=Deno.env.get('STRIPE_KRATELIS_WEBHOOK_SECRET')||''
 const envReady=Deno.env.get('STRIPE_KRATELIS_ENABLED')==='true'&&/^rk_live_/.test(secret)&&/^whsec_/.test(signing)
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
 if(!url||!key)return reply({error:'Serviço indisponível.'},503)
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
 const signature=req.headers.get('stripe-signature')
 try{
  if(!signature){
   const auth=req.headers.get('authorization')||''
   if(!auth.startsWith('Bearer '))return reply({error:'Acesso não autorizado.'},401)
   const {data:{user},error}=await db.auth.getUser(auth.slice(7))
   if(error||!user)return reply({error:'Acesso não autorizado.'},401)
   const {data:profile}=await db.from('profiles').select('role,active').eq('id',user.id).maybeSingle()
   if(!profile?.active)return reply({error:'Acesso não autorizado.'},403)
   const body=JSON.parse(await bounded(req,2048))
   if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'Solicitação inválida.'},400)
   if(body.action==='monitor'||body.action==='pause'){
    if(profile.role!=='admin')return reply({error:'Acesso administrativo necessário.'},403)
    if(body.action==='pause'){
     const {error}=await db.from('stripe_payment_control').update({paused:true,updated_at:new Date().toISOString()}).eq('singleton',true)
     if(error)return reply({error:'Não foi possível pausar os pagamentos.'},503)
    }
    const {data:health,error}=await db.rpc('stripe_finance_health')
    if(error||!health)return reply({error:'Não foi possível consultar a saúde financeira.'},503)
    return reply({health,enabled:envReady&&health.paused===false})
   }
   if(profile.role!=='tarologist')return reply({error:'Acesso profissional necessário.'},403)
   const {data:control,error:controlError}=await db.from('stripe_payment_control').select('paused').eq('singleton',true).maybeSingle()
   const ready=envReady&&!controlError&&control?.paused===false
   if(body.action==='status')return reply({enabled:ready})
   if(!ready)return reply({error:'Pagamento online ainda não habilitado.'},503)
   if(body.action!=='checkout'||!uuid(body.plan_id))return reply({error:'Plano inválido.'},400)
   const stripe=new Stripe(secret,{apiVersion:'2026-11-18.endive',httpClient:Stripe.createFetchHttpClient()})
   const merchant=await stripe.accounts.retrieve()
   if(merchant.id!==account||!merchant.charges_enabled)return reply({error:'Conta de pagamentos indisponível.'},503)
   const {data:order,error:reservationError}=await db.rpc('reserve_stripe_plan_order',{p_profile:user.id,p_plan:body.plan_id})
   if(reservationError||!order)return reply({error:'Já existe uma assinatura ou pagamento pendente, ou o plano não está disponível.'},409)
   let session:Stripe.Checkout.Session
   if(order.stripe_session_id)session=await stripe.checkout.sessions.retrieve(order.stripe_session_id)
   else {
    if(Date.now()-Date.parse(order.created_at)>23*3600000)return reply({error:'Pagamento pendente de conciliação. Contate o suporte.'},409)
    const {data:catalog,error:catalogError}=await db.from('stripe_catalog_prices').select('price_id,product_id').eq('environment','live').eq('plan_id',order.plan_id).eq('amount_cents',order.amount_cents).maybeSingle()
    if(catalogError||!catalog||!/^price_[A-Za-z0-9]+$/.test(catalog.price_id)||!/^prod_taro_leituras_(mensal|trimestral|anual)$/.test(catalog.product_id))return reply({error:'Catálogo Stripe não sincronizado. Contate o suporte.'},503)
    session=await stripe.checkout.sessions.create({
     mode:'payment',integration_identifier:'hosted_web_0001',
     line_items:[{price:catalog.price_id,quantity:1}],automatic_tax:{enabled:false},
     client_reference_id:order.id,metadata:{taro_order_id:order.id},adaptive_pricing:{enabled:false},
     success_url:origin+'/planos?checkout=retorno',cancel_url:origin+'/planos?checkout=cancelado',
    },{idempotencyKey:'taro-plan-'+order.id})
   }
   if(!session.livemode||session.client_reference_id!==order.id||session.metadata?.taro_order_id!==order.id||session.amount_total!==order.amount_cents||session.currency!=='brl')return reply({error:'Dados do pagamento divergentes.'},409)
   const state=session.payment_status==='paid'?'paid':session.status==='expired'?'expired':'pending'
   const {error:saveError}=await db.rpc('apply_stripe_plan_result',{p_order:order.id,p_session:session.id,p_amount:session.amount_total,p_currency:session.currency,p_state:state})
   if(saveError)return reply({error:'Não foi possível confirmar a operação. Tente novamente.'},503)
   if(state!=='pending'||session.status!=='open'||!session.url)return reply({error:'Pagamento já encerrado ou aguardando confirmação. Atualize os planos.'},409)
   return reply({url:session.url})
  }
  if(!/^rk_live_/.test(secret)||!/^whsec_/.test(signing))return reply({error:'Serviço indisponível.'},503)
  const stripe=new Stripe(secret,{apiVersion:'2026-11-18.endive',httpClient:Stripe.createFetchHttpClient()})
  let event:Stripe.Event
  try{event=await stripe.webhooks.constructEventAsync(await bounded(req,256000),signature,signing,undefined,Stripe.createSubtleCryptoProvider())}catch{return reply({error:'Assinatura inválida.'},400)}
  if(!event.livemode||(event.account&&event.account!==account))return reply({error:'Evento não autorizado.'},400)
  const riskKind=['refund.created','refund.updated','refund.failed'].includes(event.type)?'refund':['charge.dispute.created','charge.dispute.updated','charge.dispute.closed'].includes(event.type)?'dispute':null
  if(riskKind){
   const object=event.data.object as Stripe.Refund|Stripe.Dispute
   const intent=typeof object.payment_intent==='string'?object.payment_intent:object.payment_intent?.id
   if(!intent)return reply({received:true})
   const merchant=await stripe.accounts.retrieve()
   if(merchant.id!==account)return reply({error:'Conta divergente.'},503)
   const matches=await stripe.checkout.sessions.list({payment_intent:intent,limit:10})
   const owned=matches.data.filter(s=>uuid(s.metadata?.taro_order_id))
   if(!owned.length)return reply({received:true})
   if(owned.length!==1||matches.has_more)return reply({error:'Pagamento ambíguo.'},503)
   const session=owned[0],orderId=session.metadata?.taro_order_id
   if(!session.livemode||!uuid(orderId)||session.client_reference_id!==orderId||session.currency!=='brl'||session.mode!=='payment'||object.currency!=='brl'||typeof session.amount_total!=='number'||!object.status)return reply({error:'Evento divergente.'},400)
   const {error}=await db.rpc('apply_stripe_plan_risk',{p_order:orderId,p_session:session.id,p_amount:session.amount_total,p_event:event.id,p_object:object.id,p_kind:riskKind,p_status:object.status,p_risk_amount:object.amount,p_created:event.created})
   if(error)return reply({error:'Falha de conciliação de risco.'},503)
   return reply({received:true})
  }
  if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type))return reply({received:true})
  const object=event.data.object as Stripe.Checkout.Session
  if(!uuid(object.metadata?.taro_order_id))return reply({received:true})
  const merchant=await stripe.accounts.retrieve()
  if(merchant.id!==account)return reply({error:'Conta divergente.'},503)
  const session=await stripe.checkout.sessions.retrieve(object.id)
  const orderId=session.metadata?.taro_order_id
  if(!session.livemode||!uuid(orderId)||orderId!==object.metadata?.taro_order_id||session.client_reference_id!==orderId||session.currency!=='brl'||session.mode!=='payment')return reply({error:'Sessão divergente.'},400)
  const state=session.payment_status==='paid'?'paid':session.status==='expired'?'expired':event.type==='checkout.session.async_payment_failed'?'failed':'pending'
  const {error}=await db.rpc('apply_stripe_plan_result',{p_order:orderId,p_session:session.id,p_amount:session.amount_total,p_currency:session.currency,p_state:state})
  if(error)return reply({error:'Falha de conciliação.'},503)
  return reply({received:true})
 }catch{return reply({error:'Não foi possível concluir a operação.'},503)}
})
