import CopyGuestInvite from '../components/CopyGuestInvite'
import ConsultationHistory from '../components/ConsultationHistory'
import {cardFields,type ProfessionalCard} from '../components/ProfessionalDirectory'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, cardImageUrl, SUPABASE_URL } from '../lib/supabase'
import { buildSessionReport, copyToClipboard, exportReportPdf, type ReportCard, type ManualContext } from '../services/report'
import BirthDetailsFields from '../components/BirthDetailsFields'
import type { BirthDetails } from '../services/natalChart'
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
  const [birthDate,setBirthDate]=useState('')
  const [birthDetails,setBirthDetails]=useState<BirthDetails>({})
  const [birthBusy,setBirthBusy]=useState(false)
  const [birthMsg,setBirthMsg]=useState('')
  const [professionalName, setProfessionalName] = useState('')
  const [professionalPhone, setProfessionalPhone] = useState('')
  const [professionalCard,setProfessionalCard]=useState<ProfessionalCard|null>(null)
  const [professionalReady, setProfessionalReady] = useState(false)
  const [manualContext,setManualContext]=useState<ManualContext>({})
  const [manualConsent,setManualConsent]=useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [sharedSummary, setSharedSummary] = useState('')
  const [sharedAt, setSharedAt] = useState<string | null>(null)
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [summaryMsg, setSummaryMsg] = useState('')

  useEffect(() => {
    setManualContext({});setManualConsent(false)
    if (!sessionId) return
    supabase.from('sessions').select('*').eq('id', sessionId).single()
      .then(async ({ data }) => {
        const sess = data as SessionRow | null
        setS(sess)
        setBirthDate(sess?.client_birth_date??'');setBirthDetails(sess?.client_birth_details??{});setBirthMsg('')
        if (sess?.booking_id) {
          const { data: booking } = await supabase.from('consultation_bookings')
            .select('shared_summary,shared_at').eq('id', sess.booking_id).maybeSingle()
          setSharedSummary(booking?.shared_summary ?? '')
          setSharedAt(booking?.shared_at ?? null)
        }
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

  // Read only the session owner's profile, never the client's phone.
  useEffect(() => {
    let active = true
    setProfessionalName(''); setProfessionalPhone(''); setProfessionalCard(null); setProfessionalReady(false)
    if (!s?.created_by) return
    const owner = s.created_by
    void (async () => {
      try {
        const [{data},{data:card,error:cardError}]=await Promise.all([supabase.from('profiles').select('full_name').eq('id',owner).maybeSingle(),supabase.from('professional_public_profiles').select(cardFields).eq('owner_id',owner).maybeSingle()])
        if(cardError)throw cardError
        if (!active) return
        const professional=card as ProfessionalCard|null
        setProfessionalCard(professional)
        setProfessionalName(professional?.display_name||data?.full_name||'')
        setProfessionalPhone(professional?.phone1||'')
      } finally { if (active) setProfessionalReady(true) }
    })().catch(() => { if (active) setProfessionalReady(true) })
    return () => { active = false }
  }, [s?.created_by, sessionId])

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

  const saveBirthDetails=async()=>{
    if(!s||birthBusy)return
    setBirthBusy(true);setBirthMsg('')
    try{
      const {data,error}=await supabase.from('sessions').update({client_birth_date:birthDate||null,client_birth_details:birthDetails}).eq('id',s.id).select('client_birth_date,client_birth_details').single()
      if(error||!data)throw error
      setS(prev=>prev?{...prev,...data}:prev)
      setBirthMsg('Dados da leitura salvos. Exporte novamente o PDF.')
    }catch{setBirthMsg('Não foi possível salvar os dados.')}
    finally{setBirthBusy(false)}
  }
  const handleExportPdf = async () => {
    if (!s || s.id!==sessionId || pdfBusy) return
    setPdfBusy(true)
    setPdfError(null)
    try {
      await exportReportPdf(s, report, reportCards, { name: professionalName, phone: professionalPhone, phones: [professionalCard?.phone2||'',professionalCard?.phone3||''], email: professionalCard?.public_email, photo: professionalCard?.photo_data, bio: professionalCard?.bio, context: manualContext, consent: manualConsent })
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

  const publishSummary = async () => {
    if (!s?.booking_id || summaryBusy) return
    const text = sharedSummary.trim()
    if (!text) { setSummaryMsg('Escreva um resumo antes de compartilhar.'); return }
    setSummaryBusy(true); setSummaryMsg('')
    const now = new Date().toISOString()
    const { error } = await supabase.from('consultation_bookings')
      .update({ shared_summary: text, shared_at: now }).eq('id', s.booking_id)
    setSummaryBusy(false)
    if (error) setSummaryMsg('Não foi possível compartilhar o resumo.')
    else { setSharedAt(now); setSummaryMsg('Resumo publicado na área do consulente.') }
  }

  const unpublishSummary = async () => {
    if (!s?.booking_id || summaryBusy) return
    setSummaryBusy(true); setSummaryMsg('')
    const { error } = await supabase.from('consultation_bookings')
      .update({ shared_summary: '', shared_at: null }).eq('id', s.booking_id)
    setSummaryBusy(false)
    if (error) setSummaryMsg('Não foi possível remover o resumo compartilhado.')
    else { setSharedAt(null); setSummaryMsg('Resumo removido da área do consulente.') }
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
          <span className={`badge ${s.status === 'live' ? 'live' : s.status === 'done' ? 'done' : 'off'}`}>{s.status === 'live' ? 'LIVE' : s.status === 'done' ? 'Concluída' : s.status === 'scheduled' ? 'Agendada' : 'Interrompida / cancelada'}</span>
          {['live','scheduled'].includes(s.status) && <Link className="btn sm" to={`/leitura/${s.id}`}>Abrir sala</Link>}
          <CopyGuestInvite session={s}/>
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

      {s.id===sessionId&&<ConsultationHistory key={s.id} sessionId={s.id}/>}
      <section className="card stack"><div><div className="kicker">Complementos do PDF</div><h2>Numerologia e mapa astral</h2><p className="muted">Complete os dados desta consulta, inclusive de leituras antigas. Salve antes de exportar. Não altera o cadastro geral do cliente.</p></div>
        <label className="field">Data de nascimento<input type="date" value={birthDate} onChange={e=>setBirthDate(e.target.value)}/></label>
        <BirthDetailsFields birthDate={birthDate} value={birthDetails} onChange={setBirthDetails}/>
        <button className="btn gold" disabled={birthBusy} onClick={()=>void saveBirthDetails()}>{birthBusy?'Salvando…':'Salvar dados para o PDF'}</button>
        {birthMsg&&<p role="status" className="muted">{birthMsg}</p>}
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

      {s.booking_id && <section className="card stack">
        <div className="session-row">
          <div className="grow">
            <div className="kicker">Pós-consulta</div>
            <h2>Resumo para o consulente</h2>
            <p className="muted">Escreva apenas o conteúdo que deseja compartilhar. Notas internas e o relatório completo continuam privados.</p>
          </div>
          {sharedAt && <span className="badge live">Compartilhado</span>}
        </div>
        <label className="field">Resumo compartilhável
          <textarea rows={7} maxLength={6000} value={sharedSummary} onChange={e => setSharedSummary(e.target.value)}
            placeholder="Ex.: principais cartas, reflexões e próximos pontos que você deseja deixar registrados para o consulente." />
        </label>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          <button className="btn gold" onClick={() => void publishSummary()} disabled={summaryBusy || !sharedSummary.trim()}>
            {summaryBusy ? 'Salvando…' : sharedAt ? 'Atualizar resumo compartilhado' : 'Publicar na área do consulente'}
          </button>
          {sharedAt && <button className="btn ghost" onClick={() => void unpublishSummary()} disabled={summaryBusy}>Remover da área do cliente</button>}
        </div>
        {summaryMsg && <div className="alert info" role="status">{summaryMsg}</div>}
      </section>}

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
          <button className="btn" onClick={handleExportPdf} disabled={pdfBusy || !professionalReady || s.id!==sessionId}>
            {pdfBusy ? 'Gerando PDF…' : '⬇ Exportar PDF'}
          </button>
          <button className="btn ghost" onClick={sendWhatsApp} disabled={waSending || !s.client_phone}>
            {waSending ? 'Enviando…' : '💬 Enviar por WhatsApp'}
          </button>
        </div>
        <div className="grid cols-2">
          <label className="field">Nome do tarólogo no PDF<input value={professionalName} maxLength={100} onChange={e=>setProfessionalName(e.target.value)} placeholder="Nome profissional" /></label>
          <label className="field">Telefone profissional no PDF<input type="tel" value={professionalPhone} maxLength={40} onChange={e=>setProfessionalPhone(e.target.value)} placeholder="DDD + número profissional" /></label>
        </div>
        <p className="muted" style={{fontSize:12}}>Os demais contatos, foto e bio são recuperados do perfil do responsável pela consulta. Confira a assinatura antes de exportar. O telefone do consulente nunca é utilizado como contato profissional.</p>
        <details className="card stack" style={{boxShadow:'none'}}>
          <summary>Personalizar o livro O Universo em Você</summary>
          <p className="muted">Registre somente o que o consulente autorizou incluir no PDF. Estes campos são opcionais e ficam apenas nesta tela até a exportação. Não são enviados ao banco. Não copie observações internas, dados de terceiros ou temas que a pessoa pediu para excluir.</p>
          <label className="field" style={{flexDirection:'row',alignItems:'center'}}>
            <input type="checkbox" style={{width:'auto'}} checked={manualConsent} onChange={e=>setManualConsent(e.target.checked)}/>
            O consulente autorizou a inclusão das informações abaixo no manual.
          </label>
          {manualConsent && <div className="stack">
            {([
              ['preferredName','Como prefere ser chamado(a)'],
              ['moment','Momento de vida e motivo da consulta'],
              ['goals','Sonhos, objetivos pessoais e profissionais'],
              ['relationships','Expectativas afetivas e vínculos'],
              ['values','Valores, prioridades e preocupações que deseja compartilhar'],
              ['summary','Reflexões e aprendizados compartilhados durante a consulta'],
              ['message','Mensagem pessoal de encerramento do tarólogo']
            ] as [keyof ManualContext,string][]).map(([key,label])=><label key={key} className="field">{label}
              <textarea maxLength={key==='preferredName'?80:1200} value={manualContext[key]??''} onChange={e=>setManualContext(prev=>({...prev,[key]:e.target.value}))}/>
            </label>)}
            <p className="muted">Antes de exportar, confira se os textos respeitam os assuntos que o consulente prefere não abordar.</p>
          </div>}
        </details>
        {pdfError && <div className="alert err" role="alert">{pdfError}</div>}
        {waMsg && <div className={`alert ${waMsg.startsWith('✓') ? 'ok' : 'info'}`}>{waMsg}</div>}
        <pre className="report-pre">{report}</pre>
      </section>
    </div>
  )
}
