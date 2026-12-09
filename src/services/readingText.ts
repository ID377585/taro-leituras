import type { CardRow, ReadingPosition, SessionRow, Sex } from '../types'

/** Utilitários de texto. O roteiro automático usa somente interpretação simbólica e perguntas abertas. */

const firstName = (full: string) => (full || '').trim().split(/\s+/)[0] || ''

export function genderWord(sex: Sex, masc: string, fem: string) {
  return sex === 'masculino' ? masc : fem
}

export function applyTemplate(template: string, s: SessionRow): string {
  const nome = firstName(s.client_name)
  const nome2 = firstName(s.second_person_name)
  const interesse = s.interest_names?.length ? s.interest_names.join(', ') : nome2
  let out = template
    .replaceAll('{{nome}}', nome || 'você')
    .replaceAll('{{nome2}}', nome2 || 'essa pessoa')
    .replaceAll('{{interesse}}', interesse || 'essa pessoa')
  // blocos de gênero [[masc|fem]]
  out = out.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, (_m: string, masc: string, fem: string) =>
    s.client_sex === 'masculino' ? masc : fem)
  return out
}


// A duração é um orçamento de diálogo, não uma promessa de tempo de leitura.
export function consultationBudget(cardCount = 1, duration = 50) {
  const minutes = Number.isFinite(duration) ? Math.min(60, Math.max(40, duration)) : 50
  const count = Number.isFinite(cardCount) ? Math.max(1, Math.floor(cardCount)) : 1
  return { minutes, count, opening: minutes * 0.2, perCard: minutes * 0.74 / count, closing: minutes * 0.06 }
}

const zodiac = [
  ['Capricórnio', 'disciplina e prioridades', 19],
  ['Aquário', 'autonomia e novas perspectivas', 18],
  ['Peixes', 'imaginação e sensibilidade', 20],
  ['Áries', 'iniciativa e coragem', 19],
  ['Touro', 'estabilidade e limites', 20],
  ['Gêmeos', 'diálogo e curiosidade', 20],
  ['Câncer', 'acolhimento e pertencimento', 22],
  ['Leão', 'expressão e confiança', 22],
  ['Virgem', 'organização e cuidado', 22],
  ['Libra', 'equilíbrio e reciprocidade', 22],
  ['Escorpião', 'transformação e intensidade', 21],
  ['Sagitário', 'liberdade e aprendizado', 21],
] as const

export function zodiacTheme(date: string | null | undefined) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const parsed = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null
  const [, month, day] = date.split('-').map(Number)
  const sign = zodiac[(day <= zodiac[month - 1][2] ? month - 1 : month) % 12]
  return { name: sign[0], theme: sign[1] }
}

export const reflectionTopics = [
  ['Acolhimento', 'O que você gostaria de compreender melhor nesta consulta?'],
  ['Determinação', 'Qual objetivo está ao seu alcance agora, e qual depende de circunstâncias externas?'],
  ['Autoconhecimento', 'Que qualidade sua ajuda a enfrentar mudanças?'],
  ['Temperamento', 'Em quais situações você prefere agir, e em quais prefere esperar?'],
  ['Prosperidade', 'Que conquista ou habilidade você gostaria de desenvolver?'],
  ['Barreiras', 'Quais obstáculos concretos podem ser enfrentados por etapas?'],
  ['Amizades', 'Que atitudes observáveis ajudam você a reconhecer uma amizade respeitosa?'],
  ['Sentimentos', 'Como você descreveria o que está sentindo, com suas próprias palavras?'],
  ['Vida amorosa', 'O que significa um relacionamento saudável para você?'],
  ['Necessidades afetivas', 'Quais necessidades você gostaria de comunicar de forma clara?'],
  ['Vínculos', 'Que experiências compartilhadas são relevantes para a sua pergunta?'],
  ['Saudade', 'Como você distingue lembranças do que está acontecendo no presente?'],
  ['Reconciliação', 'Que mudanças mútuas e consentidas seriam necessárias para uma eventual reaproximação?'],
  ['Escolhas afetivas', 'Que critérios ajudam você a escolher sem abandonar seus limites?'],
  ['Expectativas', 'Quais expectativas podem ser conversadas diretamente, sem presumir a intenção de ninguém?'],
  ['Conflitos', 'Que diferença existe entre o que você observou e o que ainda não sabe?'],
  ['Espiritualidade', 'Se a fé faz parte da sua vida, quais práticas lhe trazem conforto sem substituir outras formas de cuidado?'],
  ['Bem-estar', 'Que apoio e hábitos de autocuidado você gostaria de buscar?'],
  ['Passado', 'Que aprendizado do passado pode orientar uma decisão presente?'],
  ['Finanças', 'Qual ação prática pode ajudar você a organizar suas prioridades financeiras?'],
  ['Família', 'Quais limites e formas de diálogo seriam úteis nos vínculos familiares?'],
  ['Proteção e autonomia', 'Como você pode proteger sua privacidade e respeitar a autonomia de outras pessoas?'],
  ['Perspectivas', 'Que possibilidades você consegue considerar sem tratá-las como certezas?'],
  ['Decisões', 'Qual passo pequeno e reversível faz sentido para você?'],
  ['Reciprocidade', 'Como reconhecer disponibilidade mútua e respeitar uma eventual resposta negativa?'],
  ['Síntese', 'Que reflexão desta consulta você deseja levar consigo?'],
] as const

