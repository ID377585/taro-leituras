import type jsPDF from 'jspdf'
import type { PdfFlow } from './report'
import type { SessionRow } from '../types'
import { natalChart, type BirthDetails } from './natalChart'

// Symbolic editorial interpretations; they are not personality assessments.
type SignProfile = { essence:string; action:string; emotion:string; affection:string; strength:string; balance:string }
const signProfiles: Record<string,SignProfile> = {
 'Áries':{essence:'iniciativa, coragem e vontade de abrir caminhos',action:'agir com espontaneidade, franqueza e disposição para começar',emotion:'acolher sentimentos com movimento e espaço para expressá-los',affection:'valorizar espontaneidade, entusiasmo e sinceridade nos vínculos',strength:'coragem para iniciar',balance:'cultivar paciência e escutar antes de agir'},
 'Touro':{essence:'estabilidade, perseverança e conexão com o que é concreto',action:'aproximar-se das situações com calma e constância',emotion:'buscar conforto, previsibilidade e segurança afetiva',affection:'valorizar presença, constância, carinho e experiências sensoriais',strength:'construção paciente',balance:'acolher mudanças sem perder referências importantes'},
 'Gêmeos':{essence:'curiosidade, comunicação e troca de ideias',action:'explorar ambientes por meio de conversas, perguntas e observação',emotion:'dar nome ao que sente e conversar sobre suas experiências',affection:'valorizar diálogo, humor, curiosidade e aprendizado compartilhado',strength:'flexibilidade intelectual',balance:'reservar tempo para aprofundar sentimentos e escolhas'},
 'Câncer':{essence:'cuidado, pertencimento e memória afetiva',action:'aproximar-se das pessoas com atenção ao ambiente e aos vínculos',emotion:'encontrar acolhimento, intimidade e um espaço seguro para sentir',affection:'valorizar carinho, reciprocidade, cuidado e confiança',strength:'capacidade de acolher',balance:'cuidar das próprias necessidades e estabelecer limites'},
 'Leão':{essence:'criatividade, expressão pessoal e alegria de compartilhar',action:'apresentar-se com calor, presença e abertura à expressão',emotion:'encontrar reconhecimento sincero e liberdade para criar',affection:'valorizar generosidade, admiração mútua e demonstrações de afeto',strength:'expressão criativa',balance:'valorizar a própria contribuição sem depender de aprovação'},
 'Virgem':{essence:'discernimento, organização e contribuição prática',action:'observar detalhes, organizar prioridades e oferecer ajuda concreta',emotion:'buscar clareza, rotinas acolhedoras e meios práticos de lidar com o que sente',affection:'valorizar atenção aos detalhes, cuidado cotidiano e confiabilidade',strength:'atenção ao que pode ser aprimorado',balance:'aceitar imperfeições e reservar tempo para descanso'},
 'Libra':{essence:'harmonia, cooperação e busca de equilíbrio',action:'ponderar perspectivas e procurar relações respeitosas e diplomáticas',emotion:'encontrar serenidade, diálogo e reciprocidade',affection:'valorizar gentileza, beleza, respeito e decisões compartilhadas',strength:'capacidade de conciliar',balance:'reconhecer as próprias preferências mesmo diante de divergências'},
 'Escorpião':{essence:'profundidade, transformação e busca de significado',action:'observar com atenção e escolher cuidadosamente onde depositar confiança',emotion:'reservar espaço para sentimentos intensos, privacidade e elaboração',affection:'valorizar confiança, intimidade, honestidade e profundidade',strength:'disposição para atravessar mudanças',balance:'respeitar a autonomia alheia e permitir vulnerabilidade gradual'},
 'Sagitário':{essence:'liberdade, aprendizado e busca de sentido',action:'explorar novas perspectivas com abertura e espontaneidade',emotion:'encontrar espaço para respirar, aprender e ressignificar experiências',affection:'valorizar sinceridade, liberdade, aventura e crescimento mútuo',strength:'abertura a possibilidades',balance:'conciliar entusiasmo com presença e compromissos concretos'},
 'Capricórnio':{essence:'responsabilidade, perseverança e construção de longo prazo',action:'avaliar possibilidades com prudência e organizar passos concretos',emotion:'encontrar estabilidade e tempo para reconhecer necessidades afetivas',affection:'valorizar consistência, respeito, compromisso e confiança construída',strength:'persistência diante de objetivos',balance:'reconhecer necessidades emocionais sem exigir produtividade constante'},
 'Aquário':{essence:'originalidade, autonomia e interesse pelo coletivo',action:'considerar alternativas, questionar convenções e preservar independência',emotion:'encontrar espaço pessoal e diálogo aberto sobre sentimentos',affection:'valorizar amizade, autenticidade, liberdade e respeito às diferenças',strength:'imaginação de novas alternativas',balance:'unir independência a presença emocional e reciprocidade'},
 'Peixes':{essence:'imaginação, sensibilidade e compaixão',action:'aproximar-se das experiências com abertura à imaginação e à empatia',emotion:'acolher a sensibilidade, buscar descanso e expressar sentimentos com segurança',affection:'valorizar ternura, escuta, delicadeza e conexão emocional',strength:'sensibilidade criativa',balance:'distinguir expectativas de fatos e preservar limites pessoais'}
}
type Pillar = { label:string; description:string; field:'essence'|'action'|'emotion'|'affection'; question:string }
const pillars:Pillar[]=[
 {label:'Sol',description:'Representa a identidade central, os ideais e o que se deseja realizar. Na tradição astrológica, percorre um signo em cerca de um mês.',field:'essence',question:'Quais valores e projetos dão sentido à sua vida?'},
 {label:'Ascendente',description:'É o ponto do zodíaco no horizonte leste no nascimento. Simboliza a postura diante do mundo, a primeira impressão e a maneira de iniciar experiências. Muda de signo em cerca de duas horas, em média, dependendo da latitude e da hora.',field:'action',question:'Como você prefere iniciar situações novas?'},
 {label:'Lua',description:'Simboliza emoções, necessidades afetivas, hábitos e respostas instintivas. Permanece cerca de dois dias e meio em cada signo, em média.',field:'emotion',question:'O que ajuda você a se sentir acolhido e emocionalmente seguro?'},
 {label:'Vênus',description:'Simboliza a maneira de se relacionar e demonstrar afeto, o gosto pessoal, a estética, o prazer e a relação simbólica com valores e recursos.',field:'affection',question:'Que gestos de carinho, valores e acordos tornam seus vínculos significativos?'}
]
function appendPillars(chart:NonNullable<ReturnType<typeof natalChart>>,line:(value:string,bold?:boolean,size?:number)=>void,flow:PdfFlow){
 flow.y+=3;flow.heading('Os quatro pilares do seu mapa',23)
 line('Na tradição astrológica, Sol, Ascendente, Lua e Vênus são quatro referências para explorar identidade, postura, emoções e valores. Use as interpretações como convites ao autoconhecimento, não como fatos sobre sua personalidade.')
 const summary:string[]=[]
 for(const pillar of pillars){
   const point=pillar.label==='Ascendente'?chart.ascendant:chart.planets.find(p=>p.name===pillar.label)
   flow.ensure(32)
   if(!point){line(pillar.label+' — não calculado',true,12);line(pillar.description);line('Para esta interpretação, complete os dados de nascimento. Nenhum signo foi presumido.');continue}
   const profile=signProfiles[point.sign]
   line(pillar.label+' em '+point.sign,true,12)
   line(pillar.description,false,10)
   if(!profile)continue
   line('Na leitura simbólica de '+point.sign+', este ponto convida a explorar '+profile[pillar.field]+'. Observe se esses temas fazem sentido na sua história, sem se prender a rótulos.')
   line('Potencial para refletir: '+profile.strength+'. Ponto de equilíbrio: '+profile.balance+'.',false,10)
   line('Pergunta de autoconhecimento: '+pillar.question,false,10)
   summary.push(pillar.label+' em '+point.sign+' ('+profile[pillar.field]+')')
   flow.y+=2
 }
 if(summary.length){
   flow.ensure(25);line('Síntese da sua essência astrológica',true,12)
   line('Seu mapa reúne estas referências simbólicas: '+summary.join('; ')+'.')
   line('Essas dimensões podem se complementar ou sugerir necessidades diferentes. Reflita sobre como seus valores, a forma de agir, o que sente e o que aprecia nos relacionamentos dialogam entre si. Você pode escolher quais ideias deseja levar para o cotidiano e quais não representam sua experiência.')
 }
}

