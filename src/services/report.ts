import jsPDF from 'jspdf'
import type { CardRow, ReadingType, SessionCardRow, SessionRow } from '../types'
import { cardNarration, closingText, openingText, defaultScriptConfig, type ScriptConfig } from './readingText'

const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d.includes('T') ? d : `${d}T00:00:00`).toLocaleDateString('pt-BR') : '—'
const fmtDateTime = (d: string | null | undefined) => (d ? new Date(d).toLocaleString('pt-BR') : '—')

export function buildSessionReport(
  s: SessionRow,
  drawn: SessionCardRow[],
  cardById: Map<number, CardRow>,
  readingType: ReadingType | null,
  config: ScriptConfig = defaultScriptConfig,
): string {
  const lines: string[] = []
  lines.push('LEITURA DE TARÔ — TARÔ LEITURAS')
  lines.push('='.repeat(48))
  lines.push('')
  lines.push('DADOS DO ATENDIMENTO')
  lines.push(`• Tiragem: ${s.reading_type_name}`)
  lines.push(`• Data: ${fmtDateTime(s.started_at)}`)
  lines.push(`• Consulente: ${s.client_name} (${s.client_sex})`)
  if (s.client_birth_date) lines.push(`• Nascimento: ${fmtDate(s.client_birth_date)}`)
  if (s.client_phone) lines.push(`• Telefone: ${s.client_phone}`)
  if (s.client_address) lines.push(`• Endereço: ${s.client_address}`)
  if (s.second_person_name) {
    lines.push(`• Segunda pessoa: ${s.second_person_name} (${s.second_person_sex})${s.second_person_birth_date ? ` | Nascimento: ${fmtDate(s.second_person_birth_date)}` : ''}`)
  }
  if (s.interest_names?.length) lines.push(`• Pessoas de interesse: ${s.interest_names.join(', ')}`)
  if (s.question) lines.push(`• Questão trazida: ${s.question}`)
  lines.push('')
  lines.push('-'.repeat(48))
  lines.push('')
  lines.push(openingText(s, readingType?.opening_text || '', readingType?.card_count ?? 1, readingType?.duration_minutes ?? 50, config))
  lines.push('')

  const positions = readingType?.positions ?? []
  const ordered = [...drawn].sort((a, b) => a.position - b.position)
  for (const dc of ordered) {
    const card = cardById.get(dc.card_id)
    if (!card) continue
    const pos = positions.find(p => p.index === dc.position) ?? null
    lines.push('-'.repeat(48))
    lines.push('')
    lines.push(cardNarration(s, card, dc.is_reversed, pos, readingType?.card_count ?? 1, readingType?.duration_minutes ?? 50, config).replaceAll('**', ''))
    lines.push('')
  }

  lines.push('-'.repeat(48))
  lines.push('')
  lines.push(closingText(s, config))
  lines.push('')
  lines.push('='.repeat(48))
  lines.push('Relatório profissional de atendimento')
  lines.push('Documento gerado pela plataforma Tarô Leituras')
  return lines.join('\n')
}


const numerologyThemes: Record<number, string> = {
  1: 'iniciativa, autonomia e liderança',
  2: 'cooperação, diplomacia e sensibilidade',
  3: 'criatividade, comunicação e expressão',
  4: 'organização, estabilidade e disciplina',
  5: 'liberdade, mudança e versatilidade',
  6: 'cuidado, responsabilidade e harmonia',
  7: 'introspecção, reflexão e busca de conhecimento',
  8: 'realização, organização de recursos e ambição',
  9: 'generosidade, compreensão e encerramento de ciclos',
  11: 'inspiração, intuição e sensibilidade',
  22: 'planejamento, construção e realização coletiva',
  33: 'compaixão, serviço e cuidado',
}

function reductionSteps(n: number): string[] {
  const steps: string[] = []
  while (n > 9 && ![11,22,33].includes(n)) {
    const digits=String(n).split('')
    n=digits.reduce((sum,digit)=>sum+Number(digit),0)
    steps.push(digits.join(' + ')+' = '+n)
  }
  return steps
}
function reduceNumerology(n: number): number {
  while (n > 9 && ![11, 22, 33].includes(n)) {
    n = String(n).split('').reduce((sum, digit) => sum + Number(digit), 0)
  }
  return n
}
const numerologyPrompts: Record<number,string> = {
  1:'Onde gostaria de tomar iniciativa? Como equilibrar autonomia e escuta?',
  2:'Que parceria merece cuidado? Como colaborar sem abrir mão dos próprios limites?',
  3:'Que ideia deseja expressar? Como transformar inspiração em prática?',
  4:'Que rotina lhe traz segurança? Onde seria útil experimentar mais flexibilidade?',
  5:'Que mudança deseja explorar? Como conciliar liberdade, responsabilidade e continuidade?',
  6:'Como cuidar de quem ama sem esquecer das próprias necessidades?',
  7:'Que perguntas merecem reflexão? Como equilibrar recolhimento e conexão?',
  8:'Como usar seus recursos com propósito e equilíbrio? Que conquista deseja construir?',
  9:'Que experiência pode transformar em aprendizado? Onde seria saudável estabelecer limites?',
  11:'Que inspiração deseja cultivar? Como acolher a sensibilidade sem se sobrecarregar?',
  22:'Que projeto de longo prazo merece passos concretos? De que apoio necessita?',
  33:'Como oferecer cuidado sem assumir responsabilidades que não são suas?',
}
function numerologySection(s: SessionRow): string[] {
  const people = [
    { name: s.client_name, role: 'Consulente', birth: s.client_birth_date },
    { name: s.second_person_name, role: 'Segunda pessoa', birth: s.second_person_birth_date },
    ...(s.interest_names ?? []).map(name => ({ name, role: 'Pessoa de interesse', birth: null })),
  ]
  const lines: string[] = [
    'NUMEROLOGIA PERSONALIZADA',
    'Método pitagórico — interpretação simbólica, sem caráter científico ou preditivo.',
    'Os cálculos utilizam os nomes informados, que podem não corresponder aos nomes completos de nascimento.',
    'Chave pitagórica: 1 = A J S | 2 = B K T | 3 = C L U | 4 = D M V | 5 = E N W | 6 = F O X | 7 = G P Y | 8 = H Q Z | 9 = I R',
    'Somamos os valores e reduzimos os algarismos até 1 a 9, preservando 11, 22 e 33 como números mestres neste método. Acentos e espaços não entram na conta.',
    '',
  ]
  const seen = new Set<string>()
  for (const person of people) {
    const name = person.name?.trim()
    if (!name) continue
    const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    const key = normalized.replace(/\s+/g, ' ')
    if (seen.has(key)) continue
    const letters = normalized.replace(/[^A-Z]/g, '')
    if (!letters) continue
    seen.add(key)
    const describe = (label: string, tokens: string[], criterion: string, isDate=false) => {
      const values=tokens.map(token=>isDate?Number(token):(token.charCodeAt(0)-65)%9+1)
      const total=values.reduce((sum,n)=>sum+n,0)
      const number=reduceNumerology(total)
      if(!number){lines.push(label+': não calculável com os dados informados.');return}
      lines.push(label+': '+number+' — temas simbólicos de '+numerologyThemes[number]+'.')
      lines.push('Passo 1 — '+criterion+': '+tokens.map((token,i)=>isDate?token:token+'('+values[i]+')').join(' + '))
      lines.push('Passo 2 — Soma: '+values.join(' + ')+' = '+total)
      const reductions=reductionSteps(total)
      lines.push('Passo 3 — Redução: '+(reductions.length?reductions.join(' / '):'A soma já está na forma final.')+' | Resultado: '+number)
      lines.push('Para refletir: '+numerologyPrompts[number])
    }
    lines.push(`${name} — ${person.role}`)
    describe('Número de Expressão',[...letters],'Todas as letras do nome (expressão e talentos)')
    describe('Número da Alma',[...letters.replace(/[^AEIOU]/g,'')],'Vogais do nome (motivações e desejos)')
    describe('Número da Personalidade',[...letters.replace(/[AEIOU]/g,'')],'Consoantes do nome (imagem e interação)')
    const birth = person.birth?.slice(0, 10)
    if (birth && /^\d{4}-\d{2}-\d{2}$/.test(birth)) {
      const parsed = new Date(birth + 'T00:00:00Z')
      if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === birth && birth <= new Date().toISOString().slice(0, 10)) {
        describe('Número do Caminho de Vida',[...birth.split('-').reverse().join('')],'Algarismos da data de nascimento (dia/mês/ano)',true)
      }
    }
    lines.push('')
  }
  return seen.size ? lines : []
}

