import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import type {Plan} from '../types'

type Order={id:string;plan_name:string;amount_cents:number;period_months:number;state:'pending'|'paid'|'expired'|'failed';created_at:string;paid_at:string|null;simulated_period_end:string|null;refunded_cents:number;risk_hold:boolean;risk_review:boolean}
const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const states={pending:'Pendente',paid:'Pago (simulado)',expired:'Expirado',failed:'Falhou'}
export default function StripeSandboxPanel({plans}:{plans:Plan[]}){
 const [orders,setOrders]=useState<Order[]>([]),[enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState('')
 const refresh=async()=>{
  const {data,error}=await supabase.functions.invoke('stripe-plan-sandbox',{body:{action:'status'}})
  if(error){setEnabled(false);setMsg('Não foi possível consultar o Sandbox.');return}
  setEnabled(data?.enabled===true);setOrders(Array.isArray(data?.orders)?data.orders:[])
 }
 useEffect(()=>{void refresh()},[])
 const checkout=async(plan:Plan)=>{
  if(!enabled||busy)return
  setBusy(true);setMsg('')
  try{
   const {data,error}=await supabase.functions.invoke('stripe-plan-sandbox',{body:{action:'checkout',plan_id:plan.id}})
   if(error||typeof data?.url!=='string')throw Error('checkout')
   const url=new URL(data.url)
   if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||!url.pathname.includes('cs_test_'))throw Error('url')
   window.location.assign(url.href)
  }catch{setMsg('Não foi possível abrir o teste. Atualize o histórico e verifique as credenciais.');void refresh()}finally{setBusy(false)}
 }
 return <section className="card stack">
  <div><div className="kicker">Administração · Sandbox</div><h2>Homologação Stripe</h2><p className="muted">Ambiente de teste da Kratelis. Nenhum dinheiro real será movimentado e nenhuma assinatura comercial será ativada.</p></div>
  <div className={'alert '+(enabled?'ok':'info')}>{enabled?'Sandbox habilitado para testes.':'Sandbox aguardando configuração das credenciais exclusivas de teste.'}</div>
  <div className="grid cols-3">{plans.filter(p=>p.active).map(p=><button key={p.id} type="button" className="btn ghost" disabled={!enabled||busy} onClick={()=>void checkout(p)}>Testar {p.name} · {money(p.price_cents)}</button>)}</div>
  <button type="button" className="btn ghost sm" disabled={busy} onClick={()=>void refresh()}>Atualizar resultados</button>
  {msg&&<div className="alert info" role="status">{msg}</div>}
  <div style={{overflowX:'auto'}}><table className="tbl"><thead><tr><th>Plano</th><th>Valor</th><th>Resultado</th><th>Vigência simulada</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td>{o.plan_name}</td><td>{money(o.amount_cents)}</td><td>{states[o.state]}{o.risk_hold&&<div className="muted">Acesso suspenso (simulação)</div>}{o.refunded_cents>0&&<div>Estorno: {money(o.refunded_cents)}</div>}{o.risk_review&&<div>Revisão administrativa</div>}</td><td>{o.risk_hold?'Suspensa':o.simulated_period_end?new Date(o.simulated_period_end).toLocaleDateString('pt-BR'):'—'}</td></tr>)}{orders.length===0&&<tr><td colSpan={4}>Nenhum pagamento de teste registrado.</td></tr>}</tbody></table></div>
 </section>
}
