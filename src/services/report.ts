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

function reduceNumerology(n: number): number {
  while (n > 9 && ![11, 22, 33].includes(n)) {
    n = String(n).split('').reduce((sum, digit) => sum + Number(digit), 0)
  }
  return n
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
    const sum = (value: string) => [...value].reduce((total, letter) => total + (letter.charCodeAt(0) - 65) % 9 + 1, 0)
    const describe = (label: string, value: number) => {
      const number = reduceNumerology(value)
      return number ? `${label}: ${number} — temas simbólicos de ${numerologyThemes[number]}.` : `${label}: não calculável com o nome informado.`
    }
    lines.push(`${name} — ${person.role}`)
    lines.push(describe('Número de Expressão', sum(letters)))
    lines.push(describe('Número da Alma', sum(letters.replace(/[^AEIOU]/g, ''))))
    lines.push(describe('Número da Personalidade', sum(letters.replace(/[AEIOU]/g, ''))))
    const birth = person.birth?.slice(0, 10)
    if (birth && /^\d{4}-\d{2}-\d{2}$/.test(birth)) {
      const parsed = new Date(birth + 'T00:00:00Z')
      if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === birth && birth <= new Date().toISOString().slice(0, 10)) {
        lines.push(describe('Número do Caminho de Vida', [...birth.replace(/-/g, '')].reduce((total, digit) => total + Number(digit), 0)))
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

export async function exportReportPdf(s: SessionRow, reportText: string, cards: ReportCard[] = []) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 18
  const maxW = pageW - margin * 2

  // Cabeçalho com identidade
  doc.setFillColor(23, 120, 108)
  doc.rect(0, 0, pageW, 26, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('times', 'bold')
  doc.setFontSize(16)
  doc.text('Tarô Leituras', margin, 11)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(252, 245, 208)
  doc.text('+20 anos iluminando caminhos  •  Tarô do Amor  •  São Paulo & Online', margin, 18)

  let y = 36

  // ---------- grade com as imagens das cartas reveladas ----------
  if (cards.length) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(23, 120, 108)
    doc.text('CARTAS REVELADAS NESTA LEITURA', margin, y)
    y += 7

    const cellW = 30
    const cellImgH = 34
    const cellH = cellImgH + 12
    const gap = 6
    const perRow = Math.max(1, Math.floor((maxW + gap) / (cellW + gap)))

    // busca todas as imagens em paralelo antes de desenhar
    const loaded = await Promise.all(cards.map(c => loadCardImageForPdf(c.imageUrl)))

    let col = 0
    for (let i = 0; i < cards.length; i += 1) {
      if (col === 0 && y + cellH > pageH - 18) { doc.addPage(); y = 20 }
      const x = margin + col * (cellW + gap)
      const img = loaded[i]
      const card = cards[i]

      if (img) {
        const ratio = img.width / img.height
        let w = cellW
        let h = w / ratio
        if (h > cellImgH) { h = cellImgH; w = h * ratio }
        const ox = x + (cellW - w) / 2
        try { doc.addImage(img.dataUrl, 'PNG', ox, y, w, h) } catch { /* segue sem a imagem, mostra só o texto */ }
      } else {
        doc.setDrawColor(220, 210, 170)
        doc.rect(x, y, cellW, cellImgH)
      }

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.2)
      doc.setTextColor(29, 43, 42)
      const label = doc.splitTextToSize(
        `${card.position}. ${card.name}${card.isReversed ? ' (invertida)' : ''}`,
        cellW + 2,
      ) as string[]
      let ly = y + cellImgH + 3.4
      for (const ln of label.slice(0, 2)) {
        doc.text(ln, x + cellW / 2, ly, { align: 'center' })
        ly += 3.1
      }

      col += 1
      if (col >= perRow) { col = 0; y += cellH + 4 }
    }
    if (col !== 0) y += cellH + 4
    y += 3
    doc.setDrawColor(230, 224, 200)
    doc.line(margin, y, pageW - margin, y)
    y += 7
  }

  doc.setTextColor(29, 43, 42)
  doc.setFontSize(10.5)
  const lineH = 5.2
  const paragraphs = reportText.split('\n')
  for (const p of paragraphs) {
    const chunk = doc.splitTextToSize(p || ' ', maxW) as string[]
    for (const ln of chunk) {
      if (y > pageH - 18) {
        doc.addPage()
        y = 20
      }
      doc.text(ln, margin, y)
      y += lineH
    }
  }


  const numerology = numerologySection(s)
  if (numerology.length) {
    doc.addPage()
    y = 20
    for (const [index, paragraph] of numerology.entries()) {
      const heading = index === 0
      doc.setFont('helvetica', heading ? 'bold' : 'normal')
      doc.setFontSize(heading ? 14 : 10.5)
      if (heading) doc.setTextColor(23, 120, 108)
      else doc.setTextColor(29, 43, 42)
      const chunk = doc.splitTextToSize(paragraph || ' ', maxW) as string[]
      for (const line of chunk) {
        if (y > pageH - 18) { doc.addPage(); y = 20 }
        doc.text(line, margin, y)
        y += heading ? 8 : lineH
      }
    }
  }

  const { appendNatalPdf } = await import('./natalPdf')
  appendNatalPdf(doc,s)

  const date = new Date(s.started_at).toISOString().slice(0, 10)
  const person = (s.client_name || 'leitura').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  doc.save(`leitura-taro-${date}-${person}.pdf`)
}