export interface ReportCard {
  position: number
  name: string
  isReversed: boolean
  imageUrl: string
}

/**
 * Busca a imagem da carta e devolve como PNG em data URL (via canvas), já
 * decodificada no navegador. Convertemos sempre para PNG — formato que o
 * jsPDF sempre suporta — em vez de embutir o WEBP original, cujo suporte
 * varia por versão da lib. `fetch` + `createImageBitmap` evita problemas de
 * "canvas tainted" que aconteceriam usando uma tag <img crossOrigin>.
 * Retorna null (sem lançar) se a imagem falhar — o PDF é gerado do mesmo
 * jeito, só sem aquela miniatura.
 */
async function loadCardImageForPdf(url: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) { bitmap.close(); return null }
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
  } catch {
    return null
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}


export type ManualContext = { preferredName?:string; moment?:string; goals?:string; relationships?:string; values?:string; avoid?:string; summary?:string; message?:string }
function manualNumbers(s:SessionRow){
 const letters=(s.client_name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z]/g,'')
 const nameSum=(v:string)=>[...v].reduce((a,x)=>a+(x.charCodeAt(0)-65)%9+1,0)
 const expression=reduceNumerology(nameSum(letters)),soul=reduceNumerology(nameSum(letters.replace(/[^AEIOU]/g,''))),personality=reduceNumerology(nameSum(letters.replace(/[AEIOU]/g,'')))
 const birth=s.client_birth_date
 if(!birth||!/^\d{4}-\d{2}-\d{2}$/.test(birth))return {expression,soul,personality,life:0,birth:null}
 const d=new Date(birth+'T00:00:00Z')
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==birth||birth>new Date().toISOString().slice(0,10))return {expression,soul,personality,life:0,birth:null}
 const [year,month,day]=birth.split('-').map(Number)
 const total=[...birth.replace(/-/g,'')].reduce((a,n)=>a+Number(n),0)
 return {expression,soul,personality,life:reduceNumerology(total),birth:{year,month,day,total}}
}
const digitRoot=(n:number)=>n===0?0:1+(n-1)%9
const arcana=['','O Mago','A Sacerdotisa','A Imperatriz','O Imperador','O Hierofante','Os Enamorados','O Carro','A Justiça','O Eremita','A Roda da Fortuna','A Força','O Enforcado','A Morte','A Temperança','O Diabo','A Torre','A Estrela','A Lua','O Sol','O Julgamento','O Mundo','O Louco']
const arcanaThemes=['','iniciativa e recursos','escuta e intuição','criação e cuidado','estrutura e limites','valores e aprendizado','escolhas e vínculos','direção e disciplina','equilíbrio e responsabilidade','reflexão e recolhimento','mudança e ciclos','coragem e gentileza','pausa e novas perspectivas','transformação e encerramento','equilíbrio e integração','apego e autonomia','revisão de estruturas','esperança e inspiração','imaginação e discernimento','clareza e vitalidade','reavaliação e renovação','integração e conclusão','abertura e novos caminhos']
function birthArcana(n:number){while(n>22)n=String(n).split('').reduce((a,x)=>a+Number(x),0);return n}