export type ScriptConfig = {
  opening_style: 'standard' | 'acolhedor'
  card_style: 'standard' | 'dialogo'
  closing_style: 'standard' | 'pratico'
  theme_order: 'standard' | 'afetivo' | 'familia' | 'pratico'
  zodiac_enabled: boolean
}
export const defaultScriptConfig: ScriptConfig = {
  opening_style: 'standard', card_style: 'standard', closing_style: 'standard',
  theme_order: 'standard', zodiac_enabled: true,
}
export function normalizeScriptConfig(input: unknown): ScriptConfig {
  const v = input && typeof input === 'object' ? input as Partial<ScriptConfig> : {}
  return {
    opening_style: v.opening_style === 'acolhedor' ? 'acolhedor' : 'standard',
    card_style: v.card_style === 'dialogo' ? 'dialogo' : 'standard',
    closing_style: v.closing_style === 'pratico' ? 'pratico' : 'standard',
    theme_order: v.theme_order === 'afetivo' || v.theme_order === 'familia' || v.theme_order === 'pratico' ? v.theme_order : 'standard',
    zodiac_enabled: v.zodiac_enabled !== false,
  }
}

const themePriority = {
  standard: [],
  afetivo: ['Vida amorosa', 'Necessidades afetivas', 'Vínculos', 'Reconciliação', 'Reciprocidade'],
  familia: ['Família', 'Vínculos', 'Conflitos', 'Amizades', 'Proteção e autonomia'],
  pratico: ['Determinação', 'Barreiras', 'Prosperidade', 'Finanças', 'Decisões'],
} as const

export function orderedTopics(config: ScriptConfig = defaultScriptConfig) {
  const priority: readonly string[] = themePriority[normalizeScriptConfig(config).theme_order]
  return [...reflectionTopics].sort((a,b) => {
    const rank = (label: string) => { const i = priority.indexOf(label); return i < 0 ? priority.length : i }
    return rank(a[0]) - rank(b[0])
  })
}

// Particionamento estável: todos os temas aparecem uma vez numa tiragem completa.
export function topicsForPosition(index: number, cardCount: number, config: ScriptConfig = defaultScriptConfig) {
  const { count } = consultationBudget(cardCount)
  const i = Math.min(count, Math.max(1, Math.floor(index) || 1)) - 1
  const topics = orderedTopics(config)
  return topics.slice(Math.floor(i * topics.length / count), Math.floor((i + 1) * topics.length / count))
}

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const majorThemes: Record<string, string> = {
  'louco': 'novos começos e liberdade', 'mago': 'iniciativa e recursos pessoais',
  'sacerdotisa': 'intuição e pausa', 'papisa': 'intuição e pausa',
  'imperatriz': 'criatividade e cuidado', 'imperador': 'estrutura e limites',
  'hierofante': 'valores e aprendizado', 'papa': 'valores e aprendizado',
  'enamorados': 'escolhas e reciprocidade', 'amantes': 'escolhas e reciprocidade',
  'carro': 'direção e iniciativa', 'forca': 'coragem e autocontrole',
  'eremita': 'introspecção e tempo', 'roda da fortuna': 'mudança e adaptação',
  'justica': 'equilíbrio e responsabilidade', 'enforcado': 'pausa e novas perspectivas',
  'pendurado': 'pausa e novas perspectivas', 'morte': 'fim de ciclos e transformação simbólica',
  'temperanca': 'moderação e equilíbrio', 'diabo': 'apegos e autonomia',
  'torre': 'mudanças e reconstrução', 'estrela': 'esperança e renovação',
  'lua': 'incerteza e imaginação', 'sol': 'clareza e vitalidade',
  'julgamento': 'reavaliação e aprendizado', 'mundo': 'integração e conclusão',
}
const suitThemes: Record<string, string> = {
  copas: 'emoções e relações', cups: 'emoções e relações',
  ouros: 'recursos e estabilidade', pentacles: 'recursos e estabilidade',
  paus: 'iniciativa e criatividade', wands: 'iniciativa e criatividade',
  espadas: 'comunicação e discernimento', swords: 'comunicação e discernimento',
}
const rankThemes: Record<number, string> = {
  1: 'começos', 2: 'equilíbrio e alternativas', 3: 'desenvolvimento',
  4: 'estrutura', 5: 'desafios', 6: 'ajustes e reciprocidade',
  7: 'avaliação', 8: 'esforço e movimento', 9: 'maturação', 10: 'conclusão de ciclos',
  11: 'curiosidade e aprendizado', 12: 'movimento e iniciativa',
  13: 'cuidado e discernimento', 14: 'responsabilidade e liderança',
}

