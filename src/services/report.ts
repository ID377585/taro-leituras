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

export interface ReportProfessional {
  name?: string
  phone?: string
}

export interface PdfFlow {
  y: number
  ensure: (height: number) => void
  heading: (text: string, reserve?: number) => void
  paragraph: (text: string, bold?: boolean, size?: number) => void
}

const ink = [38, 49, 44] as const
const green = [24, 61, 53] as const
const gold = [166, 135, 76] as const

// Native vector artwork: no external requests or image assets.
function celestial(doc: jsPDF, cx: number, cy: number, r: number, cover = false) {
  if(cover) doc.setDrawColor(198,171,109); else doc.setDrawColor(232,224,208)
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

export async function exportReportPdf(s: SessionRow, reportText: string, cards: ReportCard[] = [], professional: ReportProfessional = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  const margin = 18, maxW = W-2*margin, top=29, bottom=H-27
  const dateLabel=fmtDate(s.started_at)
  const contactName=professional.name?.trim() || 'Tarólogo não informado'
  const contactPhone=professional.phone?.trim() || 'Contato não informado'
  const clip=(value:string,width:number)=>{
    let v=value.replace(/[\r\n]+/g,' ').trim()
    while(v.length>1 && doc.getTextWidth(v)>width) v=v.slice(0,-2)+'…'
    return v
  }
  doc.setProperties({title:'Leitura de Tarô — '+s.client_name,subject:'Tarô, numerologia e mapa astral',creator:'Tarô Leituras'})
  const drawPage=()=>{
    doc.setFillColor(252,249,243);doc.rect(0,0,W,H,'F')
    celestial(doc,W-21,H-48,31)
    doc.setDrawColor(232,224,208)
    tarotOutline(doc,7,33,18,30)
    doc.setFillColor(...green);doc.rect(0,0,W,18,'F')
    doc.setFont('times','bold');doc.setFontSize(12);doc.setTextColor(255,252,244)
    doc.text('Tarô Leituras',margin,11)
    doc.setFont('helvetica','normal');doc.setFontSize(9)
    doc.text(dateLabel,W-margin,11,{align:'right'})
    doc.setDrawColor(...gold);doc.setLineWidth(.35);doc.line(margin,21,W-margin,21)
  }
  // Dedicated cover.
  doc.setFillColor(...green);doc.rect(0,0,W,H,'F')
  doc.setDrawColor(...gold);doc.setLineWidth(.35);doc.rect(8,8,W-16,H-16);doc.rect(11,11,W-22,H-22)
  celestial(doc,W/2,72,37,true)
  doc.setTextColor(226,204,153);doc.setFont('helvetica','normal');doc.setFontSize(11)
  doc.text('T A R Ô   L E I T U R A S',W/2,25,{align:'center'})
  doc.setTextColor(255,250,237);doc.setFont('times','normal');doc.setFontSize(32)
  doc.text('Sua leitura de tarô',W/2,127,{align:'center'})
  doc.setFontSize(13);doc.setTextColor(226,204,153)
  doc.text('TARÔ  /  NUMEROLOGIA  /  MAPA ASTRAL',W/2,140,{align:'center'})
  doc.setDrawColor(...gold);doc.line(44,149,W-44,149)
  doc.setFont('times','bold');doc.setFontSize(24);doc.setTextColor(255,250,237)
  const nameLines=doc.splitTextToSize(s.client_name || 'Consulente',W-48) as string[]
  if(nameLines.length>3)doc.setFontSize(17)
  const coverName=doc.splitTextToSize(s.client_name || 'Consulente',W-48) as string[]
  doc.text(coverName.slice(0,4),W/2,162,{align:'center',lineHeightFactor:1.15})
  const coverY=Math.max(191,165+coverName.slice(0,4).length*9)
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(226,204,153)
  doc.text(dateLabel,W/2,coverY,{align:'center'})
  doc.setFontSize(11);doc.setTextColor(255,250,237)
  doc.text(clip(contactName,maxW-12),W/2,coverY+9,{align:'center'})
  doc.text(clip(contactPhone,maxW-12),W/2,coverY+16,{align:'center'})
  doc.setFontSize(8);doc.text('DOCUMENTO PESSOAL E CONFIDENCIAL',W/2,H-32,{align:'center'})

  doc.addPage();drawPage()
  const flow:PdfFlow={
    y:top,
    ensure(height){if(this.y+height>bottom){doc.addPage();drawPage();this.y=top}},
    heading(value,reserve=10){
      this.ensure(13+reserve)
      doc.setTextColor(...green);doc.setFont('times','bold');doc.setFontSize(16)
      const lines=doc.splitTextToSize(value,maxW) as string[]
      this.ensure(lines.length*7+reserve+5)
      doc.setTextColor(...green);doc.setFont('times','bold');doc.setFontSize(16)
      for(const row of lines){doc.text(row,margin,this.y);this.y+=7}
      doc.setDrawColor(...gold);doc.setLineWidth(.3);doc.line(margin,this.y-2,W-margin,this.y-2)
      this.y+=4
    },
    paragraph(value,bold=false,size=10.5){
      const setStyle=()=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);if(bold) doc.setTextColor(...green); else doc.setTextColor(...ink)}
      setStyle()
      const lines=doc.splitTextToSize(value,maxW) as string[]
      const lh=size*.43
      if(lines.length<=4)this.ensure(lines.length*lh+2)
      for(const row of lines){this.ensure(lh+1);setStyle();doc.text(row,margin,this.y);this.y+=lh}
      this.y+=1.8
    }
  }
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
        flow.ensure(19)
        const y=flow.y
        doc.setFillColor(240,234,220);doc.roundedRect(margin,y-4,16,13,2,2,'F')
        doc.setFont('times','bold');doc.setFontSize(20);doc.setTextColor(...green);doc.text(number[2],margin+8,y+5,{align:'center'})
        doc.setFont('helvetica','bold');doc.setFontSize(10);doc.text(number[1],margin+21,y)
        doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.setTextColor(...ink)
        const lines=doc.splitTextToSize(number[3],maxW-21) as string[]
        lines.forEach((line,i)=>doc.text(line,margin+21,y+4.5+i*4))
        flow.y+=Math.max(17,8+lines.length*4)
      }else flow.paragraph(p,/ — (Consulente|Segunda pessoa|Pessoa de interesse)$/.test(p))
    }
  }
  const { appendNatalPdf } = await import('./natalPdf')
  flow.y+=4
  appendNatalPdf(doc,s,flow)

  const total=doc.getNumberOfPages()
  for(let i=1;i<=total;i++){
    doc.setPage(i)
    const cover=i===1
    doc.setDrawColor(...gold);doc.setLineWidth(.25);doc.line(margin,H-23,W-margin,H-23)
    if(cover) doc.setTextColor(226,204,153); else doc.setTextColor(...green);doc.setFont('helvetica','normal');doc.setFontSize(8)
    doc.text(clip(contactName, maxW-38),margin,H-17)
    doc.text(clip(contactPhone,maxW-38),margin,H-12)
    doc.text(dateLabel,W-margin,H-17,{align:'right'})
    doc.text(String(i).padStart(2,'0')+' / '+String(total).padStart(2,'0'),W-margin,H-12,{align:'right'})
  }
  const date=new Date(s.started_at).toISOString().slice(0,10)
  const person=(s.client_name||'leitura').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
  doc.save('leitura-taro-'+date+'-'+person+'.pdf')
}
