import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, cardImageUrl, SUPABASE_URL } from '../lib/supabase'
import { buildSessionReport, copyToClipboard, exportReportPdf, type ReportCard } from '../services/report'
import type { CardRow, ReadingType, SessionCardRow, SessionRow } from '../types'

export default function SessionDetailPage() {
  const { sessionId } = useParams()
  const [s, setS] = useState<SessionRow | null>(null)
  const [drawn, setDrawn] = useState<SessionCardRow[]>([])
  const [cards, setCards] = useState<CardRow[]>([])
  const [rt, setRt] = useState<ReadingType | null>(null)
  const [copied, setCopied] = useState(false)
  const [waSending, setWaSending] = useState(false)
  const [waMsg, setWaMsg] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  useEffect(() => {
    if (!sessionId) return
    supabase.from('sessions').select('*').eq('id', sessionId).single()
      .then(async ({ data }) => {
        const sess = data as SessionRow | null
        setS(sess)
        if (sess?.reading_type_id) {
          const { data: t } = await supabase.from('reading_types').select('*').eq('id', sess.reading_type_id).single()
          setRt((t as ReadingType) ?? null)
        }
      })
    supabase.from('session_cards').select('*').eq('session_id', sessionId).order('position')
      .then(({ data }) => setDrawn((data as SessionCardRow[]) ?? []))
    supabase.from('cards').select('*').order('id')
      .then(({ data }) => setCards((data as CardRow[]) ?? []))
  }, [sessionId])

  const cardById = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards])
  const report = useMemo(() => {
    if (!s) return ''
    return s.report_text?.trim() ? s.report_text : buildSessionReport(s, drawn, cardById, rt)
  }, [s, drawn, cardById, rt])

  // cartas na ordem da tiragem, prontas para ilustrar o PDF do relatório
  const reportCards = useMemo<ReportCard[]>(() => {
    return [...drawn]
      .sort((a, b) => a.position - b.position)
      .map(dc => {
        const c = cardById.get(dc.card_id)
        if (!c) return null
        return { position: dc.position, name: c.name, isReversed: dc.is_reversed, imageUrl: cardImageUrl(c) }
      })
      .filter((x): x is ReportCard => x !== null)
  }, [drawn, cardById])

  const handleExportPdf = async () => {
    if (!s || pdfBusy) return
    setPdfBusy(true)
    setPdfError(null)
    try {
      await exportReportPdf(s, report, reportCards)
    } catch {
      setPdfError('Não foi possível gerar o PDF. Tente novamente.')
    } finally {
      setPdfBusy(false)
    }
  }

  const sendWhatsApp = async () => {
    if (!s?.client_phone) { setWaMsg('Cliente sem telefone cadastrado.'); return }
    setWaSending(true); setWaMsg('')
    try {
      const { data: { session: sess } } = await supabase.auth.getSession()
      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess?.access_token}` },
        body: JSON.stringify({ to: s.client_phone, text: report }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? 'Falha no envio')
      setWaMsg('✓ Relatório enviado no WhatsApp do cliente!')
    } catch (e) {
      const err = (e as Error).message
      setWaMsg(`${err} — abrindo o WhatsApp manual como alternativa…`)
      const digits = s.client_phone.replace(/\D/g, '')
      window.open(`https://wa.me/${digits.length <= 11 ? '55' + digits : digits}?text=${encodeURIComponent(report.slice(0, 1800))}`, '_blank')
    } finally {
      setWaSending(false)
    }
  }

  if (!s) return <p className="muted">Carregando…</p>

  const fmt = (d: string | null) => (d ? new Date(d.includes('T') ? d : `${d}T00:00:00`).toLocaleDateString('pt-BR') : '—')

  return (
    <div className="stack">
      <section className="card">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Detalhes da leitura</div>
            <h2>{s.reading_type_name} — sala {s.room_code}</h2>
            <p className="muted">{new Date(s.started_at).toLocaleString('pt-BR')}{s.ended_at ? ` → ${new Date(s.ended_at).toLocaleString('pt-BR')}` : ''}</p>
          </div>
          <span className={`badge ${s.status === 'live' ? 'live' : 'done'}`}>{s.status === 'live' ? 'LIVE' : 'Concluída'}</span>
          {s.status === 'live' && <Link className="btn sm" to={`/leitura/${s.id}`}>Abrir sala</Link>}
        </div>
        <div className="grid cols-2" style={{ marginTop: 16 }}>
          <div className="stat">
            <div className="l">Consulente</div>
            <div style={{ fontWeight: 700 }}>{s.client_name} ({s.client_sex})</div>
            <div className="muted" style={{ fontSize: 13 }}>
              Nascimento: {fmt(s.client_birth_date)} • Tel: {s.client_phone || '—'}{s.client_address ? ` • ${s.client_address}` : ''}
            </div>
          </div>
          <div className="stat">
            <div className="l">Segunda pessoa / interesses</div>
            <div style={{ fontWeight: 700 }}>{s.second_person_name || '—'}{s.second_person_name ? ` (${s.second_person_sex})` : ''}</div>
            <div className="muted" style={{ fontSize: 13 }}>
              {s.second_person_birth_date ? `Nascimento: ${fmt(s.second_person_birth_date)} • ` : ''}
              Interesses: {s.interest_names?.length ? s.interest_names.join(', ') : '—'}
            </div>
          </div>
        </div>
        {s.question && <p style={{ marginTop: 12 }}><strong>Questão:</strong> {s.question}</p>}
        {s.internal_notes && <p className="muted" style={{ marginTop: 6 }}><strong>Notas internas:</strong> {s.internal_notes}</p>}
      </section>

      <section className="card stack">
        <div>
          <div className="kicker">Cartas reveladas</div>
          <h2>{drawn.length} carta{drawn.length !== 1 ? 's' : ''}</h2>
        </div>
        <div className="cards-grid">
          {drawn.map(dc => {
            const c = cardById.get(dc.card_id)
            if (!c) return null
            return (
              <div className="card-cell" key={dc.id}>
                <img className="card-thumb" src={cardImageUrl(c)} alt={c.name}
                  style={dc.is_reversed ? { transform: 'rotate(180deg)' } : undefined} />
                <div className="nm">{dc.position}. {c.name}</div>
                {dc.is_reversed && <div className="rev" style={{ color: 'var(--vermelho)', fontSize: 11, fontWeight: 700 }}>INVERTIDA</div>}
                <div className="muted" style={{ fontSize: 11 }}>{dc.source === 'camera' ? '📷 câmera' : dc.source === 'template' ? '🧠 imagem' : dc.source === 'nfc' ? '📡 NFC' : '✋ manual'}</div>
              </div>
            )
          })}
          {drawn.length === 0 && <p className="muted">Nenhuma carta registrada nesta sessão.</p>}
        </div>
      </section>

      <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Relatório completo</div>
            <h2>Texto da sessão</h2>
            <p className="muted">Copie tudo de uma vez ou exporte em PDF para enviar ao cliente.</p>
          </div>
          <button className="btn gold" onClick={async () => { setCopied(await copyToClipboard(report)); setTimeout(() => setCopied(false), 2500) }}>
            {copied ? '✓ Copiado!' : '📋 Copiar todo o texto'}
          </button>
          <button className="btn" onClick={handleExportPdf} disabled={pdfBusy}>
            {pdfBusy ? 'Gerando PDF…' : '⬇ Exportar PDF'}
          </button>
          <button className="btn ghost" onClick={sendWhatsApp} disabled={waSending || !s.client_phone}>
            {waSending ? 'Enviando…' : '💬 Enviar por WhatsApp'}
          </button>
        </div>
        {pdfError && <div className="alert err" role="alert">{pdfError}</div>}
        {waMsg && <div className={`alert ${waMsg.startsWith('✓') ? 'ok' : 'info'}`}>{waMsg}</div>}
        <pre className="report-pre">{report}</pre>
      </section>
    </div>
  )
}
