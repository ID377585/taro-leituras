import type {CardRow, ScheduledPost} from '../types'

export const themes = {
  area_love: 'Relacionamentos', area_career: 'Trabalho', area_spiritual: 'Autoconhecimento'
}
export type Theme = keyof typeof themes
export type Card = Pick<CardRow,'slug'|'name'|'area_love'|'area_career'|'area_spiritual'|'light_short'>
export const networks = ['instagram','facebook','tiktok']
export const goals = ['Atrair','Conversar','Ensinar','Agendar']
export type Brand = {
  ink?:string, gradient?:string, presetName?:string, tone?:string, audience?:string, cooldown?:number, autoDrafts?:boolean,
  logo?:string, portrait?:string, background?:string, accent?:string, font?:string, slogan?:string,
  position?:'left'|'center'|'right', watermark?:string, whatsapp?:string, qr?:boolean, frame?:boolean,
  specialty?:string, cardArt?:Record<string,string>,
  name:string, url:string, service:string, color:string, hour:string, goal:number, price:number, theme:Theme}
export type Layer={x:number,y:number,scale:number,angle:number,opacity:number}
export type Extra=Layer&{label:string,src?:string,ink:string,locked?:boolean,bold?:boolean,italic?:boolean,backdrop?:string}
export type Design={slug?:string,layers?:Extra[],swipe?:boolean,brightness?:number,contrast?:number,color?:string,accent?:string,font?:string,layout?:string,format?:string,card?:Layer,text?:Layer,front?:boolean,ink?:string,badge?:string,numbered?:boolean,shade?:number,align?:'left'|'center'|'right'}
export type Draft = {category?:string,weights?:number[],transition?:string,design?:Design, pageStyles?:(Design|null)[], voiceStart?:number,voiceEnd?:number,voiceRate?:number, pages?:string[], duration?:number, fade?:boolean, volume?:number,id?:string, theme?:Theme, trash?:boolean, favorite?:boolean, approved?:boolean, media?:string, when:string,network:string,slug:string,goal:string,title:string,caption:string,script:string}
export const questions:Record<Theme,string[]> = {
  area_love:[
    'A mensagem não veio. O que você sabe e o que está imaginando?',
    'É saudade da pessoa ou da rotina que vocês tinham?',
    'Se só você puxa conversa, como fica a reciprocidade?',
    'O que precisaria mudar antes de uma segunda chance?',
    'Qual limite você tem medo de colocar?',
    'A promessa veio. Que atitude você espera agora?',
    'Quando a relação é boa, como você percebe isso no dia a dia?',
    'Você consegue discordar sem medo de perder a relação?',
    'Qual conversa ficou pela metade?',
    'O que você gostaria de pedir sem precisar se justificar?'
  ],
  area_career:[
    'Você quer mudar de profissão ou de ambiente?',
    'Que parte do seu trabalho quase ninguém vê?',
    'Se pudesse testar uma ideia por sete dias, qual seria?',
    'Que tarefa você aceita por receio de dizer não?',
    'O que faria uma proposta valer a mudança?',
    'Qual habilidade você tem deixado de lado?',
    'O que você ensinaria a alguém que começa hoje?',
    'Quem poderia dar uma segunda opinião sobre seu projeto?',
    'O que ficou fora da agenda quando você aceitou mais uma tarefa?',
    'Que resultado merece ser comemorado hoje?'
  ],
  area_spiritual:[
    'Que hábito ainda faz sentido para você?',
    'Se o dia tivesse uma pausa, onde você a colocaria?',
    'Quando foi a última vez que mudou de ideia?',
    'Qual expectativa você carrega só para agradar alguém?',
    'Em que momento da semana você se sentiu presente?',
    'O que pode esperar até amanhã?',
    'Que decisão pequena devolveria espaço à sua rotina?',
    'Qual parte de um ciclo encerrado você quer conservar?',
    'O que você gostaria de ouvir de si hoje?',
    'Como seria começar de novo sem apagar o que aprendeu?'
  ]
}
export const day = (d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export function shift(key:string, n:number){
  const d=new Date(key+'T12:00')
  d.setDate(d.getDate()+n)
  return day(d)
}
export function contentKey(d:Draft){
  return d.id&&/^[a-f0-9-]{36}$/.test(d.id)?'p-'+d.id:d.slug
}
export function tracked(raw:string,network:string,slug:string,date:string){
  try {
    const url=new URL(raw)
    if(url.protocol!=='https:'||url.username||url.password) return ''
    url.searchParams.set('utm_source',network)
    url.searchParams.set('utm_medium','organic_social')
    url.searchParams.set('utm_campaign','leitura-'+date.slice(0,7))
    url.searchParams.set('utm_content',slug+'-'+date)
    return url.toString()
  } catch {return ''}
}
export function compose(b:Brand,c:Card,date:string,network:string,i:number,goal=goals[i%4]):Draft{
  const title=questions[b.theme][i%10]
  const link=tracked(b.url,network,c.slug,date)
  const pair=series[b.theme][i%10]
  const reading=pair[0]===c.slug ? pair[1] : (c[b.theme]||c.light_short||'').trim()
  const steps=[
    'Divida uma folha em duas colunas. De um lado, escreva o que aconteceu. Do outro, o sentido que você deu a isso.',
    'Pense em uma cena concreta desta semana. O que você gostaria de repetir? E o que faria de outro jeito?',
    'Escolha uma palavra dessa leitura. Que situação ela trouxe à memória?',
    'Leve essa pergunta para uma leitura individual. Podemos explorar suas opções e o que depende de você.',
    'Complete a frase em particular. “Eu gostaria de ter coragem para…”',
    'Escreva uma pergunta que comece com “como posso”. Observe o que muda quando você assume a escolha.',
    'Descreva um gesto pequeno que mostraria uma mudança real amanhã.'
  ]
  const action=goal==='Agendar'?steps[3]:steps.filter((_,k)=>k!==3)[i%6]
  const cta=goal==='Agendar' ? b.service+' · '+(network==='facebook'&&link?'Consulte horários em '+link:link?'Consulte os horários pelo link do perfil.':'Envie uma mensagem para conhecer os horários.')
    :goal==='Conversar'?'Qual palavra você escolheu? Se quiser, comente sem expor detalhes pessoais.'
    :goal==='Ensinar'?'Guarde este exercício para sua próxima leitura.':'Envie a quem também gostaria de pensar sobre isso.'
  const intro=network==='facebook'?'Na leitura de hoje, a carta que escolhi foi '+c.name+'.':network==='tiktok'?'Uma carta, uma pergunta · '+c.name:'✦ '+c.name+'  /  '+themes[b.theme]
  const body=goal==='Conversar' ? steps[2] : action
  const caption=[title,intro,reading,body,cta,b.name+(network==='facebook'?'':'\n#Tarô #'+themes[b.theme])].join('\n\n')
  return {theme:b.theme,title,caption,goal,slug:c.slug,network,when:date+'T'+b.hour,
    script:[title,'Hoje eu trouxe a carta '+c.name+'.',reading,body,cta.split('https://')[0].replace(/Consulte horários em $/,'Consulte os horários no meu perfil.')].join('\n\n')}
}
export function plan(b:Brand,cards:Card[],start:string,count:number,posts:ScheduledPost[],network:string,offset=0){
  const drafts:Draft[]=[]
  const used=new Set(posts.filter(p=>p.status!=='draft').map(p=>p.title))
  if(!cards.length||!start||!b.hour) return drafts
  const seed=Math.floor(Date.parse(start+'T12:00Z')/86400000)+offset
  for(let i=0;i<count;i++){
    const date=shift(start,i)
    const net=network||networks[i%3]
    if(posts.some(p=>(!network||p.networks.includes(net))&&occupies(p)&&day(new Date(p.scheduled_at))===date)) continue
    const j=seed+i
    const extra=cards.filter(c=>!series[b.theme].some(([slug])=>slug===c.slug))
    const card=(i<10?cards.find(c=>c.slug===series[b.theme][j%10][0]):extra[j%extra.length])||cards[j%cards.length]
    const draft=compose(b,card,date,net,j,goals[[0,1,2,3,2,0,3][i%7]])
    if(i>=10) {
      const headline=(i<20?'Um exercício com ':'Uma pergunta para ')+card.name
      draft.caption=headline+'\n\n'+draft.caption
      draft.title=headline
    }
    if(used.has(draft.title+' · '+card.name)) continue
    drafts.push(draft)
  }
  return drafts
}
export function warning(text:string){
  if(!text.trim()) return 'Escreva uma legenda.'
  if(text.length>2200) return 'Reduza a legenda para até 2.200 caracteres.'
  if(/seu amor voltar[áa]|resultado[s]? garantid|100% de certeza|trago seu amor|cura garantida|amarra[çc][ãa]o infal/i.test(text))
    return 'Reformule a promessa de resultado antes de agendar.'
  return ''
}
export function occupies(p:ScheduledPost){
  return ['scheduled','publishing','published','partial'].includes(p.status)
}
export function windowDays(today:string){
  return Array.from({length:7},(_,i)=>shift(today,i+1))
}
export function retime(d:Draft,when:string){
  const old=d.when.slice(0,10), date=when.slice(0,10)
  const caption=d.caption.replace(/https:\/\/[^\s]+/g,raw=>{
    try {
      const link=new URL(raw)
      if(link.searchParams.get('utm_content')!==contentKey(d)+'-'+old && link.searchParams.get('utm_content')!==d.slug+'-'+old || link.searchParams.get('utm_medium')!=='organic_social')return raw
      return tracked(raw,d.network,contentKey(d),date)
    }catch{return raw}
  })
  return {...d,when,caption,approved:false}
}
export function replan(items:Draft[],posts:ScheduledPost[],now:Date,start:string,all=false){
  let date=start
  const busy=new Set(items.filter(d=>!d.trash&&!all&&Date.parse(d.when)>+now).map(d=>d.when.slice(0,10)))
  return items.map(d=>{
    if(d.trash||(!all&&Date.parse(d.when)>+now))return d
    while(busy.has(date)||posts.some(p=>occupies(p)&&day(new Date(p.scheduled_at))===date))date=shift(date,1)
    const next=retime(d,date+d.when.slice(10))
    date=shift(date,1)
    return next
  })
}
export function summary(posts:ScheduledPost[],now:Date){
  const days=new Set(windowDays(day(now)))
  const pending=posts.filter(p=>p.status==='scheduled'&&days.has(day(new Date(p.scheduled_at))))
  for(const p of pending) days.delete(day(new Date(p.scheduled_at)))
  return {pending:pending.length, gaps:[...days],alerts:posts.filter(p=>!p.id?.startsWith('metricool:')).filter(p=>['failed','partial'].includes(p.status)||
    (['scheduled','publishing'].includes(p.status)&&Date.parse(p.scheduled_at)<+now-15*60000)),
    published:posts.filter(p=>p.status==='published'&&p.networks.some(n=>n!=='tiktok'&&p.results?.[n]?.startsWith('ok:'))).length}
}

const series:Record<Theme,string[][]>={
 area_love:[
 ['a-lua','Quando a conversa para no “visualizado”, é fácil transformar silêncio em rejeição. A Lua convida a reconhecer essa incerteza antes de tentar adivinhar a intenção da outra pessoa.'],
 ['6-de-copas','Talvez você sinta falta do café de domingo, da companhia no mercado, de ter para quem contar uma novidade. O Seis de Copas ajuda a dar nome ao que a lembrança guardou.'],
 ['6-de-ouros','Releia mentalmente os últimos três convites. Quem propôs, quem encontrou tempo, quem ofereceu outra data? O Seis de Ouros traz a troca para o centro da conversa.'],
 ['o-julgamento','Um pedido de desculpas pode abrir uma conversa. O Julgamento convida a identificar o que cada um aprendeu e como isso apareceria na rotina.'],
 ['a-justica','“Hoje preciso descansar. Podemos conversar amanhã?” A Justiça ajuda a imaginar um acordo em que as duas pessoas tenham espaço.'],
 ['cavaleiro-de-ouros','O Cavaleiro de Ouros chama atenção para a constância. Alguém combinou estar presente? Observe os pequenos compromissos cumpridos quando o entusiasmo passa.'],
 ['o-sol','Pense em uma tarde comum em que você pôde ser você. O Sol lembra que também conhecemos uma relação pela leveza dos momentos simples.'],
 ['a-forca','Antes de apagar o que escreveu para evitar um conflito, leia de novo. A Força sugere procurar uma forma firme e gentil de dizer o que importa.'],
 ['2-de-espadas','Quando os dois mudam de assunto ao chegar no mesmo ponto, a pausa pode virar impasse. O Dois de Espadas convida a perguntar se já existe espaço para retomar o diálogo.'],
 ['a-imperatriz','“Quero passar um tempo com você sem olhar o celular.” A Imperatriz pode ser uma lembrança de que nomear uma necessidade também é uma forma de cuidado.']
 ],
 area_career:[
 ['8-de-copas','O Oito de Copas sugere separar o que perdeu sentido do que ainda desperta curiosidade. Imagine exercer a mesma função com outra equipe. O que mudaria?'],
 ['8-de-ouros','O Oito de Ouros lembra as horas de preparo por trás de uma entrega. Anote o trabalho que acontece antes de o cliente chegar.'],
 ['o-mago','O Mago começa com o que já está sobre a mesa. Qual versão simples da sua ideia você consegue mostrar a uma pessoa de confiança?'],
 ['10-de-paus','No Dez de Paus, a carga ocupa as duas mãos. Antes de aceitar outro pedido, experimente perguntar qual entrega pode mudar de prazo.'],
 ['a-justica','A Justiça pede critérios. Imagine dois dias comuns em cada opção, incluindo deslocamento, autonomia e tempo para descansar.'],
 ['a-estrela','A Estrela convida a retomar algo que dava prazer em aprender. Reserve um pequeno intervalo para praticar sem precisar mostrar o resultado.'],
 ['o-hierofante-papa','O Hierofante lembra o conhecimento que circula entre pessoas. Explique uma etapa difícil como gostaria que tivessem explicado a você.'],
 ['3-de-ouros','O Três de Ouros sugere pedir uma colaboração específica. Troque “ficou bom?” por “em que parte você teve dúvida?”.'],
 ['2-de-ouros','O Dois de Ouros mostra o esforço de conciliar demandas. Olhar para a semana inteira pode revelar o custo de um sim aparentemente pequeno.'],
 ['6-de-paus','O Seis de Paus convida a reconhecer o caminho percorrido. Compare uma entrega de hoje com uma das primeiras que você fez.']
 ],
 area_spiritual:[
 ['o-eremita','O Eremita ilumina um trecho de cada vez. Relembre como começou um costume e pergunte se a razão que o sustentava continua presente.'],
 ['4-de-espadas','O Quatro de Espadas oferece uma imagem de pausa. Observe aquele instante entre terminar uma tarefa e abrir outra tela.'],
 ['a-roda-da-fortuna','A Roda da Fortuna lembra que o contexto muda. Que informação nova tornou possível rever uma antiga certeza?'],
 ['o-diabo','O Diabo pode representar vínculos que parecem obrigatórios. Experimente trocar “eu tenho que” por “eu escolho porque” e escute sua resposta.'],
 ['o-sol','O Sol ilumina o que às vezes passa despercebido. Recupere uma cor, um som ou um cheiro de um instante bom da semana.'],
 ['a-temperanca','A Temperança fala de medida. Escolha o que merece sua atenção hoje e dê um horário realista ao restante.'],
 ['o-carro','O Carro pede direção. Antes de aumentar o ritmo, escolha uma tarefa que aproxima você do lugar aonde quer chegar.'],
 ['o-mundo','O Mundo sugere olhar para um ciclo completo. Dê um nome ao que terminou e outro ao aprendizado que continua com você.'],
 ['a-sacerdotisa','A Sacerdotisa convida à escuta. Escreva um bilhete para si com a mesma delicadeza que usaria com uma amizade querida.'],
 ['o-louco','O Louco viaja com pouca bagagem. Ao iniciar uma etapa, escolha uma experiência que vale levar e uma cobrança que pode ficar.']
 ]
}

export function importSchedule(input:unknown,owner:string):ScheduledPost[]{
  const obj=input as {origin:string,events:Array<{id:string,when:string,title:string,network:string}>}
  if(obj?.origin!=='Metricool'||!Array.isArray(obj.events)||obj.events.length>500)throw Error('Formato inválido')
  const posts=new Map<string,ScheduledPost>()
  for(const e of obj.events){
    if(!e||typeof e.title!=='string'||!networks.includes(e.network)||typeof e.when!=='string'||
       !/(Z|[+-]\d\d:\d\d)$/.test(e.when)||!Number.isFinite(Date.parse(e.when))||!/^\d+$/.test(String(e.id)))throw Error('Registro inválido')
    const id='metricool:'+e.id+':'+e.network
    const instant=new Date(e.when).toISOString()
    posts.set(id,{id,created_by:owner,scheduled_at:instant,created_at:instant,
      title:'Metricool · '+e.title.slice(0,100),caption:'',networks:[e.network],media_type:'none',media_path:'',
      status:'scheduled',results:{source:'metricool'}})
  }
  return [...posts.values()]
}

export function freeDays(week:string[],posts:ScheduledPost[],network:string,today:string){
  const end=shift(today,7)
  return week.filter(date=>date>today&&date<=end&&!posts.some(post=>
    occupies(post)&&(!network||post.networks.includes(network))&&day(new Date(post.scheduled_at))===date
  ))
}

// Editorial suggestions run entirely on the device and never include client data.
const exercises:Record<Theme,string[]>={
  area_love:[
    'Anote o que aconteceu. Na linha de baixo, escreva o que você imaginou.',
    'Dê nome à lembrança. Que parte dela você pode recriar por conta própria?',
    'Relembre os três últimos encontros. Quem tomou a iniciativa em cada um?',
    'Escreva um sinal concreto de mudança que você reconheceria na rotina.',
    'Ensaie em voz baixa um limite que você consegue sustentar.',
    'Escolha uma promessa. Qual gesto pequeno mostraria que ela está sendo cumprida?',
    'Lembre uma tarde leve a dois. O que tornou aquele momento tão confortável?',
    'Complete a frase “Eu entendo seu ponto e, para mim, é importante…”',
    'Escreva a primeira frase para retomar essa conversa sem acusar.',
    'Transforme uma queixa em um pedido simples que a outra pessoa possa entender.'
  ],
  area_career:[
    'Imagine a mesma tarefa em outra equipe. O que ficaria mais leve?',
    'Liste três tarefas de preparo que ninguém vê na entrega final.',
    'Escolha uma ideia e descreva um teste que caiba em uma tarde.',
    'Antes de aceitar outra tarefa, identifique o prazo que precisaria mudar.',
    'Compare duas propostas pelo tempo que sobraria para você numa terça comum.',
    'Reserve dez minutos para praticar algo que deixou de lado.',
    'Explique uma etapa do trabalho como se estivesse ensinando pela primeira vez.',
    'Escolha alguém de confiança e pergunte em qual trecho teve dúvida.',
    'Abra sua agenda e marque o compromisso que acabou ficando de fora.',
    'Compare duas entregas suas e anote uma habilidade que evoluiu.'
  ],
  area_spiritual:[
    'Escolha um hábito e lembre por que começou. Esse motivo ainda existe?',
    'Entre duas tarefas, pare por um minuto antes de abrir outra tela.',
    'Anote uma ideia que mudou e a experiência que fez você reconsiderar.',
    'Troque um “tenho que” por “escolho porque” e ouça sua resposta.',
    'Recorde um instante bom da semana. Qual som você ouviu?',
    'Separe o que precisa de atenção hoje do que pode ficar para amanhã.',
    'Escolha uma tarefa pequena que aproxime você de uma prioridade.',
    'Dê um nome ao ciclo que terminou e outro ao que quer levar adiante.',
    'Escreva para si a frase que diria a uma pessoa querida nessa situação.',
    'Escolha uma experiência para levar e uma cobrança para deixar para trás.'
  ]
}
export function exerciseFor(d:Draft){
  for(const theme of Object.keys(themes) as Theme[]){
    const index=questions[theme].indexOf(d.title)
    if(index>=0&&series[theme][index][0]===d.slug)return exercises[theme][index]
  }
  return 'Escolha um detalhe da carta. Que situação da sua semana ele faz você lembrar?'
}
export function editorialSuggestion(d:Draft,c:Card,theme:Theme,variant:number){
  const pair=series[theme].find(([slug])=>slug===d.slug)
  const reading=(pair?.[1]||c[theme]||c.light_short||'').trim()
  const title=d.title.trim()
  const exercise=exerciseFor(d)
  const action=d.goal==='Agendar'?'Para conhecer a consulta individual, visite meu perfil.':
    d.goal==='Conversar'?'Que palavra ficou para você? Comente sem expor detalhes pessoais.':
    d.goal==='Ensinar'?'Salve o exercício para praticar depois.':'Guarde esta pergunta para um momento tranquilo.'
  const text=variant%2===0?[title,c.name+' · '+reading,exercise,action]:
    ['Um minuto com a carta '+c.name,exercise,title,reading,action]
  const caption=text.filter(Boolean).join('\n\n')+(d.network==='instagram'?'\n\n#Tarô #'+themes[theme]:'')
  if(!title||!reading||d.slug!==c.slug||warning(caption)||/https?:|www\./i.test(caption))return ''
  return caption
}

export function copyDraft(d:Draft,id:string,when=d.when){
  const old=contentKey(d)+'-'+d.when.slice(0,10)
  const copy=retime({...d,id},when)
  copy.caption=copy.caption.replace(/https:\/\/[^\s]+/g,raw=>{
    try{
      const url=new URL(raw)
      if(url.searchParams.get('utm_medium')==='organic_social'&&url.searchParams.get('utm_content')===old)
        return tracked(raw,d.network,contentKey(copy),when.slice(0,10))
    }catch{/* manter texto livre */}
    return raw
  })
  return copy
}
export function pageDesign(d:Draft,index:number){
  return {...d.design,...d.pageStyles?.[index],format:d.design?.format}
}
export function repeatDates(d:Draft,start:string,interval:number,count:number,busy:Set<string>,now=Date.now()){
  if(!Number.isFinite(Date.parse(start+'T12:00'))||![1,7,14,30].includes(interval)||!Number.isInteger(count)||count<1||count>12)return []
  return Array.from({length:count},(_,i)=>{
    const date=interval===30?monthFrom(start,i):shift(start,i*interval),when=date+d.when.slice(10)
    return {when,free:Date.parse(when)>now&&!busy.has(date)}
  })
}

export function monthFrom(start:string,months:number){
  const d=new Date(start+'T12:00')
  const anchor=d.getDate()
  d.setDate(1); d.setMonth(d.getMonth()+months)
  const end=new Date(d.getFullYear(),d.getMonth()+1,0).getDate()
  d.setDate(Math.min(anchor,end))
  return day(d)
}

export type WeekTime={active:boolean,first:string,second:string}
export function timeSlots(drafts:Draft[],slots:WeekTime[],defaultTime:string){
  return drafts.flatMap(d=>{
    const date=d.when.slice(0,10)
    const config=slots[new Date(date+'T12:00').getDay()]
    if(!config?.active)return []
    return [...new Set([config.first||defaultTime,config.second].filter(Boolean))].sort().map(time=>retime(d,date+'T'+time))
  })
}
