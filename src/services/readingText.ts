import type { CardRow, ReadingPosition, SessionRow, Sex } from '../types'

/**
 * Gerador de texto do teleprompter, personalizado por nome e gênero,
 * seguindo um modelo de narração profissional para leituras de Tarô.
 *
 * Se a carta tiver `script_text` cadastrado, ele tem prioridade e aceita os
 * marcadores: {{nome}}, {{nome2}}, {{interesse}}, além de blocos de gênero
 * [[texto masculino|texto feminino]] resolvidos pelo sexo do consulente.
 */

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

export function openingText(s: SessionRow, opening: string): string {
  const nome = firstName(s.client_name)
  const g = (m: string, f: string) => genderWord(s.client_sex, m, f)
  const alvo = s.second_person_name
    ? ` Também vou olhar com atenção a energia de ${firstName(s.second_person_name)}, que você trouxe para esta leitura.`
    : ''
  return [
    opening || 'Vamos abrir a sua leitura.',
    `${nome}, ao abrir o tarô e me conectar com a sua energia, já sinto o campo se organizando ao seu redor. Você é ${g('um homem', 'uma mulher')} de energia forte, e as cartas vão falar diretamente com o seu momento.${alvo}`,
    'Respire fundo comigo. A cada carta revelada, eu vou te mostrando o que o tarô traz de mais importante para você agora.',
  ].join('\n\n')
}

export function cardNarration(
  s: SessionRow,
  card: CardRow,
  isReversed: boolean,
  position: ReadingPosition | null,
): string {
  const nome = firstName(s.client_name)
  const g = (m: string, f: string) => genderWord(s.client_sex, m, f)

  if (card.script_text?.trim()) {
    const body = applyTemplate(card.script_text, s)
    const head = position ? `Posição ${position.index} — ${position.name}: **${card.name}**${isReversed ? ' (invertida)' : ''}.` : `**${card.name}**${isReversed ? ' (invertida)' : ''}.`
    return `${head}\n\n${body}`
  }

  const main = isReversed ? card.shadow_long : card.light_long
  const short = isReversed ? card.shadow_short : card.light_short
  const posLine = position
    ? `Na posição ${position.index} — ${position.name} (${position.description.toLowerCase()}) — revelou-se **${card.name}**${isReversed ? ', invertida' : ''}.`
    : `Revelou-se **${card.name}**${isReversed ? ', invertida' : ''}.`

  const loveTarget = s.second_person_name
    ? `No amor, olhando para você e ${firstName(s.second_person_name)}, ${card.area_love.replace(card.name + ':', '').trim()}`
    : `No amor, ${card.area_love.replace(card.name + ':', '').trim()}`

  return [
    posLine,
    `${nome}, esta carta fala de ${short}. ${main}`,
    `Vejo que você é ${g('um homem', 'uma mulher')} que sente isso de forma muito concreta neste momento. ${isReversed
      ? 'Como a carta veio invertida, o tarô pede atenção redobrada: essa energia está em sombra e precisa ser trabalhada com consciência.'
      : 'A carta veio em luz, e isso mostra que essa energia está a seu favor.'}`,
    loveTarget,
    `No trabalho e no dinheiro: ${card.area_career.replace(card.name + ':', '').trim()}`,
    `Espiritualmente: ${card.area_spiritual.replace(card.name + ':', '').trim()}`,
  ].join('\n\n')
}

export function closingText(s: SessionRow): string {
  const nome = firstName(s.client_name)
  const g = (m: string, f: string) => genderWord(s.client_sex, m, f)
  return [
    `${nome}, encerrando a sua leitura: o tarô mostrou o retrato fiel do seu momento. Você é ${g('um homem forte e protegido', 'uma mulher forte e protegida')} espiritualmente, e as cartas apontaram tanto os caminhos abertos quanto os pontos que pedem cuidado.`,
    'Guarde o que foi dito, observe os sinais que vão se repetir nos próximos dias, e lembre-se: proteja sua energia, seus planos e sua paz.',
    'Gratidão por confiar no meu trabalho. Axé e luz no seu caminho. 🙏',
  ].join('\n\n')
}