const birthdayMonths=['início e intenção','escuta e convivência','expressão e curiosidade','estrutura e cuidado com o tempo','exploração e flexibilidade','vínculos e responsabilidade','reflexão e aprendizado','recursos e realização','generosidade e revisão','renovação e autonomia','sensibilidade e cooperação','síntese e continuidade']
const birthdayDays=[
 'Que primeiro passo você gostaria de escolher?','Em que parceria sua voz merece espaço?','O que deseja comunicar com criatividade?','Qual rotina merece ser cultivada?','Que possibilidade gostaria de experimentar?','Como equilibrar cuidado e autonomia?','Que pergunta merece tempo e silêncio?','Qual recurso gostaria de organizar?','O que já pode deixar para trás?',
 'Que começo se beneficiaria de planejamento?','Que inspiração pode se tornar uma atitude concreta?','Que aprendizado deseja compartilhar?','Que mudança pede organização?','Como dar continuidade a uma descoberta?','Que vínculo pede carinho e clareza?','O que pode aprender ao rever uma escolha?','Que objetivo merece dedicação paciente?','Como acolher sentimentos e verificar expectativas?',
 'Que contribuição deseja reconhecer em si?','Que gesto de colaboração faria diferença?','Como transformar uma ideia em prática?','Que projeto coletivo merece estrutura?','Que conversa abriria novas perspectivas?','Que responsabilidade pode dividir?','Qual experiência merece ser compreendida melhor?','Que meta precisa de limites realistas?','O que gostaria de aprender ao encerrar um ciclo?','Que decisão expressa sua autonomia?','Como transformar uma experiência rara em aprendizado?','Qual criação deseja concluir?','Que fundamento quer construir para o próximo ciclo?'
]
function birthdayPortrait(month:number,day:number){
 const d=new Date(Date.UTC(2000,month-1,day))
 if(d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return null
 return {theme:birthdayMonths[month-1],prompt:birthdayDays[day-1]}
}

function advancedNumbers(s:SessionRow,flow:PdfFlow){
 const n=manualNumbers(s)
 if(!n.birth)return
 const {year,month,day,total}=n.birth
 const line=(v:string,b=false)=>flow.paragraph(v,b)
 const show=(label:string,value:number,formula:string)=>{flow.ensure(21);line(label+' — '+value,true);line(formula+'. '+(value?('Tema: '+numerologyThemes[value]+'.'):'Tema: abertura a diferentes aprendizados.'));if(value&&numerologyPrompts[value])line(numerologyPrompts[value])}
 flow.heading('Arcano de nascimento',24)
 const a=birthArcana(total)
 line('Soma da data: '+total+' | Arcano '+a+' — '+arcana[a],true)
 line('Convenção desta edição: somar os algarismos da data e reduzir até 1 a 22; 22 representa O Louco, 8 Justiça e 11 Força (ordenação de Marselha). O resultado é uma associação simbólica, não uma carta sorteada.')
 line('Convite do seu arcano: '+arcanaThemes[a]+'. Que situação concreta da sua história dialoga com esse símbolo?')
 flow.heading('O simbolismo do seu dia de nascimento',24)
 show('Dia de nascimento',reduceNumerology(day),day+' → '+reduceNumerology(day))
 if(n.expression)show('Número de maturidade',reduceNumerology(n.life+n.expression),n.life+' + '+n.expression+' = '+(n.life+n.expression))
 line('Seu dia '+day+' do mês '+month+' combina o tema do dia ('+numerologyThemes[reduceNumerology(day)]+') com o mês ('+numerologyThemes[reduceNumerology(month)]+'). Este retrato editorial usa a combinação da data, inclusive 29 de fevereiro quando válido, não uma previsão.')
 const birthday=birthdayPortrait(month,day)
 if(birthday)line('Retrato do aniversário: '+birthday.theme+'. '+birthday.prompt)
 const y=Number(new Date(s.started_at).toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric'}))
 if(Number.isFinite(y)&&y>=1800){
   flow.heading('Seu ano pessoal e os doze meses',24)
   const personal=digitRoot(digitRoot(day)+digitRoot(month)+digitRoot(y))
   show('Ano pessoal '+y,personal,digitRoot(day)+' + '+digitRoot(month)+' + '+digitRoot(y)+' → '+personal+' (redução de 1 a 9)')
   const months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
   months.forEach((m,i)=>{const v=digitRoot(personal+i+1);flow.ensure(12);line(m+' — '+v+': '+numerologyThemes[v]+'.',true);line(numerologyPrompts[v])})
 }
 flow.heading('Ciclos, pináculos e desafios',24)
 line('Convenção pitagórica desta edição: dia, mês e ano reduzidos a 1–9 para ciclos e desafios; pináculos preservam 11, 22 e 33. Não representam datas de eventos.')
 const m=digitRoot(month),d=digitRoot(day),aY=digitRoot(year)
 const p1=reduceNumerology(m+d),p2=reduceNumerology(d+aY),p3=reduceNumerology(p1+p2),p4=reduceNumerology(m+aY)
 const c1=Math.abs(d-m),c2=Math.abs(d-aY),c3=Math.abs(c1-c2),c4=Math.abs(m-aY)
 const stop=36-digitRoot(n.life)
 ;[m,d,aY].forEach((v,i)=>show('Ciclo '+(i+1),v,['Mês de nascimento','Dia de nascimento','Ano de nascimento'][i]+' reduzido'))
 ;[p1,p2,p3,p4].forEach((v,i)=>show('Pináculo '+(i+1),v,[m+' + '+d,d+' + '+aY,p1+' + '+p2,m+' + '+aY][i]+'; '+['até '+stop+' anos','dos '+(stop+1)+' aos '+(stop+9)+' anos','dos '+(stop+10)+' aos '+(stop+18)+' anos','a partir dos '+(stop+19)+' anos'][i]))
 ;[c1,c2,c3,c4].forEach((v,i)=>show('Desafio '+(i+1),v,['|dia - mês|','|dia - ano|','|desafio 1 - desafio 2|','|mês - ano|'][i]))
 const nums=[n.expression,n.soul,n.personality,n.life].filter(Boolean)
 const recurring=[...new Set(nums)].filter(x=>nums.filter(v=>v===x).length>1)
 line(recurring.length?'Números recorrentes: '+recurring.map(v=>v+' ('+numerologyThemes[v]+')').join('; ')+'. Observe como esses temas podem conversar.':'Os quatro números centrais são distintos; explore seus temas como perspectivas complementares.')
}
const journalPrompts=[
 'Reconheça três qualidades que já pratica.','Que valores orientam suas escolhas?','Nomeie uma emoção sem julgá-la.','Que limite deseja comunicar com respeito?','Expresse um desejo em palavras.','Escolha um objetivo pequeno e possível.','O que aprendeu sobre si nesta semana?',
 'Recorde uma ocasião em que teve coragem.','Que rotina lhe dá estabilidade?','O que desperta sua curiosidade?','Como gostaria de receber cuidado?','Que atividade permite criar?','Que detalhe pode simplificar hoje?','Que relação merece uma conversa sincera?',
 'Que mudança está ao seu alcance?','O que deseja aprender neste mês?','Que compromisso pode manter consigo?','Como colaborar sem perder autonomia?','O que lhe ajuda a descansar?','Que escolha recente merece reconhecimento?','Que situação pede paciência?',
 'Que recurso já possui para um projeto?','Quem pode oferecer apoio respeitoso?','O que sente vontade de expressar?','Que expectativa pode verificar na realidade?','Como proteger seu tempo?','Que hábito deseja experimentar?','Que conquista pequena merece celebração?','O que gostaria de levar desta jornada?','Escreva uma mensagem para seu eu do futuro.'
]

export interface ReportProfessional {
  name?: string
  phone?: string
  phones?: string[]
  email?: string
  photo?: string
  bio?: string
  context?: ManualContext
  consent?: boolean
}

export interface PdfFlow {
  y: number
  ensure: (height: number) => void
  heading: (text: string, reserve?: number) => void
  paragraph: (text: string, bold?: boolean, size?: number) => void
}

const ink = [24, 24, 30] as const
const royal = [31, 63, 174] as const
const onyx = [15, 15, 18] as const
const gold = [200, 169, 107] as const

// Native vector artwork: no external requests or image assets.
function celestial(doc: jsPDF, cx: number, cy: number, r: number, cover = false) {
  if(cover) doc.setDrawColor(198,171,109); else doc.setDrawColor(235,231,222)
  doc.setLineWidth(cover ? .28 : .18)
  const p = (a: number, radius: number) => [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius] as const
  for (const ratio of [1, .91, .73]) doc.circle(cx, cy, r * ratio)
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24
    const [x1,y1] = p(a,r*.91), [x2,y2] = p(a,r*(i%4===0?1:.96))
    doc.line(x1,y1,x2,y2)
  }
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6
    const [x1,y1]=p(a,r*.22),[x2,y2]=p(a,r*.7)
    doc.line(x1,y1,x2,y2)
    const [x,y]=p(a+Math.PI/12,r*.82)
    doc.line(x-1.3,y,x+1.3,y); doc.line(x,y-1.3,x,y+1.3)
  }
  doc.circle(cx,cy,r*.18)
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4
    const [x1,y1]=p(a,r*.19),[x2,y2]=p(a,r*.29)
    doc.line(x1,y1,x2,y2)
  }
}
function tarotOutline(doc: jsPDF,x:number,y:number,w:number,h:number) {
  doc.roundedRect(x,y,w,h,2,2)
  doc.roundedRect(x+2,y+2,w-4,h-4,1,1)
  celestial(doc,x+w/2,y+h/2,w*.32)
}