export function appendNatalPdf(doc:jsPDF,s:SessionRow,flow:PdfFlow){
 const pageW=doc.internal.pageSize.getWidth()
 const line=(value:string,bold=false,size=10.5)=>flow.paragraph(value,bold,size)
 flow.heading('03  /  Mapa astral do consulente',27)
 line(s.client_name,true,12)
 line('Zodíaco tropical, posições geocêntricas. Interpretação simbólica da tradição astrológica, sem valor científico ou preditivo.')
 const d:BirthDetails=s.client_birth_details??{}
 const date=s.client_birth_date
 line('Nascimento: '+(date?date.split('-').reverse().join('/'):'não informado')+(d.time?' às '+d.time:'')+(d.utcOffset?' (UTC'+d.utcOffset+')':''))
 line('Local: '+([d.city,d.state,d.country].filter(Boolean).join(' / ')||'não informado'))
 let chart:ReturnType<typeof natalChart>=null
 try{chart=natalChart(date,d)}catch{line('Não foi possível calcular as posições com os dados fornecidos. Confira os dados e exporte novamente.');return}
 if(!chart){line('Mapa não calculado: complete a data, a hora e o fuso UTC vigente no nascimento no histórico da consulta. Nenhuma posição foi presumida.');return}
 if(chart.ascendant)line('Ascendente: '+format(chart.ascendant),true)
 else line('Ascendente e casas: não calculados. Informe latitude e longitude válidas do local de nascimento.')
 if(chart.midheaven)line('Meio do Céu: '+format(chart.midheaven),true)
 appendPillars(chart,line,flow)
 flow.y+=3
 flow.heading('Seu mapa em detalhes',12)
 flow.y+=3
 flow.ensure(100)
 // Diagrama tropical orientado com 0 graus de Áries à esquerda.
 const cx=57,cy=flow.y+47,R=37,rad=Math.PI/180
 const point=(angle:number,r:number)=>[cx-r*Math.cos(angle*rad),cy+r*Math.sin(angle*rad)] as const
 doc.setFillColor(246,247,252);doc.circle(cx,cy,R,'F')
 doc.setDrawColor(200,169,107);doc.setLineWidth(.45);doc.circle(cx,cy,R+1.5)
 doc.setDrawColor(31,63,174);doc.setLineWidth(.35);doc.circle(cx,cy,R);doc.circle(cx,cy,R-9)
 doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(31,63,174)
 const short=['Ari','Tou','Gem','Can','Leo','Vir','Lib','Esc','Sag','Cap','Aqu','Pei']
 for(let i=0;i<12;i++){
   const [x1,y1]=point(i*30,R-9),[x2,y2]=point(i*30,R)
   doc.line(x1,y1,x2,y2)
   const [tx,ty]=point(i*30+15,R-4.5);doc.text(short[i],tx,ty+1,{align:'center'})
 }
 if(chart.ascendant){
   doc.setDrawColor(200,169,107);doc.setLineWidth(.2)
   for(const h of chart.houses){const [x,y0]=point(h.longitude,R-9);doc.line(cx,cy,x,y0)}
 }
 chart.planets.forEach((p,i)=>{
   const [x,y0]=point(p.longitude,8+i*2.0)
   doc.setFillColor(31,63,174);doc.circle(x,y0,1.1,'F');doc.setFontSize(7);doc.setTextColor(15,15,18);doc.text(String(i+1),x+1.5,y0)
 })
 // Compact adjacent legend retains every placement and its symbolic theme.
 const legendX=100, legendW=pageW-18-legendX
 doc.setFillColor(15,15,18);doc.roundedRect(legendX,flow.y-3,legendW,8,1,1,'F')
 doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(255,255,255)
 doc.text('POSIÇÕES PLANETÁRIAS',legendX+3,flow.y+2)
 let ly=flow.y+10
 chart.planets.forEach((p,i)=>{
   doc.setFont('helvetica','normal');doc.setFontSize(8)
   const detail=doc.splitTextToSize(p.topic+' / '+p.theme+'.',legendW-7) as string[]
   const height=Math.max(7.5,4+detail.length*3.1)
   if(i%2===0){doc.setFillColor(246,247,252);doc.rect(legendX,ly-3,legendW,height,'F')}
   doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.setTextColor(31,63,174)
   doc.text((i+1)+'. '+p.name+': '+format(p),legendX+3,ly)
   doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(24,24,30)
   detail.forEach((t,j)=>doc.text(t,legendX+3,ly+3.1*(j+1)))
   ly+=height
 })
 doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(31,63,174)
 doc.text('Roda zodiacal · zodíaco tropical',cx,cy+R+6,{align:'center'})
 flow.y=Math.max(cy+R+12,ly+3)

 if(chart.houses.length){
   flow.y+=3;flow.ensure(52);line('CASAS ASTROLÓGICAS — SISTEMA DE CASAS IGUAIS',true,11)
   const w=(pageW-36-4)/2
   for(let i=0;i<chart.houses.length;i+=2){
     flow.ensure(7)
     const y=flow.y
     chart.houses.slice(i,i+2).forEach((h,j)=>{
       const x=18+j*(w+4)
       doc.setFillColor(246,247,252);doc.rect(x,y-3,w,6,'F')
       doc.setTextColor(31,63,174);doc.setFont('helvetica','bold');doc.setFontSize(8.5)
       doc.text('Casa '+h.number,x+2,y+1)
       doc.setTextColor(24,24,30);doc.setFont('helvetica','normal')
       doc.text(format(h),x+24,y+1)
     })
     flow.y+=6.5
   }
 }
 if(chart.aspects.length){
   flow.y+=3;flow.ensure(19);line('ASPECTOS PRINCIPAIS (orbe máximo de 6°)',true,11)
   chart.aspects.forEach(a=>line(a.first+' — '+a.name+' — '+a.second+' (orbe '+a.orb.toFixed(1).replace('.',',')+'°)',false,9.5))
 }
 flow.y+=3;line('Cálculos: Astronomy Engine v2.1.19 (MIT). O resultado depende da exatidão dos dados informados.')
}
function format(p:{sign:string;degree:number;minute:number}){return p.sign+' '+p.degree+'° '+String(p.minute).padStart(2,'0')+"'"}
