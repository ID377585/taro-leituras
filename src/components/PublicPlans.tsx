import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from '../lib/supabase'
import type {Plan} from '../types'
type PublicPlan=Pick<Plan,'id'|'name'|'description'|'price_cents'|'period_months'>
const money=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export default function PublicPlans(){
 const [plans,setPlans]=useState<PublicPlan[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false)
 useEffect(()=>{let active=true;void supabase.from('plans').select('id,name,description,price_cents,period_months').eq('active',true).order('sort').order('id').then(({data,error})=>{if(!active)return;setPlans((data??[]) as PublicPlan[]);setFailed(!!error);setLoading(false)});return()=>{active=false}},[])
 return <section id="planos" className="pf-section pf-public-plans">
  <div className="pf-container">
   <div className="pf-section-head"><div><span className="pf-overline">ASSINATURA</span><h2 className="pf-section-title">Planos de Mensalidade</h2><p className="pf-section-lead">Escolha o período de acesso ao sistema de leituras que combina com sua rotina profissional.</p></div></div>
   {loading?<p role="status">Carregando planos…</p>:failed?<p role="status">Não foi possível carregar os planos. Acesse a área profissional para consultar os valores.</p>:!plans.length?<p>Nenhum plano disponível no momento.</p>:<div className="pf-public-plans-grid">
    {plans.map(p=><article key={p.id} className={'pf-service-card pf-public-plan'+(p.period_months===12?' pf-public-plan-annual':'')}>
     <span className="pf-overline">{p.period_months===1?'Mensal':p.period_months+' meses'}</span>
     <h3>{p.name}</h3><div className="pf-public-plan-price">{money(p.price_cents)}</div>
     <p>{p.description}</p><small>Valor total por {p.period_months===1?'1 mês':p.period_months+' meses'}</small>
    </article>)}
   </div>}
   <div className="pf-buttons" style={{marginTop:24}}><Link className="pf-btn pf-btn-primary" to="/login">Entrar na área profissional <span aria-hidden="true">↗</span></Link></div>
   <p className="pf-section-lead" style={{marginTop:12}}>A assinatura é solicitada na área profissional e ativada após confirmação do pagamento.</p>
  </div>
 </section>
}