// Original engraved celestial ornaments, drawn directly into the PDF.
function star(doc:jsPDF,x:number,y:number,r:number){
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2
    const b=a+Math.PI/4,c=a-Math.PI/4
    doc.line(x+Math.cos(a)*r,y+Math.sin(a)*r,x+Math.cos(b)*r*.24,y+Math.sin(b)*r*.24)
    doc.line(x+Math.cos(a)*r,y+Math.sin(a)*r,x+Math.cos(c)*r*.24,y+Math.sin(c)*r*.24)
  }
}
function moon(doc:jsPDF,x:number,y:number,r:number){
  const a=[x,y-r],b=[x,y+r]
  doc.lines([[ -r*1.25,r*.35,-r*1.25,r*1.65,0,2*r]],a[0],a[1],[1,1],'S')
  doc.lines([[ r*.65,-r*.55,r*.65,-r*1.45,0,-2*r]],b[0],b[1],[1,1],'S')
}
function constellation(doc:jsPDF,x:number,y:number,scale:number){
  const p=[[0,8],[10,1],[19,5],[28,0],[34,12],[25,19],[12,17]]
  for(let i=1;i<p.length;i++)doc.line(x+p[i-1][0]*scale,y+p[i-1][1]*scale,x+p[i][0]*scale,y+p[i][1]*scale)
  p.forEach(([a,b],i)=>star(doc,x+a*scale,y+b*scale,(i%3===0?1.8:1)*scale))
}

// Original folk-celestial illustration, with a limited editorial palette.
// All details are vector paths, so the artwork remains crisp in print.
function folkSun(doc:jsPDF,x:number,y:number,r:number,muted=false){
 if(muted)doc.setDrawColor(235,231,222);else doc.setDrawColor(216,176,89);doc.setLineWidth(muted?.18:.32)
 for(let i=0;i<16;i++){
   const a=i*Math.PI/8,b=a+.13,d=a-.13
   const p=(t:number,k:number)=>[x+Math.cos(t)*r*k,y+Math.sin(t)*r*k] as const
   const [x1,y1]=p(b,1.04),[x2,y2]=p(a,i%2===0?1.65:1.40),[x3,y3]=p(d,1.04)
   if(!muted){if(i%2===0)doc.setFillColor(214,174,85);else doc.setFillColor(46,82,166)}
   doc.triangle(x1,y1,x2,y2,x3,y3,muted?'S':'FD')
 }
 if(!muted){doc.setFillColor(236,201,126);doc.circle(x,y,r,'FD');doc.setDrawColor(25,40,90)}
 else doc.circle(x,y,r)
 doc.setLineWidth(muted?.18:.38)
 doc.circle(x,y,r*.83)
 for(const offset of [-.38,.38]){
   const ex=x+offset*r,ey=y-r*.17
   doc.ellipse(ex,ey,r*.21,r*.10)
   if(!muted){doc.setFillColor(25,40,90);doc.circle(ex,ey,r*.045,'F')}
   doc.line(ex-r*.18,ey-r*.22,ex+r*.18,ey-r*.25)
 }
 doc.lines([[r*.12,r*.23,r*.10,r*.31,-r*.06,r*.34]],x,y-r*.14,[1,1],'S')
 doc.lines([[r*.15,r*.11,r*.29,r*.11,r*.44,0]],x-r*.22,y+r*.38,[1,1],'S')
 if(!muted){doc.setFillColor(198,128,75);doc.circle(x-r*.53,y+r*.20,r*.09,'F');doc.circle(x+r*.53,y+r*.20,r*.09,'F')}
}
function folkMoon(doc:jsPDF,x:number,y:number,r:number,muted=false){
 if(muted){doc.setDrawColor(235,231,222);doc.setLineWidth(.2);moon(doc,x,y,r);return}
 doc.setDrawColor(219,184,110);doc.setFillColor(242,239,224);doc.setLineWidth(.35)
 doc.lines([[-r*1.45,r*.15,-r*1.45,r*1.85,0,2*r],[r*.20,-r*.38,r*.48,-r*.62,r*.36,-r*.92],[-r*.45,-r*.38,-r*.28,-r*.73,-r*.36,-r*1.08]],x,y-r,[1,1],'FD',true)
 doc.setDrawColor(25,40,90);doc.ellipse(x-r*.24,y-r*.20,r*.16,r*.085);doc.setFillColor(25,40,90);doc.circle(x-r*.24,y-r*.20,r*.045,'F')
 doc.line(x-r*.38,y-r*.41,x-r*.10,y-r*.41)
 doc.setFillColor(204,166,94);doc.circle(x-r*.37,y+r*.25,r*.10,'F')
}
function mosaicBand(doc:jsPDF,x:number,y:number,w:number,h:number){
 const cell=h
 for(let i=0;i<Math.floor(w/cell);i++){
   const xx=x+i*cell
   if(i%3===0)doc.setFillColor(31,63,174);else if(i%3===1)doc.setFillColor(20,34,82);else doc.setFillColor(171,133,65)
   doc.rect(xx,y,cell,h,'F')
   doc.setDrawColor(224,192,120);doc.setLineWidth(.22)
   if(i%3===0){star(doc,xx+cell/2,y+h/2,h*.30);doc.circle(xx+cell/2,y+h/2,h*.37)}
   else if(i%3===1){moon(doc,xx+cell/2,y+h/2,h*.30);doc.circle(xx+cell*.77,y+h*.22,h*.055)}
   else {doc.setDrawColor(250,241,214);for(let j=0;j<3;j++)doc.line(xx+cell*.20,y+h*(.25+j*.23),xx+cell*.80,y+h*(.25+j*.23))}
 }
}

