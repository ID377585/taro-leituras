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


// Original editorial material, not extracted from any published book.
const solarPortraits:Record<string,{daily:string;work:string;bond:string;growth:string}> = {
 'Áries':{daily:'A imagem de quem acende a primeira chama inspira experiências em que tomar a iniciativa é tão importante quanto concluir o que começou.',work:'Experimente objetivos curtos, autonomia e desafios com etapas claras. Dividir responsabilidades pode tornar a iniciativa mais sustentável.',bond:'Franqueza e movimento podem ser temas úteis para conversar sobre expectativas, sem confundir intensidade com reciprocidade.',growth:'Antes de responder a uma situação difícil, reserve alguns instantes para avaliar as alternativas.'},
 'Touro':{daily:'O símbolo da terra fértil convida a apreciar o tempo, a qualidade das experiências e os resultados construídos com constância.',work:'Considere rotinas que permitam desenvolver habilidades, cuidar de recursos e acompanhar o progresso sem pressa.',bond:'Explore o valor da presença, dos gestos cotidianos e da segurança que se constrói por meio de acordos.',growth:'Escolha uma pequena mudança que respeite sua necessidade de estabilidade.'},
 'Gêmeos':{daily:'O símbolo dos gêmeos convida a explorar perspectivas diferentes, trocar ideias e encontrar palavras para aquilo que desperta curiosidade.',work:'Observe atividades que combinam aprendizado, comunicação e variedade; organize prioridades para transformar ideias em resultados.',bond:'Experimente conversas em que ouvir seja tão importante quanto contar suas próprias histórias.',growth:'Escolha um assunto para aprofundar antes de buscar outra novidade.'},
 'Câncer':{daily:'O símbolo da concha sugere explorar pertencimento, memória e as formas de construir um lugar de acolhimento.',work:'Reflita sobre ambientes com cooperação, continuidade e limites claros entre cuidado e responsabilidade.',bond:'Considere como comunicar necessidades afetivas diretamente, sem esperar que outras pessoas as adivinhem.',growth:'Reserve tempo para algo que lhe faça bem, independentemente das demandas de outras pessoas.'},
 'Leão':{daily:'O símbolo solar convida a reconhecer a alegria de criar, compartilhar e ocupar espaço com autenticidade.',work:'Investigue oportunidades de expressão, criação e contribuição, sem medir seu valor apenas pelo reconhecimento externo.',bond:'Observe como carinho, admiração e generosidade podem ser vividos de forma recíproca.',growth:'Celebre uma realização pessoal que não dependa da aprovação de ninguém.'},
 'Virgem':{daily:'O arquétipo do cultivo cuidadoso convida a perceber como pequenos ajustes podem transformar uma experiência.',work:'Explore tarefas que permitem aprimorar processos e aplicar conhecimento, reservando margem para descanso e imprevistos.',bond:'Reflita sobre como oferecer cuidado sem transformar a relação em uma lista de correções.',growth:'Escolha uma tarefa que possa ficar suficientemente boa, em vez de perfeita.'},
 'Libra':{daily:'A balança oferece uma imagem para pensar em escolhas, convivência e harmonia sem apagar diferenças.',work:'Observe oportunidades de colaboração, negociação e organização de decisões com critérios claros.',bond:'Experimente expressar suas próprias preferências, mesmo quando deseja preservar a harmonia.',growth:'Identifique uma escolha em que sua opinião merece o mesmo espaço que a dos demais.'},
 'Escorpião':{daily:'A imagem da transformação convida a refletir sobre mudanças profundas e o significado das experiências.',work:'Considere atividades que valorizem investigação, concentração e confiança, preservando limites saudáveis.',bond:'Reflita sobre intimidade, honestidade e a autonomia necessária para que a confiança possa ser construída.',growth:'Pergunte o que pode ser transformado e o que precisa simplesmente ser aceito.'},
 'Sagitário':{daily:'O arqueiro é uma imagem da busca por horizontes, aprendizado e significado. Pode inspirar a reflexão sobre quando explorar e quando permanecer.',work:'Experimente conectar aprendizado e propósito a metas concretas, com espaço para curiosidade e continuidade.',bond:'Considere como liberdade, sinceridade e crescimento compartilhado podem conviver com compromisso e presença.',growth:'Escolha um interesse que mereça dedicação contínua, além do entusiasmo inicial.'},
 'Capricórnio':{daily:'A imagem da montanha convida a pensar em construção gradual, responsabilidade e escolhas de longo prazo.',work:'Observe objetivos que possam ser divididos em etapas realizáveis, com critérios de progresso e pausas.',bond:'Reflita sobre maneiras de demonstrar cuidado que não se limitem a cumprir deveres.',growth:'Reserve um momento de descanso sem precisar justificá-lo por produtividade.'},
 'Aquário':{daily:'O portador da água simboliza circulação de ideias, independência e a possibilidade de imaginar novas formas de convivência.',work:'Explore soluções originais e colaboração com pessoas de perspectivas distintas, testando ideias na prática.',bond:'Reflita sobre como autonomia e amizade podem coexistir com presença afetiva.',growth:'Escolha uma ideia nova e transforme-a em uma ação pequena e verificável.'},
 'Peixes':{daily:'A imagem dos peixes convida a observar sensibilidade, imaginação e a passagem entre experiências internas e realidade cotidiana.',work:'Considere como criatividade e empatia podem ser acompanhadas de organização e limites concretos.',bond:'Explore a diferença entre acolher alguém e assumir responsabilidades que pertencem à outra pessoa.',growth:'Reserve espaço para criar ou descansar, distinguindo desejos, interpretações e fatos.'}
}
type Natal = NonNullable<ReturnType<typeof natalChart>>
function appendPersonalPortrait(chart:Natal,s:SessionRow,flow:PdfFlow){
 const line=(v:string,b=false,size=10.5)=>flow.paragraph(v,b,size)
 const first=s.client_name?.trim().split(/\s+/)[0]||'Consulente'
 const sun=chart.planets.find(p=>p.name==='Sol'),moon=chart.planets.find(p=>p.name==='Lua'),venus=chart.planets.find(p=>p.name==='Vênus'),mars=chart.planets.find(p=>p.name==='Marte'),mercury=chart.planets.find(p=>p.name==='Mercúrio')
 const asc=chart.ascendant
 if(!sun)return
 const portrait=solarPortraits[sun.sign]
 if(!portrait)return
 flow.y+=4;flow.heading('04  /  Seu perfil de autoconhecimento',23)
 line(first+', este capítulo combina os símbolos do seu mapa natal em situações da vida cotidiana. As leituras são hipóteses de reflexão, não um diagnóstico de temperamento ou uma previsão. Sua experiência tem prioridade sobre qualquer interpretação.')
 const block=(title:string,body:string)=>{flow.ensure(22);line(title,true,12);line(body);flow.y+=1}
 block('Seu signo solar: '+sun.sign,portrait.daily+' '+signProfiles[sun.sign].balance.charAt(0).toUpperCase()+signProfiles[sun.sign].balance.slice(1)+' é um possível tema de equilíbrio.')
 if(asc)block('Como você se apresenta e faz escolhas', 'Ao cruzar Sol em '+sun.sign+' com Ascendente em '+asc.sign+', o mapa oferece dois temas: '+signProfiles[sun.sign].essence+' e '+signProfiles[asc.sign].action+'. Em uma situação nova, observe se sua intenção pessoal coincide com a maneira como prefere se apresentar. Que atitude lhe permite agir com autenticidade e respeito?')
 else line('Ascendente não disponível: o perfil não presume sua postura social sem os dados necessários.')
 if(moon)block('Seu ritmo emocional e suas necessidades','A Lua em '+moon.sign+' oferece a imagem de '+signProfiles[moon.sign].emotion+'. Em diálogo com o Sol em '+sun.sign+', considere se o que deseja realizar e o que lhe traz conforto podem receber espaço ao mesmo tempo. Quando precisar decidir, nomeie o que sente antes de escolher a próxima ação.')
 if(venus)block('Afeto, relacionamentos e valores','Vênus em '+venus.sign+' convida a '+signProfiles[venus.sign].affection+'. '+portrait.bond+(moon?' A Lua em '+moon.sign+' acrescenta um segundo tema: '+signProfiles[moon.sign].emotion+'.':'')+' Que acordo concreto poderia expressar carinho e respeitar os limites de todos?')
 block('Trabalho, talentos e projetos',portrait.work+(mars?' Marte em '+mars.sign+' acrescenta o tema de '+signProfiles[mars.sign].action+'.':'')+(mercury?' Mercúrio em '+mercury.sign+' sugere explorar '+signProfiles[mercury.sign].essence+' na comunicação.':'')+' Avalie essas possibilidades à luz das suas habilidades, oportunidades e interesses reais.')
 block('Pontos de crescimento',portrait.growth+' '+(moon?'Para o símbolo lunar, outro convite é '+signProfiles[moon.sign].balance+'.':''))
 const aspects=chart.aspects.filter(a=>['Sol','Lua','Vênus','Marte','Mercúrio'].includes(a.first)&&['Sol','Lua','Vênus','Marte','Mercúrio','Saturno','Júpiter'].includes(a.second)).sort((a,b)=>a.orb-b.orb).slice(0,3)
 if(aspects.length){
   flow.ensure(25);line('Encontros entre os símbolos do seu mapa',true,12)
   const topic:Record<string,string>={'Sol':'identidade e objetivos','Lua':'emoções e acolhimento','Vênus':'afeto e valores','Marte':'ação e iniciativa','Mercúrio':'diálogo e pensamento','Saturno':'limites e responsabilidade','Júpiter':'aprendizado e expansão'}
   aspects.forEach(a=>{
     const relation=a.name==='Conjunção'?'aproximar':a.name==='Trígono'||a.name==='Sextil'?'integrar':'equilibrar'
     flow.ensure(22);line(a.first+' — '+a.name+' — '+a.second,true,10)
     line('Na tradição astrológica, este aspecto convida a '+relation+' '+topic[a.first]+' com '+topic[a.second]+'. Em que situação concreta essas duas dimensões aparecem juntas?')
   })
 }
 if(chart.midheaven)block('Direção e vocação simbólica','O Meio do Céu em '+chart.midheaven.sign+' oferece como tema '+signProfiles[chart.midheaven.sign].essence+'. Compare esse símbolo com os seus interesses profissionais reais e escolha uma habilidade que deseja desenvolver.')
 // Calculate the sky at the recorded consultation time, never invent a period.
 const at=new Date(s.started_at)
 if(Number.isFinite(at.getTime())){
   const iso=at.toISOString()
   let transit:ReturnType<typeof natalChart>=null
   try{transit=natalChart(iso.slice(0,10),{time:iso.slice(11,16),utcOffset:'+00:00'})}catch{/* no fabricated positions */}
   if(transit){
     flow.y+=3;flow.heading('O céu no momento da sua consulta',22)
     line('Referência: '+at.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (horário de Brasília). Trânsitos são posições do céu nesse instante comparadas às posições natais. A interpretação é simbólica, não uma previsão de acontecimentos.')
     const targets=[sun,moon,venus,asc?{...asc,name:'Ascendente'}:undefined].filter((v):v is NonNullable<typeof v>=>!!v)
     const matches:{moving:string;target:string;sign:string;aspect:string;orb:number;longitude:number}[]=[]
     for(const p of transit.planets.filter(p=>!['Urano','Netuno','Plutão'].includes(p.name)))for(const t of targets){
       const raw=Math.abs(p.longitude-t.longitude),dist=Math.min(raw,360-raw)
       for(const [angle,aspect] of [[0,'Conjunção'],[60,'Sextil'],[90,'Quadratura'],[120,'Trígono'],[180,'Oposição']] as [number,string][]){
         const orb=Math.abs(dist-angle);if(orb<=3)matches.push({moving:p.name,target:t.name,sign:p.sign,aspect,orb,longitude:p.longitude})
       }
     }
     matches.sort((a,b)=>a.orb-b.orb)
     if(!matches.length)line('Nenhum dos trânsitos selecionados forma um aspecto principal dentro da margem de 3 graus aos quatro pilares. Não foi criada uma tendência artificial.')
     else for(const m of matches.slice(0,3)){
       const moving=transit.planets.find(p=>p.name===m.moving)!
       const target=targets.find(p=>p.name===m.target)!
       flow.ensure(22);line(m.moving+' em '+m.sign+' — '+m.aspect+' com '+m.target+' natal ('+m.orb.toFixed(1).replace('.',',')+'°)',true,10.5)
       const house=asc?Math.floor(((m.longitude-asc.longitude+360)%360)/30)+1:null
       const areas=['identidade e iniciativa','recursos e prioridades','comunicação e aprendizado','lar e pertencimento','criatividade e lazer','rotina e cuidado cotidiano','parcerias e acordos','limites e recursos compartilhados','estudo e perspectivas','projetos e direção profissional','amizades e colaboração','recolhimento e reflexão']
       line('Tema simbólico: '+moving.topic+' em diálogo com '+(target.name==='Ascendente'?'a forma de se apresentar':(''+target.theme))+'. '+(house?'Casa '+house+': '+areas[house-1]+'. ':'')+' Observe como esse assunto aparece na sua experiência e escolha uma ação que dependa de você, sem tomar decisões importantes apenas por causa do mapa.')
     }
   }
 }
 flow.y+=3;flow.heading('Seu espaço de reflexão',18)
 line('1. Qual aspecto desta leitura conversa com a sua história?')
 line('2. Que valor deseja priorizar nos próximos dias?')
 line('3. Que pequena ação concreta pode realizar, independentemente da astrologia?')
}


const zodiacOrder=['Áries','Touro','Gêmeos','Câncer','Leão','Virgem','Libra','Escorpião','Sagitário','Capricórnio','Aquário','Peixes']
const elementNames=['Fogo','Terra','Ar','Água']
const modalityNames=['Cardinal','Fixa','Mutável']
const rulers=['Marte','Vênus','Mercúrio','Lua','Sol','Mercúrio','Vênus','Marte','Júpiter','Saturno','Saturno','Júpiter']
const correspondences=[
 ['Carneiro','vermelho e âmbar','cravo','jaspe','O carneiro é associado à iniciativa e ao começo de ciclos.'],
 ['Touro','verde oliva e dourado','rosa','quartzo rosa','O touro evoca cultivo, matéria e perseverança.'],
 ['Gêmeos','amarelo e azul claro','lavanda','ágata','Os gêmeos simbolizam diálogo e perspectivas complementares.'],
 ['Caranguejo','prata e azul lunar','jasmim','pedra-da-lua','O caranguejo evoca proteção, casa e pertencimento.'],
 ['Leão','dourado e âmbar','girassol','olho-de-tigre','O leão solar simboliza criação, presença e generosidade.'],
 ['Espiga','oliva e ocre','camomila','amazonita','A espiga representa cultivo, discernimento e atenção.'],
 ['Balança','azul claro e rosa','rosa','lápis-lazúli','A balança é um símbolo de justiça, escolhas e equilíbrio.'],
 ['Escorpião','vinho e azul profundo','hibisco','obsidiana','O escorpião representa transformação e profundidade.'],
 ['Arqueiro','âmbar e azul royal','íris','turquesa','O arqueiro aponta para horizontes, exploração e aprendizado.'],
 ['Cabra marinha','ocre e grafite','violeta','ônix','A cabra marinha evoca a subida gradual e a responsabilidade.'],
 ['Portador da água','azul celeste e prata','orquídea','ametista','O portador da água simboliza circulação de ideias e renovação.'],
 ['Peixes','azul marinho e lavanda','lótus','água-marinha','Os peixes evocam imaginação, sensibilidade e movimento interior.']
]
export function manualAstro(s:SessionRow){
 let chart:ReturnType<typeof natalChart>=null
 try{chart=natalChart(s.client_birth_date,s.client_birth_details??{})}catch{/* no assumed birth time */}
 if(!chart)return null
 const sun=chart.planets.find(p=>p.name==='Sol')!
 const index=zodiacOrder.indexOf(sun.sign)
 const lunar=chart.planets.find(p=>p.name==='Lua')!
 const venus=chart.planets.find(p=>p.name==='Vênus')!
 const asc=chart.ascendant
 const count=(names:string[],mod:number)=>names.map((label,i)=>({label,value:chart!.planets.filter(p=>zodiacOrder.indexOf(p.sign)%mod===i).length}))
 return {sun:sun.sign,index,degree:sun.degree,lunar:lunar.sign,venus:venus.sign,asc:asc?.sign??null,element:elementNames[index%4],modality:modalityNames[index%3],ruler:rulers[index],chartRuler:asc?rulers[zodiacOrder.indexOf(asc.sign)]:null,correspondence:correspondences[index],elements:count(elementNames,4),modalities:count(modalityNames,3),essence:signProfiles[sun.sign].essence,lunarTheme:signProfiles[lunar.sign].emotion,ascTheme:asc?signProfiles[asc.sign].action:null,venusTheme:signProfiles[venus.sign].affection}
}
function appendZodiacEnrichment(doc:jsPDF,s:SessionRow,chart:Natal,flow:PdfFlow){
 const data=manualAstro(s)
 if(!data)return
 const line=(v:string,b=false,size=10.5)=>flow.paragraph(v,b,size)
 flow.y+=4;flow.heading('Elementos, modalidades e regências',24)
 line('Contagem dos dez planetas natais, sem pesos adicionais. Não mede traços psicológicos; descreve a distribuição simbólica do mapa.')
 const bars=(items:{label:string;value:number}[],colors:number[][])=>{
   for(const [i,item] of items.entries()){
     flow.ensure(9);const y=flow.y
     doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(24,24,30);doc.text(item.label,18,y)
     doc.setFillColor(239,240,247);doc.roundedRect(53,y-3,112,4,1,1,'F')
     const rgb=colors[i%colors.length];doc.setFillColor(rgb[0],rgb[1],rgb[2])
     if(item.value)doc.rect(53,y-3,112*item.value/10,4,'F')
     doc.text(item.value+'/10',169,y);flow.y+=8
   }
 }
 bars(data.elements,[[200,145,61],[126,116,79],[90,140,201],[31,63,174]])
 line('Fogo: iniciativa e expressão. Terra: estabilidade e prática. Ar: ideias e diálogo. Água: acolhimento e sensibilidade.')
 bars(data.modalities,[[31,63,174],[166,135,76],[88,115,170]])
 line('Cardinal: começar. Fixa: sustentar. Mutável: adaptar. Seu signo solar é '+data.modality.toLowerCase()+'.')
 line('Regente solar tradicional: '+data.ruler+'. '+(data.chartRuler?'Regente tradicional do mapa: '+data.chartRuler+'.':'Regente do mapa indisponível sem Ascendente.'),true)
 flow.heading('O simbolismo do seu signo',23)
 line(data.sun+' — '+data.correspondence[0],true,13);line(data.correspondence[4])
 line('Elemento: '+data.element+' | Modalidade: '+data.modality+' | Regente tradicional: '+data.ruler)
 line('Decanato solar: '+(Math.floor(data.degree/10)+1)+'º (faixas de 10 graus do signo). É uma subdivisão simbólica, sem atribuição de acontecimentos.')
 line('Correspondências decorativas da edição: '+data.correspondence[1]+'; flor: '+data.correspondence[2]+'; pedra: '+data.correspondence[3]+'. Associações culturais variam; não possuem efeito comprovado.')
 const profile=signProfiles[data.sun],portrait=solarPortraits[data.sun]
 for(const [title,body] of [['Pontos de luz',profile.strength],['Pontos de crescimento',profile.balance],['Amizades e comunicação',profile.action],['Família e pertencimento',profile.emotion],['Relacionamentos',portrait.bond],['Trabalho e realização',portrait.work],['Valores e recursos',profile.affection],['Propósito e espiritualidade',portrait.daily]]){
   flow.ensure(18);line(title,true,11);line(body.charAt(0).toUpperCase()+body.slice(1)+(body.endsWith('.')?'':'.'))
 }
 if(chart.houses.length){
   flow.heading('As doze áreas da sua vida',23)
   const areas=['Identidade e iniciativa','Recursos e prioridades','Comunicação e aprendizado','Lar e pertencimento','Criatividade e lazer','Rotina e cuidado cotidiano','Parcerias e acordos','Limites e recursos compartilhados','Estudo e perspectivas','Projetos e direção profissional','Amizades e colaboração','Recolhimento e reflexão']
   chart.houses.forEach(h=>{flow.ensure(17);line('Casa '+h.number+' — '+areas[h.number-1]+' | '+h.sign,true,10.5);line('Tema para reflexão: '+signProfiles[h.sign].essence+'. '+(chart.planets.filter(p=>Math.floor(((p.longitude-chart.ascendant!.longitude+360)%360)/30)+1===h.number).map(p=>p.name).join(', ')||'Sem planetas natais nesta casa')+'.',false,10)})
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
 flow.heading('Seu mapa em detalhes',105)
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
 appendZodiacEnrichment(doc,s,chart,flow)
 appendPersonalPortrait(chart,s,flow)
}
function format(p:{sign:string;degree:number;minute:number}){return p.sign+' '+p.degree+'° '+String(p.minute).padStart(2,'0')+"'"}
