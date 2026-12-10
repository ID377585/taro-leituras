import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from '../lib/supabase'
import type {Plan} from '../types'
import {PlanFeatureList,planEconomics,planPresentation} from './PlanFeatures'
type PublicPlan=Pick<Plan,'id'|'name'|'description'|'price_cents'|'period_months'>
const money=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export default function PublicPlans(){
 const [plans,setPlans]=useState<PublicPlan[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false)
 useEffect(()=>{let active=true;void supabase.from('plans').select('id,name,description,price_cents,period_months').eq('active',true).order('sort').order('id').then(({data,error})=>{if(!active)return;setPlans((data??[]) as PublicPlan[]);setFailed(!!error);setLoading(false)});return()=>{active=false}},[])
 const monthly=plans.find(p=>p.period_months===1)?.price_cents
 return <section id="planos" className="pf-section pf-public-plans">
  <div className="pf-container">
   <div className="pf-section-head"><div><span className="pf-overline">ASSINATURA</span><h2 className="pf-section-title">Planos de Mensalidade</h2><p className="pf-section-lead">Escolha o período ideal para iniciar, evoluir ou organizar um ano inteiro de atendimentos profissionais.</p></div></div>
   {loading?<p role="status">Carregando planos…</p>:failed?<p role="status">Não foi possível carregar os planos. Acesse a área profissional para consultar os valores.</p>:!plans.length?<p>Nenhum plano disponível no momento.</p>:<div className="pf-public-plans-grid">
    {plans.map(p=>{
     const term=p.period_months===1?'1 mês':p.period_months+' meses'
     const recommended=p.period_months===3
     const presentation=planPresentation(p.period_months)
     const economics=planEconomics(p.price_cents,p.period_months,monthly)
     const bestValue=plans.every(other=>p.price_cents/p.period_months<=other.price_cents/other.period_months)
     return <article key={p.id} className={'pf-service-card pf-public-plan'+(recommended?' pf-public-plan-recommended':p.period_months===12?' pf-public-plan-complete':'')}>
      <div className="pf-plan-badge-slot">{recommended?<span className="pf-plan-badge">✦ Recomendado</span>:p.period_months===12?<span className="pf-plan-complete-label">Completo</span>:null}</div>
      <span className="pf-overline">{term} de acesso</span>
      <h3>{p.name}</h3><div className="pf-public-plan-price">{money(p.price_cents)}</div>
      <p className="pf-plan-total">Valor total por {term}</p>
      <div className="pf-plan-economics"><strong>{money(economics.monthly)} / mês</strong>{economics.savings>0?<span>Economize {money(economics.savings)} ({economics.discount.toLocaleString('pt-BR',{maximumFractionDigits:1})}%)</span>:<span>Flexibilidade mês a mês</span>}</div>
      <div className="pf-plan-description"><strong>{presentation.title}</strong><span>{recommended&&bestValue?'Melhor valor mensal entre os planos disponíveis.':presentation.description}</span></div>
      <div className="pf-plan-includes">{presentation.label}</div>
      <PlanFeatureList months={p.period_months}/>
      <Link className={'pf-btn '+(recommended?'pf-btn-primary':'pf-btn-outline')+' pf-plan-cta'} to="/login">Escolher {p.name} <span aria-hidden="true">↗</span></Link>
     </article>
    })}
   </div>}
   <p className="pf-section-lead pf-plan-footnote">Pagamento único pelo período escolhido, sem renovação automática. Economia calculada em comparação com o plano mensal vigente. Os cartões destacam diferentes formas de aproveitar a plataforma; atualmente os planos oferecem o mesmo acesso profissional, variando o período contratado.</p>
  </div>
 </section>
}
