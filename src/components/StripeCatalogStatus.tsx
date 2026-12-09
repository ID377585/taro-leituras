import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
type Entry={plan:string;amount_cents:number;checks:{environment:'live'|'sandbox';ok:boolean}[]}
export default function StripeCatalogStatus({revision}:{revision:number}){
 const [catalog,setCatalog]=useState<Entry[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const check=async()=>{
  setBusy(true);setError('')
  try{
   const {data,error:requestError}=await supabase.functions.invoke('stripe-plan-catalog',{body:{action:'catalog_status'}})
   if(requestError||!Array.isArray(data?.catalog))throw Error('catalog')
   setCatalog(data.catalog)
  }catch{setCatalog([]);setError('Não foi possível validar o catálogo Stripe. Confira as credenciais e permissões de produtos e preços.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{void check()},[revision])
 const allOk=catalog.length===3&&catalog.every(x=>x.checks.length===2&&x.checks.every(c=>c.ok))
 return <section className="card stack">
  <div><div className="kicker">Administração · Catálogo Stripe</div><h2>Produtos e preços sincronizados</h2><p className="muted">Pagamentos avulsos em BRL, sem Stripe Tax. Preços anteriores ficam preservados nos pedidos.</p></div>
  {error&&<div className="alert info" role="alert">{error}</div>}
  {catalog.length>0&&<><div className={'alert '+(allOk?'ok':'info')} role="status">{allOk?'Catálogos Live e Sandbox sincronizados.':'Há divergências ou permissões insuficientes no catálogo.'}</div>
   <table className="tbl"><thead><tr><th>Plano</th><th>Preço</th><th>Live</th><th>Sandbox</th></tr></thead><tbody>{catalog.map(x=><tr key={x.plan}><td>{x.plan}</td><td>{(x.amount_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</td>{(['live','sandbox'] as const).map(env=><td key={env}>{x.checks.find(c=>c.environment===env)?.ok?'Sincronizado':'Verificar'}</td>)}</tr>)}</tbody></table></>}
  <button type="button" className="btn ghost sm" disabled={busy} onClick={()=>void check()}>{busy?'Conferindo catálogo…':'Conferir catálogos Stripe'}</button>
 </section>
}