function zodiacEmblem(doc:jsPDF,index:number,x:number,y:number,size:number){
 // Twelve original line emblems, built from paths instead of font glyphs.
 const paths:number[][][][]=[
 [[[-1,-.65],[-.6,-.9],[-.2,-.7],[0,.85]],[[1,-.65],[.6,-.9],[.2,-.7],[0,.85]]],
 [[[-.8,-.85],[-.55,-.35],[0,-.2],[.55,-.35],[.8,-.85]]],
 [[[-.75,-.7],[.75,-.7]],[[-.75,.7],[.75,.7]],[[-.4,-.7],[-.4,.7]],[[.4,-.7],[.4,.7]]],
 [[[-.8,-.25],[-.4,-.65],[.3,-.65],[.75,-.4]],[[.8,.25],[.4,.65],[-.3,.65],[-.75,.4]]],
 [[[-.8,.35],[-.9,-.3],[-.45,-.75],[.15,-.6],[.3,.1],[.2,.65],[.55,.85],[.9,.4]]],
 [[[-.9,.65],[-.9,-.65],[-.45,-.9],[-.15,-.55],[-.15,.65]],[[-.15,-.55],[.3,-.9],[.6,-.55],[.6,.5],[.9,.85],[.35,.85]]],
 [[[-.9,.65],[.9,.65]],[[-.9,.25],[-.4,.25],[-.4,-.25],[0,-.7],[.4,-.25],[.4,.25],[.9,.25]]],
 [[[-.9,.55],[-.9,-.65],[-.5,-.8],[-.2,-.5],[-.2,.55]],[[-.2,-.5],[.2,-.8],[.5,-.5],[.5,.55],[.9,.85]],[[.9,.85],[.85,.45]],[[.9,.85],[.45,.85]]],
 [[[-.8,.8],[.85,-.85]],[[.12,-.85],[.85,-.85],[.85,-.12]],[[-.55,-.1],[.1,.55]]],
 [[[-.9,-.8],[-.55,.25],[-.2,-.65],[.1,-.5],[.1,.45],[.6,.8],[.9,.4],[.55,.05],[.1,.45]]],
 [[[-.9,-.35],[-.45,-.7],[0,-.35],[.45,-.7],[.9,-.35]],[[-.9,.55],[-.45,.2],[0,.55],[.45,.2],[.9,.55]]],
 [[[-.8,-.8],[-.35,-.35],[-.35,.35],[-.8,.8]],[[.8,-.8],[.35,-.35],[.35,.35],[.8,.8]],[[-.9,0],[.9,0]]]
 ]
 doc.setDrawColor(226,195,130);doc.setLineWidth(.65)
 for(const path of paths[index]??[]){for(let i=1;i<path.length;i++)doc.line(x+path[i-1][0]*size,y+path[i-1][1]*size,x+path[i][0]*size,y+path[i][1]*size)}
 if(index===1)doc.circle(x,y+size*.35,size*.55)
 if(index===3){doc.circle(x-size*.45,y-size*.2,size*.23);doc.circle(x+size*.45,y+size*.2,size*.23)}
 if(index===4)doc.circle(x-size*.5,y+size*.35,size*.27)
}

function celestialPortrait(doc:jsPDF,W:number){
 // Symmetric celestial vignette with hand-drawn-style dots and ornamental tiles.
 mosaicBand(doc,26,32,W-52,8)
 doc.setDrawColor(202,171,105);doc.setLineWidth(.3)
 doc.roundedRect(25,41,W-50,75,5,5)
 doc.setFillColor(18,32,76);doc.roundedRect(27,43,W-54,71,4,4,'F')
 for(let i=0;i<64;i++){
   const x=30+((i*43+13)%Math.floor(W-60)),y=46+((i*23+5)%64)
   doc.setFillColor(i%4===0?224:157,i%4===0?191:178,i%4===0?118:225)
   doc.circle(x,y,i%7===0?.46:.18,'F')
 }
 celestial(doc,W/2,78,30,true)
 folkSun(doc,54,68,12);folkMoon(doc,W-46,68,15)
 doc.setDrawColor(224,192,120);doc.setLineWidth(.25)
 for(const [x,y,r] of [[41,101,3],[74,51,2],[133,103,3],[W-35,98,2],[W/2,78,5]])star(doc,x,y,r)
 for(let i=0;i<3;i++){
   doc.setDrawColor(75+i*23,112+i*18,180+i*8)
   doc.lines([[9,-5,18,5,27,0],[9,-5,18,5,27,0]],36,103+i*3,[1,1],'S')
   doc.lines([[9,5,18,-5,27,0],[9,5,18,-5,27,0]],W-90,103+i*3,[1,1],'S')
 }
}

