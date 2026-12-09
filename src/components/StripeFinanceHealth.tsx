import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'

type Health={paused:boolean;updated_at:string|null;pending:number;stale_pending:number;paid:number;risk_hold:number;risk_review:number;inconsistent:number;restoration_review:number}
export default function StripeFinanceHealth(){
 const [health,setHealth]=useState<Health|null>(null),[enabled,setEnabled]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const read=async(action:'monitor'|'pause'='monitor')=>{
  setBusy(true)
  try{
   const {data,error:requestError}=await supabase.functions.invoke('stripe-plan-payments',{body:{action}})
   if(requestError||!data?.health)throw Error('monitor')
   setHealth(data.health);setEnabled(data.enabled===true);setError('')
  }catch{setHealth(null);setEnabled(false);setError('Monitoramento indisponível. Verifique a integração antes de habilitar novas cobranças.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{void read();const timer=window.setInterval(()=>void read(),60000);return()=>window.clearInterval(timer)},[])
 const pause=()=>{if(window.confirm('Bloquear a criação e a retomada de novos checkouts comerciais? Notificações anteriores continuarão a ser processadas.'))void read('pause')}
 return <section className="card stack">
  <div><div className="kicker">Administração · Kratelis Live</div><h2>Monitoramento financeiro</h2><p className="muted">Conciliação dos pedidos comerciais e bloqueio emergencial. Atualização a cada minuto enquanto esta página está aberta.</p></div>
  {error&&<div className="alert info" role="alert">{error}</div>}
  {health&&<>
   <div className={'alert '+(enabled?'ok':'info')} role="status">{enabled?'Criação de pagamentos comerciais habilitada.':'Novos pagamentos comerciais bloqueados.'}</div>
   <div className="grid cols-3">
    <div>Pedidos pagos: <strong>{health.paid}</strong></div><div>Pendentes: <strong>{health.pending}</strong></div><div>Bloqueios por risco: <strong>{health.risk_hold}</strong></div>
   </div>
   {health.stale_pending>0&&<div className="alert info" role="alert">{health.stale_pending} pedido(s) pendente(s) há mais de 24 horas. Verifique na Stripe.</div>}
   {health.risk_review>0&&<div className="alert info" role="alert">{health.risk_review} pedido(s) sinalizado(s) para revisão financeira.</div>}
   {health.inconsistent>0&&<div className="alert info" role="alert">{health.inconsistent} inconsistência(s) entre pedido e assinatura. Não ignore.</div>}
   {health.restoration_review>0&&<div className="alert info" role="alert">{health.restoration_review} assinatura(s) exigem revisão antes de restauração.</div>}
   <button type="button" className="btn ghost" disabled={busy||health.paused} onClick={pause}>{health.paused?'Bloqueio emergencial ativo':'Pausar novos pagamentos'}</button>
  </>}
  <button type="button" className="btn ghost sm" disabled={busy} onClick={()=>void read()}>Atualizar monitoramento</button>
 </section>
}