export function symbolicTheme(card: CardRow, reversed: boolean): string {
  const name = normalize(card.name).replace(/^(o|a|os|as) /, '').trim()
  const suit = normalize(card.suit || '')
  const theme = card.arcana === 'maior'
    ? majorThemes[name] || 'autoconhecimento e escolhas'
    : [suitThemes[suit] || 'experiências e escolhas', rankThemes[card.number ?? 0]].filter(Boolean).join('; ')
  return reversed ? theme + ' — com atenção a possíveis tensões, limites e alternativas' : theme
}

export function openingText(s: SessionRow, _opening: string, cardCount = 1, duration = 50, config: ScriptConfig = defaultScriptConfig): string {
  const name = firstName(s.client_name) || 'você'
  const sign = config.zodiac_enabled ? zodiacTheme(s.client_birth_date) : null
  const budget = consultationBudget(cardCount, duration)
  return [
    'Esta consulta utiliza o tarô como linguagem simbólica e exercício de reflexão. Não determina fatos, diagnósticos, sentimentos de terceiros nem resultados futuros. Você pode discordar, pular perguntas ou interromper a leitura.',
    config.opening_style === 'acolhedor' ? name + ', seja bem-vindo a este espaço de reflexão. Podemos conversar com calma, respeitando seu ritmo e o que você se sente à vontade para compartilhar.' : name + ', vamos explorar a questão que você trouxe, no seu ritmo. Sua história e o que você conhece da sua própria vida são mais importantes do que qualquer interpretação.',
    sign ? 'Na tradição astrológica, ' + sign.name + ' está associado a ' + sign.theme + '. Se essa referência fizer sentido para você, podemos refletir sobre ela; não é uma descrição comprovada da sua personalidade.' : 'Podemos começar conversando sobre suas prioridades e valores, sem presumir características pessoais.',
    'Guia de diálogo (não é texto para ler): reserve aproximadamente ' + Math.round(budget.opening) + ' minutos para acolhimento e contexto. Pergunte quais assuntos a pessoa deseja abordar e quais prefere deixar de fora.',
  ].join('\n\n')
}

// Admin pode selecionar uma pergunta revisada; texto livre não entra no roteiro automático.
export function approvedReflection(extra: CardRow['extra'] | null | undefined) {
  const key = extra?.reflection_topic
  return reflectionTopics.find(([label]) => label === key) ?? null
}

export function cardNarration(
  s: SessionRow,
  card: CardRow,
  isReversed: boolean,
  position: ReadingPosition | null,
  cardCount = 1,
  duration = 50,
  config: ScriptConfig = defaultScriptConfig,
): string {
  const head = (position ? 'Posição ' + position.index + ' — ' + position.name + ': ' : '') + '**' + card.name + '**' + (isReversed ? ' (invertida)' : '') + '.'
  const theme = symbolicTheme(card, isReversed)
  const budget = consultationBudget(cardCount, duration)
  const questions = topicsForPosition(position?.index ?? 1, budget.count, config)
  const additional = approvedReflection(card.extra)
  const optionalQuestion = additional && !questions.some(([label]) => label === additional[0]) ? [additional] : []
  // Não inferir estados mentais de terceiros a partir de nomes, datas ou cartas.
  const namedContext = Boolean(s.second_person_name || s.interest_names?.length)
  return [
    head,
    config.card_style === 'dialogo' ? 'Esta carta pode servir como símbolo de ' + theme + '. Qual associação você faz com essa imagem? O que faz sentido na sua experiência?' : 'Como símbolo, esta carta convida a refletir sobre ' + theme + '. O que, se houver algo, você reconhece nessa imagem ou nessa ideia?',
    namedContext ? 'Quando falarmos dos vínculos que você mencionou, vamos considerar apenas suas experiências relatadas e respeitar o que não sabemos sobre outras pessoas.' : 'Podemos relacionar esse símbolo à sua pergunta, se você desejar.',
    ...questions.map(([label, question]) => label + ' — ' + question),
    ...optionalQuestion.map(([label, question]) => 'Reflexão complementar (opcional) — ' + label + ': ' + question),
    'Guia de diálogo: aproximadamente ' + budget.perCard.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' min nesta posição. Escute a resposta, peça exemplos concretos quando apropriado e deixe a pessoa decidir se quer aprofundar ou seguir.',
  ].join('\n\n')
}