export async function exportReportPdf(s: SessionRow, reportText: string, cards: ReportCard[] = [], professional: ReportProfessional = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  const margin = 18, maxW = W-2*margin, top=29, bottom=H-27
  const { appendNatalPdf, manualAstro } = await import('./natalPdf')
  const astro=manualAstro(s), numbers=manualNumbers(s)
  const context=professional.consent?professional.context:undefined
  const clean=(v?:string)=>v?.trim().slice(0,1200)||''
  const first=clean(context?.preferredName).slice(0,80)||s.client_name?.trim().split(/\s+/)[0]||'Consulente'
  const dateLabel=fmtDate(s.started_at)
  const contactName=professional.name?.trim() || 'Tarólogo não informado'
  const contactPhones=[professional.phone,...(professional.phones??[])].map(v=>v?.trim().slice(0,40)||'').filter(Boolean).slice(0,3)
  const contactPhone=contactPhones[0]||'Contato não informado'
  const contactEmail=professional.email?.trim().slice(0,254)||''
  const clip=(value:string,width:number)=>{
    let v=value.replace(/[\r\n]+/g,' ').trim()
    while(v.length>1 && doc.getTextWidth(v)>width) v=v.slice(0,-2)+'…'
    return v
  }
  doc.setProperties({title:'Manual de Autoconhecimento — '+s.client_name,subject:'Tarô, numerologia, astrologia e horóscopo',creator:'Tarô Leituras'})
  const drawPage=()=>{
    doc.setFillColor(255,255,255);doc.rect(0,0,W,H,'F')
    celestial(doc,W-13,H-57,31)
    doc.setDrawColor(235,231,222);doc.setLineWidth(.15)
    folkMoon(doc,8,47,5,true);constellation(doc,W-47,27,.8)
    folkSun(doc,W-8,94,5,true)
    doc.setDrawColor(235,231,222);doc.setLineWidth(.16)
    for(let i=0;i<5;i++)star(doc,7+(i%2)*2,130+i*23,1.3)
    doc.setDrawColor(237,233,225);doc.line(10,25,10,H-27)
    doc.setFillColor(...onyx);doc.rect(0,0,W,18,'F')
    doc.setFillColor(...royal);doc.rect(0,0,5,18,'F')
    doc.setFont('times','bold');doc.setFontSize(12);doc.setTextColor(255,252,244)
    doc.text('Tarô Leituras',margin,11)
    doc.setFont('helvetica','normal');doc.setFontSize(9)
    doc.text(dateLabel,W-margin,11,{align:'right'})
    doc.setDrawColor(...gold);doc.setLineWidth(.35);doc.line(margin,21,W-margin,21)
  }
  // Dedicated cover.
  doc.setFillColor(...onyx);doc.rect(0,0,W,H,'F')
  doc.setFillColor(...royal);doc.rect(0,0,5,H,'F');doc.rect(W-5,0,5,H,'F')
  doc.setDrawColor(...gold);doc.setLineWidth(.28);doc.rect(8,8,W-16,H-16);doc.rect(11,11,W-22,H-22)
  for(const x of [17,W-17])for(const y of [17,H-17])star(doc,x,y,3.5)
  celestialPortrait(doc,W)
  if(astro){
    const accent=[[216,161,78],[140,130,83],[137,177,225],[62,124,189]][astro.index%4]
    doc.setDrawColor(accent[0],accent[1],accent[2]);doc.setLineWidth(.7);doc.circle(W/2,78,21)
    doc.setFillColor(18,32,76);doc.circle(W/2,78,20,'F')
    zodiacEmblem(doc,astro.index,W/2,69,7)
    doc.setFont('times','bold');doc.setFontSize(15);doc.setTextColor(238,207,144);doc.text(astro.sun,W/2,83,{align:'center'})
    doc.setFont('helvetica','normal');doc.setFontSize(8);doc.text(astro.element+' / '+astro.modality,W/2,89,{align:'center'})
    for(let i=0;i<astro.index+1;i++){const angle=2*Math.PI*i/(astro.index+1);star(doc,W/2+Math.cos(angle)*25,78+Math.sin(angle)*25,1.8)}
  }
  doc.setDrawColor(...gold);doc.line(19,119,W-19,119)
  doc.setTextColor(226,204,153);doc.setFont('helvetica','normal');doc.setFontSize(11)
  doc.text('T A R Ô   L E I T U R A S',W/2,25,{align:'center'})
  doc.setTextColor(255,255,255);doc.setFont('times','normal');doc.setFontSize(29)
  doc.text('O Universo em Você',W/2,132,{align:'center'})
  doc.setFont('times','bold');doc.setFontSize(31)
  doc.setFontSize(20);doc.text('Manual de Autoconhecimento',W/2,144,{align:'center'})
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(226,204,153)
  doc.text('TARÔ  /  NUMEROLOGIA  /  ASTROLOGIA   /  HORÓSCOPO',W/2,155,{align:'center'})
  doc.setDrawColor(...gold);doc.line(35,162,W-35,162)
  star(doc,W/2,162,2.4)
  doc.setFont('times','bold');doc.setFontSize(24);doc.setTextColor(255,255,255)
  const nameLines=doc.splitTextToSize(s.client_name || 'Consulente',W-48) as string[]
  if(nameLines.length>3)doc.setFontSize(17)
  const coverName=doc.splitTextToSize(s.client_name || 'Consulente',W-48) as string[]
  doc.text(coverName.slice(0,4),W/2,177,{align:'center',lineHeightFactor:1.15})
  const coverY=Math.max(203,179+coverName.slice(0,4).length*9)
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(226,204,153)
  doc.text(dateLabel,W/2,coverY,{align:'center'})
  doc.setFontSize(11);doc.setTextColor(255,250,237)
  doc.text(clip(contactName,maxW-12),W/2,coverY+9,{align:'center'})
  doc.text(clip(contactPhone,maxW-12),W/2,coverY+16,{align:'center'})
  doc.setDrawColor(...gold);doc.setLineWidth(.25);star(doc,W/2,H-42,3);doc.line(70,H-42,W/2-6,H-42);doc.line(W/2+6,H-42,W-70,H-42)
  doc.setFontSize(8);doc.text('DOCUMENTO PESSOAL E CONFIDENCIAL',W/2,H-32,{align:'center'})

  doc.addPage();drawPage()
  const tocPage=doc.getNumberOfPages(),contents:{title:string;page:number;y:number}[]=[]
  doc.addPage();drawPage()
  const flow:PdfFlow={
    y:top,
    ensure(height){if(this.y+height>bottom){doc.addPage();drawPage();this.y=top}},
    heading(value,reserve=10){
      this.ensure(13+reserve)
      doc.setTextColor(...royal);doc.setFont('times','bold');doc.setFontSize(16)
      const lines=doc.splitTextToSize(value,maxW) as string[]
      this.ensure(lines.length*7+reserve+5)
      doc.setTextColor(...royal);doc.setFont('times','bold');doc.setFontSize(16)
      contents.push({title:value,page:doc.getNumberOfPages(),y:this.y})
      for(const row of lines){doc.text(row,margin,this.y);this.y+=7}
      doc.setDrawColor(...gold);doc.setLineWidth(.3);doc.line(margin,this.y-2,W-margin,this.y-2)
      doc.setFillColor(...royal);doc.rect(margin,this.y-2.4,19,.8,'F')
      this.y+=4
    },
    paragraph(value,bold=false,size=10.5){
      const setStyle=()=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);if(bold) doc.setTextColor(...royal); else doc.setTextColor(...ink)}
      setStyle()
      const lines=doc.splitTextToSize(value,maxW) as string[]
      const lh=size*.43
      if(lines.length<=4)this.ensure(lines.length*lh+2)
      for(const row of lines){this.ensure(lh+1);setStyle();doc.text(row,margin,this.y);this.y+=lh}
      this.y+=1.8
    }
  }
  flow.heading('Uma carta para você',24)
  flow.paragraph('Querida pessoa, '+first+',',true,13)
  flow.paragraph('Este livro foi preparado para acompanhar sua reflexão após a consulta. '+(astro?'Seu Sol em '+astro.sun+' convida a explorar '+astro.essence+', enquanto a Lua em '+astro.lunar+' oferece outro olhar sobre suas necessidades emocionais. ':'')+(numbers.life?'Seu Caminho de Vida '+numbers.life+' acrescenta o tema de '+numerologyThemes[numbers.life]+'. ':'')+(numbers.expression?'A Expressão '+numbers.expression+' traz o simbolismo de '+numerologyThemes[numbers.expression]+'. ':'')+' São referências simbólicas, não definições sobre quem você é.')
  if(clean(context?.moment))flow.paragraph('Momento que você escolheu compartilhar: '+clean(context?.moment))
  if(clean(context?.goals))flow.paragraph('Objetivos que deseja explorar: '+clean(context?.goals))
  if(clean(context?.relationships))flow.paragraph('Vínculos e expectativas compartilhados: '+clean(context?.relationships))
  if(clean(context?.values))flow.paragraph('Valores e prioridades: '+clean(context?.values))
  flow.paragraph('Que estas páginas lhe ofereçam espaço para reconhecer suas próprias escolhas, no seu ritmo. Nenhuma interpretação substitui o que você conhece de si.')
  flow.paragraph(contactName,true)
  flow.heading('Seu passaporte de autoconhecimento',30)
  flow.paragraph(s.client_name,true,15)
  flow.paragraph('Nascimento: '+fmtDate(s.client_birth_date))
  if(astro){
    flow.paragraph('Sol: '+astro.sun+' | Lua: '+astro.lunar+' | Vênus: '+astro.venus,true)
    flow.paragraph('Ascendente: '+(astro.asc||'não calculado')+' | Elemento: '+astro.element+' | Modalidade: '+astro.modality,true)
    flow.paragraph('Regente solar: '+astro.ruler+' | Regente do mapa: '+(astro.chartRuler||'não calculado'))
  }else flow.paragraph('Mapa natal indisponível: não foram presumidas posições astrológicas.')
  flow.paragraph('Expressão: '+(numbers.expression||'não calculado')+' | Alma: '+(numbers.soul||'não calculado')+' | Personalidade: '+(numbers.personality||'não calculado')+' | Caminho de Vida: '+(numbers.life||'não calculado'),true)
  flow.heading('01  /  Leitura de tarô')
  if(cards.length){
    flow.paragraph('Cartas reveladas nesta leitura',true)
    const loaded=await Promise.all(cards.map(c=>loadCardImageForPdf(c.imageUrl)))
    const perRow=5,gap=4,cellW=(maxW-gap*(perRow-1))/perRow,cellImgH=37
    for(let i=0;i<cards.length;i+=perRow){
      const row=cards.slice(i,i+perRow)
      doc.setFont('helvetica','normal');doc.setFontSize(8)
      const labels=row.map(c=>doc.splitTextToSize(c.position+'. '+c.name+(c.isReversed?' (invertida)':''),cellW-2) as string[])
      const rowHeight=cellImgH+7+Math.max(...labels.map(l=>l.length))*3.5
      flow.ensure(rowHeight)
      const start=margin+(maxW-(row.length*cellW+(row.length-1)*gap))/2
      row.forEach((c,j)=>{
        const x=start+j*(cellW+gap),img=loaded[i+j]
        doc.setDrawColor(...gold);doc.setLineWidth(.25)
        if(img){
          const h=Math.min(cellImgH,cellW*img.height/img.width),w=h*img.width/img.height
          try{doc.addImage(img.dataUrl,'PNG',x+(cellW-w)/2,flow.y,w,h)}catch{tarotOutline(doc,x+3,flow.y,cellW-6,cellImgH)}
        }else tarotOutline(doc,x+3,flow.y,cellW-6,cellImgH)
        doc.setTextColor(...ink);doc.setFont('helvetica','normal');doc.setFontSize(8)
        labels[j].forEach((line,k)=>doc.text(line,x+cellW/2,flow.y+cellImgH+4+k*3.5,{align:'center'}))
      })
      flow.y+=rowHeight
    }
  }
  for(const raw of reportText.split('\n')){
    const p=raw.trim()
    if(/^Guia de diálogo/i.test(p)||/^•\s*(Telefone|Endereço):/i.test(p))continue
    if(!p || /^[-=]{4,}$/.test(p) || /^LEITURA DE TARÔ — TARÔ LEITURAS$/.test(p) || /^(Relatório profissional de atendimento|Documento gerado pela plataforma Tarô Leituras)$/.test(p))continue
    if(p==='DADOS DO ATENDIMENTO'){flow.heading('Dados do atendimento',13);continue}
    if(/^Posição\s+\d+/i.test(p)){flow.ensure(22);flow.paragraph(p,true,11.5);continue}
    flow.paragraph(p,/^LEITURA INTERROMPIDA/i.test(p),p.startsWith('Guia de diálogo')?9:10.5)
  }
  const numerology=numerologySection(s)
  if(numerology.length){
    flow.y+=4
    flow.heading('02  /  Numerologia personalizada',23)
    for(const p of numerology.slice(1)){
      if(!p.trim())continue
      const number=p.match(/^(Número[^:]+):\s*(\d+)\s*—\s*(.+)$/)
      if(number){
        flow.ensure(34)
        const y=flow.y
        doc.setFillColor(246,247,252);doc.roundedRect(margin,y-4,maxW,13,1.5,1.5,'F')
        doc.setFillColor(...royal);doc.roundedRect(margin,y-4,16,13,1.5,1.5,'F')
        doc.setDrawColor(...gold);doc.setLineWidth(.25);doc.roundedRect(margin+.6,y-3.4,14.8,11.8,1,1)
        doc.setFont('times','bold');doc.setFontSize(20);doc.setTextColor(241,216,160);doc.text(number[2],margin+8,y+5,{align:'center'})
        doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(...royal);doc.text(number[1],margin+21,y)
        doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.setTextColor(...ink)
        const lines=doc.splitTextToSize(number[3],maxW-21) as string[]
        lines.forEach((line,i)=>doc.text(line,margin+21,y+4.5+i*4))
        flow.y+=Math.max(16,8+lines.length*4)
      }else if(/^Passo [123] —/.test(p)){
        flow.paragraph(p,true,9)
        if(p.startsWith('Passo 3')){
          const result=p.match(/Resultado: (\d+)/)
          if(result){flow.ensure(13);const y=flow.y;doc.setFillColor(246,247,252);doc.roundedRect(margin,y-3,maxW,10,1,1,'F');doc.setTextColor(...royal);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('SOMA  >  REDUÇÃO  >  RESULTADO',margin+4,y+3);doc.setFillColor(...royal);doc.roundedRect(W-margin-19,y-3,19,10,1,1,'F');doc.setTextColor(241,216,160);doc.setFont('times','bold');doc.setFontSize(15);doc.text(result[1],W-margin-9.5,y+4,{align:'center'});flow.y+=12}
        }
      }else if(p.startsWith('Para refletir:')){
        flow.paragraph(p,false,10);flow.y+=2
      }else flow.paragraph(p,/ — (Consulente|Segunda pessoa|Pessoa de interesse)$/.test(p)||p.startsWith('Chave pitagórica:'),p.startsWith('Chave pitagórica:')?9:10.5)
    }
  }
  advancedNumbers(s,flow)
  flow.y+=4
  appendNatalPdf(doc,s,flow)

  flow.y+=4;flow.heading('Síntese: o universo em você',25)
  const cardThemes=cards.map(c=>c.name+(c.isReversed?' (invertida)':'')).join(', ')
  flow.paragraph(first+', '+(cardThemes?'as cartas registradas foram '+cardThemes+'. ':'')+(astro?'No mapa natal, '+astro.sun+' no Sol e '+astro.lunar+' na Lua oferecem temas de '+astro.essence+' e '+astro.lunarTheme+'. ':'')+(numbers.life?'O Caminho de Vida '+numbers.life+' acrescenta '+numerologyThemes[numbers.life]+'. ':'')+' Procure um ponto de encontro entre esses símbolos e aquilo que de fato viveu. Que escolha concreta representa seus valores neste momento?')
  if(clean(context?.summary)){flow.heading('Memórias da sua consulta',20);flow.paragraph(clean(context?.summary))}
  flow.heading('Sua jornada de 30 dias',23)
  flow.paragraph('Um convite diário à reflexão, sem obrigações. Escreva apenas o que desejar. Se um tema não fizer sentido, escolha outro.')
  journalPrompts.forEach((prompt,i)=>{
    flow.ensure(32)
    flow.paragraph('Dia '+String(i+1).padStart(2,'0')+' — '+prompt,true,10.5)
    doc.setDrawColor(214,211,202);doc.setLineWidth(.18)
    for(let j=0;j<3;j++){doc.line(margin,flow.y+3,W-margin,flow.y+3);flow.y+=6}
    flow.y+=3
  })
  flow.heading('Mensagem de encerramento',23)
  flow.paragraph(clean(context?.message)||first+', que você possa revisitar estas páginas com liberdade, curiosidade e respeito à sua própria história. O que importa é aquilo que faz sentido em sua experiência, não o que um símbolo determina.')
  flow.paragraph(contactName,true)
  if(contactPhones.length||contactEmail||professional.bio||professional.photo){
    flow.heading('Conheça seu tarólogo',35)
    if(professional.photo&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(professional.photo)&&professional.photo.length<=160000){
      try{const props=doc.getImageProperties(professional.photo);const scale=30/Math.max(props.width,props.height);flow.ensure(37);doc.addImage(professional.photo,'JPEG',margin,flow.y,props.width*scale,props.height*scale);flow.y+=34}catch{/* invalid picture does not interrupt the report */}
    }
    flow.paragraph(contactName,true,14)
    contactPhones.forEach((phone,i)=>flow.paragraph('Telefone '+(i+1)+': '+phone))
    if(contactEmail)flow.paragraph('E-mail profissional: '+contactEmail)
    if(professional.bio)flow.paragraph(professional.bio.slice(0,1200))
  }
  flow.heading('Referências e metodologia',23)
  flow.paragraph('Astronomy Engine v2.1.19 (MIT): posições astronômicas; zodíaco tropical, casas iguais e aspectos descritos na seção de mapa. Numerologia pitagórica: convenções e fórmulas explicitadas nesta edição. Tarô: leitura simbólica das cartas registradas.')
  flow.paragraph('Leituras complementares e referências editoriais: Saffi Crawford e Geraldine Sullivan, The Power of Birthdays, Stars & Numbers; Astrodienst, Astrowiki. O texto e a arte desta edição são originais e não reproduzem essas obras.')
  flow.paragraph('Astrologia, tarô e numerologia não são métodos científicos de avaliação ou previsão. Este livro não substitui orientação profissional.')
  doc.addPage()
  doc.setFillColor(...onyx);doc.rect(0,0,W,H,'F');doc.setDrawColor(...gold);doc.rect(10,10,W-20,H-20)
  celestial(doc,W/2,93,40,true)
  doc.setTextColor(255,255,255);doc.setFont('times','bold');doc.setFontSize(23)
  doc.text('O Universo em Você',W/2,160,{align:'center'})
  doc.setFont('times','normal');doc.setFontSize(14);doc.text('Sua história continua a ser escrita por você.',W/2,178,{align:'center'})
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text('Tarô Leituras',W/2,216,{align:'center'})
  const total=doc.getNumberOfPages()
  doc.setPage(tocPage)
  doc.setFont('times','bold');doc.setFontSize(24);doc.setTextColor(...royal);doc.text('Índice da sua jornada',margin,36)
  doc.setDrawColor(...gold);doc.line(margin,41,W-margin,41)
  let ty=49
  for(const item of contents){
    const col=ty>250?1:0
    if(col)break
    doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(...ink)
    doc.text(clip(item.title,maxW-15),margin,ty)
    doc.text(String(item.page),W-margin,ty,{align:'right'})
    doc.link(margin,ty-4,maxW,6,{pageNumber:item.page,top:item.y})
    ty+=7
  }

  for(let i=1;i<=total;i++){
    doc.setPage(i)
    const cover=i===1||i===total
    doc.setDrawColor(...gold);doc.setLineWidth(.25);doc.line(margin,H-23,W-margin,H-23)
    if(cover) doc.setTextColor(226,204,153); else doc.setTextColor(...ink);doc.setFont('helvetica','normal');doc.setFontSize(8)
    doc.text(clip(contactName, maxW-38),margin,H-17)
    doc.text(clip(contactPhone,maxW-38),margin,H-12)
    doc.text(dateLabel,W-margin,H-17,{align:'right'})
    doc.text(String(i).padStart(2,'0')+' / '+String(total).padStart(2,'0'),W-margin,H-12,{align:'right'})
  }
  const date=new Date(s.started_at).toISOString().slice(0,10)
  const person=(s.client_name||'leitura').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
  doc.save('leitura-taro-'+date+'-'+person+'.pdf')
}
