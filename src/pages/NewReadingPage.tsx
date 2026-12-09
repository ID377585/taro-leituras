import ConsultationCalendar from '../components/ConsultationCalendar'
import {PixPreview,usePixSettings} from '../components/ProfessionalPixForm'
import {whatsappTarget,whatsappUrl} from '../services/pix'
import {localInstant,dayKey,clockLabel,directConsultationMessage,type DirectConsultation} from '../services/consultationCalendar'
import {PublicDescription} from '../components/RichDescriptionEditor'
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { zodiacSign } from '../lib/zodiac'
import { useAuth } from '../auth/AuthContext'
import { copyToClipboard } from '../services/report'
import BirthDetailsFields from '../components/BirthDetailsFields'
import type { BirthDetails } from '../services/natalChart'
import type { ReadingType, SessionRow, Sex, ClientRow } from '../types'

export default function NewReadingPage() {
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const [params]=useSearchParams()
  const initialDate=params.get('data')||''
  const [when,setWhen]=useState(/^\d{4}-\d{2}-\d{2}$/.test(initialDate)&&Number.isFinite(Date.parse(initialDate))?initialDate:'')
  const [schedule,setSchedule]=useState(true)
  const [revision,setRevision]=useState(0)
  const submitting=useRef(false)
  const pix=usePixSettings(session?.user.id||'')
  const [inviteText,setInviteText]=useState('')
  const [inviteTarget,setInviteTarget]=useState('')
  const [types, setTypes] = useState<ReadingType[]>([])
  const [typeId, setTypeId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientBirth, setClientBirth] = useState('')
  const [birthDetails,setBirthDetails]=useState<BirthDetails>({})
  const [existingClients,setExistingClients]=useState<ClientRow[]>([])
  const [selectedClient,setSelectedClient]=useState('')
  useEffect(()=>{
    if(!session?.user.id)return
    let alive=true
    void supabase.from('clients').select('id,full_name,birth_date,birth_details,phone,address,sex,interest_names').eq('created_by',session.user.id).order('full_name').limit(500).then(({data})=>{if(alive)setExistingClients((data??[]) as ClientRow[])})
    return ()=>{alive=false}
  },[session?.user.id])
  const chooseClient=(id:string)=>{
    setSelectedClient(id)
    const client=existingClients.find(c=>c.id===id)
    if(!client){setClientName('');setClientBirth('');setBirthDetails({});setClientPhone('');setClientAddress('');setClientSex('nao_informado');setInterests('');return}
    setClientName(client.full_name);setClientBirth(client.birth_date??'');setBirthDetails(client.birth_details??{});setClientPhone(client.phone??'');setClientAddress(client.address??'');setClientSex(client.sex);setInterests((client.interest_names??[]).join(', '))
  }
  const [clientPhone, setClientPhone] = useState('')
  const [clientAddress, setClientAddress] = useState('')
  const [clientSex, setClientSex] = useState<Sex>('nao_informado')
  const [hasSecond, setHasSecond] = useState(false)
  const [secondName, setSecondName] = useState('')
  const [secondBirth, setSecondBirth] = useState('')
  const [secondSex, setSecondSex] = useState<Sex>('masculino')
  const [interests, setInterests] = useState('')
  const [question, setQuestion] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [created, setCreated] = useState<SessionRow | null>(null)
  const [copied, setCopied] = useState(false)
  const [hasPlan, setHasPlan] = useState<boolean | null>(null)

  // gating: tarólogo precisa de plano ativo (admins são isentos)
  useEffect(() => {
    if (!profile) return
    if (profile.role === 'admin') { setHasPlan(true); return }
    supabase.rpc('has_active_subscription').then(({ data }) => setHasPlan(Boolean(data)))
  }, [profile?.id, profile?.role])

  useEffect(() => {
    supabase.from('reading_types').select('*').eq('active', true).eq('practitioner_id',session?.user.id||'').order('sort')
      .then(({ data }) => {
        const list = (data as ReadingType[]) ?? []
        setTypes(list)
        if (list.length && !typeId) setTypeId(list[0].id)
      })
  }, [session?.user.id])

  const selType = useMemo(() => types.find(t => t.id === typeId) ?? null, [types, typeId])

  const guestLink = created
    ? `${window.location.origin}/sala/${created.id}?t=${created.guest_token}`
    : ''

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting.current||busy||!session?.user||!selType||hasPlan!==true)return
    const start=schedule?localInstant(when.slice(0,10),when.slice(11,16)):null
    if(schedule&&(!start||!Number.isFinite(start.getTime())||start<=new Date())){setErr('Escolha uma data e horário futuros.');return}
    const target=clientPhone.trim()?whatsappTarget(clientPhone):null
    if(schedule&&clientPhone.trim()&&!target){setErr('Confira o WhatsApp do cliente com DDD.');return}
    submitting.current=true;setBusy(true);setErr('')
    const tab=schedule&&target?window.open('about:blank','_blank'):null
    if(tab)tab.opener=null
    try{
      const {data,error}=await supabase.rpc('create_reading_with_schedule',{
        p_reading_type_id:selType.id,p_starts_at:start?.toISOString()??null,p_client_id:selectedClient||null,
        p_details:{
          client_name:clientName.trim(),client_birth_date:clientBirth||null,client_birth_details: birthDetails,
          client_phone:clientPhone.trim(),client_address:clientAddress.trim(),client_sex:clientSex,
          second_person_name:hasSecond?secondName.trim():'',second_person_birth_date:hasSecond&&secondBirth?secondBirth:null,
          second_person_sex:secondSex,interest_names:interests.split(',').map(s=>s.trim()).filter(Boolean),
          question:question.trim(),internal_notes:notes.trim()
        }
      })
      if(error||!data){tab?.close();setErr(error?.message.includes('Horarios sobrepostos')?'Horário indisponível: respeite a pausa de 45 minutos.':'Não foi possível criar a consulta. Confira os dados e tente novamente.');setRevision(v=>v+1);return}
      setCreated(data as SessionRow)
      const message=start?directConsultationMessage(dayKey(start),clockLabel(start.toISOString()),data as DirectConsultation,pix.settings?.recipient_name):'Olá! Sua sala de leitura está pronta. Entre pelo link seguro: '+window.location.origin+'/sala/'+data.id+'?t='+data.guest_token
      setInviteText(message);setInviteTarget(target||'')
      if(tab&&!tab.closed&&target)tab.location.href=whatsappUrl(target,message)
    }catch{tab?.close();setErr('Confira o histórico antes de tentar novamente.')}
    finally{submitting.current=false;setBusy(false)}
  }

  if (created) {
    return (
      <div className="card stack" style={{ maxWidth: 720, margin: '0 auto' }}>
        <div>
          <div className="kicker">{created.scheduled_at?"Consulta agendada":"Leitura criada"}</div>
          <h2>Sala {created.room_code} pronta ✨</h2>
          <p className="muted">Envie o link seguro abaixo para {created.client_name.split(' ')[0] || 'o consulente'} entrar na videochamada. O link não expõe nenhum dado interno.</p>
        </div>
        {created.scheduled_at&&<p>{new Intl.DateTimeFormat('pt-BR',{dateStyle:'full',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(created.scheduled_at))}</p>}
        <div className="alert info" style={{ wordBreak: 'break-all', fontFamily: 'monospace', fontSize: 13 }}>{guestLink}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn gold" onClick={async () => { setCopied(await copyToClipboard(guestLink)) }}>
            {copied ? '✓ Link copiado!' : 'Copiar guest link'}
          </button>
          <a className="btn ghost" href={whatsappUrl(inviteTarget,inviteText||guestLink)} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
          <button className="btn" onClick={() => nav(`/leitura/${created.id}`)}>{created.scheduled_at?"Preparar sala":"Entrar na sala agora"} →</button>
          <Link className="btn ghost" to="/consultas">Ver agenda</Link>
        </div>
      </div>
    )
  }

  if (hasPlan === false) {
    return (
      <div className="card stack" style={{ maxWidth: 640, margin: '0 auto', textAlign: 'center' }}>
        <div className="kicker">Plano necessário</div>
        <h2>Assine um plano para criar leituras</h2>
        <p className="muted">Sua conta de tarólogo ainda não tem um plano de mensalidade ativo. Escolha um plano para liberar o sistema completo de leituras.</p>
        <div><Link className="btn gold" to="/planos">Ver planos de mensalidade →</Link></div>
      </div>
    )
  }

  return (
    <form className="stack" onSubmit={submit}>
      <section className="card stack">
        <div>
          <div className="kicker">Nova leitura</div>
          <h2>Criar Nova Consulta de Tarot</h2>
          <p className="muted">O cliente nunca recebe dados internos. O token do link é exclusivo desta sessão.</p>
        </div>

        <label className="field">Tipo de leitura
          <select value={typeId} onChange={e => {setTypeId(e.target.value);setWhen(w=>w.slice(0,10))}}>
            {types.map(t => <option key={t.id} value={t.id}>{t.name} — {t.card_count} carta{t.card_count > 1 ? 's' : ''}</option>)}
          </select>
        </label>
        {selType && <PublicDescription className="muted" value={selType.description}/>}

        <div className="grid cols-2">
          <div className="card stack" style={{ boxShadow: 'none' }}>
            <strong className="kicker" style={{ color: 'var(--teal-800)' }}>Consulente principal</strong>
            <label className="field">Recuperar ficha existente
              <select value={selectedClient} onChange={e=>chooseClient(e.target.value)}><option value="">Novo consulente</option>{existingClients.map(c=><option key={c.id} value={c.id}>{c.full_name}{c.phone?' · '+c.phone:''}</option>)}</select>
            </label>
            <label className="field">Nome completo *
              <input required value={clientName} onChange={e => setClientName(e.target.value)} placeholder="Nome completo" />
            </label>
            <div className="grid cols-3">
              <label className="field">Nascimento
                <input type="date" value={clientBirth} onChange={e => setClientBirth(e.target.value)} />
              </label>
              <label className="field">Signo
                <input value={zodiacSign(clientBirth || null)} readOnly placeholder="Informe a data" />
              </label>
              <label className="field">Sexo
                <select value={clientSex} onChange={e => setClientSex(e.target.value as Sex)}>
                  <option value="nao_informado">Não informado</option>
                  <option value="feminino">Feminino</option>
                  <option value="masculino">Masculino</option>
                </select>
              </label>
            </div>
            <BirthDetailsFields birthDate={clientBirth} value={birthDetails} onChange={setBirthDetails}/>
            <label className="field">Telefone / WhatsApp do cliente (opcional)
              <input type="tel" maxLength={25} value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="(11) 99999-9999" />
            </label>
            <label className="field">Endereço (opcional)
              <input value={clientAddress} onChange={e => setClientAddress(e.target.value)} placeholder="Cidade / endereço" />
            </label>
          </div>

          <div className="card stack" style={{ boxShadow: 'none' }}>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={hasSecond} onChange={e => setHasSecond(e.target.checked)} />
              Incluir segunda pessoa (leitura sobre outra pessoa)
            </label>
            {hasSecond && (<>
              <label className="field">Nome completo
                <input value={secondName} onChange={e => setSecondName(e.target.value)} placeholder="Nome da segunda pessoa" />
              </label>
              <div className="grid cols-3">
                <label className="field">Nascimento
                  <input type="date" value={secondBirth} onChange={e => setSecondBirth(e.target.value)} />
                </label>
                <label className="field">Signo
                  <input value={zodiacSign(secondBirth || null)} readOnly placeholder="Informe a data" />
                </label>
                <label className="field">Sexo
                  <select value={secondSex} onChange={e => setSecondSex(e.target.value as Sex)}>
                    <option value="nao_informado">Não informado</option>
                    <option value="masculino">Masculino</option>
                    <option value="feminino">Feminino</option>
                  </select>
                </label>
              </div>
            </>)}
            <label className="field">Pessoas de interesse (separadas por vírgula)
              <input value={interests} onChange={e => setInterests(e.target.value)} placeholder="Nomes que o consulente quer saber" />
            </label>
            <label className="field">Questão principal trazida
              <textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder="O que o consulente quer entender nesta leitura?" />
            </label>
          </div>
        </div>

        <label className="field">Observações internas (privadas do tarólogo)
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anotações privadas — o cliente nunca vê" />
        </label>

        <section className="card stack" style={{boxShadow:'none'}}>
          <h3>Agendamento da consulta</h3>
          <label className="field">Quando deseja atender?<select value={schedule?'scheduled':'now'} onChange={e=>{setSchedule(e.target.value==='scheduled');setWhen(w=>w.slice(0,10))}}><option value="scheduled">Agendar data e horário</option><option value="now">Iniciar leitura agora</option></select></label>
          {schedule&&session?.user&&<ConsultationCalendar key={session.user.id} owner={session.user.id} revision={revision} service={selType} when={when} onChange={setWhen} price={selType&&(selType.price_cents||0)>0?((selType.price_cents||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Valor a confirmar'}/>}
          {pix.settings&&<details><summary>Recebimento via Pix</summary><PixPreview settings={pix.settings}/></details>}
        </section>
        {err && <div className="alert err">{err}</div>}
        <div>
          <button className="btn gold" disabled={busy || hasPlan!==true || !clientName.trim() || !typeId || (schedule&&!when.includes('T'))}>
            {busy ? 'Criando…' : schedule?'Agendar consulta e gerar link':'Criar leitura e gerar link'}
          </button>
        </div>
      </section>
    </form>
  )
}