export function closingText(s: SessionRow, config: ScriptConfig = defaultScriptConfig): string {
  const name = firstName(s.client_name) || 'você'
  return [
    config.closing_style === 'pratico' ? name + ', que ideia útil você gostaria de levar consigo? Se desejar, escolha um pequeno passo que esteja sob seu controle e que respeite seus limites.' : name + ', chegamos à síntese da leitura. Quais ideias você considera úteis e quais não fazem sentido para a sua experiência?',
    'As cartas são um recurso simbólico. Você não precisa tomar decisões agora, pagar por intervenções ou agir por medo. Em relacionamentos, respeite o consentimento e a autonomia de todas as pessoas envolvidas.',
    'Se houver questões de saúde, jurídicas ou financeiras, busque orientação qualificada. Obrigado pela confiança. Desejo paz e clareza no seu caminho.',
  ].join('\n\n')
}


/** Private card reference for the live teleprompter, not an automatic prediction or a report.
 * Preserve catalog content, including both orientations, without injecting library questions. */
export function cardTeleprompterText(s:SessionRow,card:CardRow,isReversed:boolean):string {
  const name=firstName(s.client_name)
  const title='**'+(name?name+', ':'')+'a carta que temos agora é a carta '+card.name+' ('+(card.arcana==='maior'?'Arcano Maior':'Arcano Menor')+')**'
  const positive:[string,string][]=[['O lado positivo desta carta é que ela indica: ',card.light_short],['',card.light_long]]
  const challenging:[string,string][]=[['O lado desafiador desta carta é que esta carta indica ',card.shadow_short],['',card.shadow_long]]
  const sections=isReversed?[...challenging,...positive]:[...positive,...challenging]
  const parts=[title]
  if(isReversed)parts.push('Orientação: invertida.')
  for(const [prefix,value] of sections){
    if(typeof value==='string'&&value.trim())parts.push(prefix+applyTemplate(value.trim(),s))
  }
  const other:[string,string][]=[['Na Carreira',card.area_career],['No Amor',card.area_love],['Na Espiritualidade',card.area_spiritual],['Texto de apoio',card.script_text]]
  for(const [label,value] of other){
    if(typeof value==='string'&&value.trim())parts.push('**'+label+'**\n'+applyTemplate(value.trim(),s))
  }
  return parts.join('\n\n')
}


/** Private summary of declared session data for the professional's teleprompter. */
export function teleprompterClientSummary(s:SessionRow):string {
  const birth=(value:string|null|undefined)=>{
    const sign=zodiacTheme(value)
    if(!sign||!value)return 'Não informado'
    const [year,month,day]=value.split('-')
    return day+'/'+month+'/'+year
  }
  const parts=['**Consulente principal**','**Nome:** '+(s.client_name?.trim()||'Não informado')+'\n**Data de nascimento:** '+birth(s.client_birth_date)+'\n**Signo:** '+(zodiacTheme(s.client_birth_date)?.name||'Não informado')]
  const second=s.second_person_name?.trim()
  if(second)parts.push('**Pessoa de interesse**','**Nome:** '+second+'\n**Data de nascimento:** '+birth(s.second_person_birth_date)+'\n**Signo:** '+(zodiacTheme(s.second_person_birth_date)?.name||'Não informado'))
  const interests=(s.interest_names??[]).filter(name=>typeof name==='string'&&name.trim()).map(name=>name.trim())
  if(interests.length)parts.push('**Demais pessoas de interesse**',interests.join('\n'))
  return parts.join('\n\n')
}
