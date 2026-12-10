const highlights:Record<number,readonly string[]> = {
 1:[
  'Painel profissional para organizar a rotina',
  'Cadastro e fichas dos consulentes',
  'Agenda, calendário e modalidades de consulta',
  'Sala online para realizar leituras',
  'Cartas, tiragens e histórico de atendimentos'
 ],
 3:[
  'Agenda integrada e solicitações de consulta',
  'Sala de vídeo, chat privado e sala de espera',
  'Teleprompter para conduzir as leituras',
  'Perfil profissional com foto, bio e logomarca',
  'Relatórios personalizados em PDF',
  'Histórico, pós-venda e acompanhamento de clientes'
 ],
 12:[
  'Painel completo e gestão individual de clientes',
  'Agenda, calendário, solicitações e confirmações',
  'Catálogo de modalidades e tiragens',
  'Sala de vídeo, convites, chat e sala de espera',
  'Teste de equipamentos, cartas reveladas e teleprompter',
  'Fichas, fotos privadas, histórico e pós-venda',
  'Aniversários e avaliações de atendimento',
  'Perfil público, logomarca e redes sociais',
  'Agendador de publicações e apoio ao TikTok',
  'Manual de Autoconhecimento em PDF, numerologia e mapa astral'
 ]
}
export function planPresentation(months:number){
 if(months===1)return {title:'Para começar',label:'Destaques para iniciar',description:'Comece sua rotina profissional com a flexibilidade de um mês.',features:highlights[1]}
 if(months===3)return {title:'Para evoluir',label:'Destaques para crescer',description:'Mais tempo para consolidar sua rotina e acompanhar seus consulentes.',features:highlights[3]}
 if(months===12)return {title:'Experiência completa',label:'Visão completa dos recursos',description:'Um ano de acesso para organizar toda a sua operação profissional.',features:highlights[12]}
 return {title:'Acesso profissional',label:'Recursos em destaque',description:'Organize sua rotina de atendimentos.',features:highlights[12]}
}
export function PlanFeatureList({months}:{months:number}){
 return <ul className="pf-plan-features" aria-label="Recursos em destaque">{planPresentation(months).features.map(feature=><li key={feature}><span aria-hidden="true">✓</span><span>{feature}</span></li>)}</ul>
}
export function planEconomics(priceCents:number,months:number,monthlyCents:number|undefined){
 const baseline=monthlyCents===undefined?0:monthlyCents*months
 const savings=baseline>priceCents&&months>1?baseline-priceCents:0
 return {monthly:priceCents/months,savings,discount:baseline>0?savings/baseline*100:0}
}
