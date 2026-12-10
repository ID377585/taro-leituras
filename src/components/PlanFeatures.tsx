export const planFeatures = [
 'Painel profissional e cadastro de consulentes',
 'Agenda de consultas e histórico de atendimentos',
 'Sala de leitura com videochamada, chat e sala de espera',
 'Teleprompter, cartas e modalidades de tiragem',
 'Relatório PDF com numerologia e mapa astral',
 'Perfil profissional, logomarca e publicações',
 'Integração NFC com kit compatível vinculado'
] as const
export function PlanFeatureList(){
 return <ul className="pf-plan-features" aria-label="Recursos incluídos">{planFeatures.map(feature=><li key={feature}><span aria-hidden="true">✓</span><span>{feature}</span></li>)}</ul>
}
export function planEconomics(priceCents:number,months:number,monthlyCents:number|undefined){
 const baseline=monthlyCents===undefined?0:monthlyCents*months
 const savings=baseline>priceCents&&months>1?baseline-priceCents:0
 return {monthly:priceCents/months,savings,discount:baseline>0?savings/baseline*100:0}
}
