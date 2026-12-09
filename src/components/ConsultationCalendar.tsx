import {PixPreview,usePixSettings} from './ProfessionalPixForm'
import {pixPayload,whatsappTarget,whatsappUrl} from '../services/pix'
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {Link} from 'react-router-dom'
import {supabase} from '../lib/supabase'
import {dayKey,clockLabel,dateLabel,localInstant,monthGrid,shiftMonth,overlaps,bufferMs,timeOptions,mergeAgenda,statusLabel,guestInvite,directConsultationMessage,type DirectConsultation,type AgendaItem} from '../services/consultationCalendar'
import type {ReadingType} from '../types'
type Slot={id:string;starts_at:string;ends_at:string;is_active:boolean;is_bookable:boolean;reading_type_id:string|null}
type Data={items:AgendaItem[];slots:Slot[]}
async function pages<T>(query:(from:number,to:number)=>PromiseLike<{data:unknown;error:unknown}>):Promise<T[]>{
 const out:T[]=[]
 for(let from=0;;from+=500){const {data,error}=await query(from,from+499);if(error)throw error;const rows=(data??[]) as T[];out.push(...rows);if(rows.length<500)return out;if(from>=19500)throw Error('Calendar range too large')}
}
export default function ConsultationCalendar({owner,revision,service,when,onChange,onPublish,busy,price}:{owner:string;revision:number;service:ReadingType|null;when:string;onChange:(s:string)=>void;onPublish:(name:string,phone:string,clientId:string)=>Promise<DirectConsultation|null>;busy:boolean;price:string}){
 const today=dayKey(new Date()),[month,setMonth]=useState(today.slice(0,7)),[day,setDay]=useState(today),[modal,setModal]=useState(false),[data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[shareStatus,setShareStatus]=useState(''),[phone,setPhone]=useState('')
 const pix=usePixSettings(owner)
 const [clientName,setClientName]=useState(''),[clientId,setClientId]=useState(''),[clients,setClients]=useState<{id:string;full_name:string;phone:string}[]>([])
 useEffect(()=>{let live=true;void supabase.from('clients').select('id,full_name,phone').eq('created_by',owner).order('full_name').limit(500).then(({data})=>{if(live)setClients(data??[])});return()=>{live=false}},[owner,revision])
 const publishing=useRef(false)
 const strip=useRef<HTMLDivElement>(null),closeButton=useRef<HTMLButtonElement>(null),previousFocus=useRef<HTMLElement|null>(null)
 useEffect(()=>{
  let active=true;setData(null);setError('')
  const lower=new Date(localInstant(month+'-01','00:00').getTime()-86400000).toISOString(),upper=new Date(localInstant(shiftMonth(month,1)+'-01','00:00').getTime()+86400000).toISOString()
  void (async()=>{try{
   const [slots,b,r,s]=await Promise.all([
    pages<Slot>((a,z)=>supabase.from('consultation_slots').select('id,starts_at,ends_at,is_active,is_bookable,reading_type_id').eq('practitioner_id',owner).lt('starts_at',upper).gt('ends_at',lower).order('id').range(a,z)),
    pages<any>((a,z)=>supabase.from('consultation_bookings').select('id,client_name,status,session_id,consultation_slots!inner(starts_at,ends_at,practitioner_id),reading_types(name)').eq('consultation_slots.practitioner_id',owner).gte('consultation_slots.starts_at',lower).lt('consultation_slots.starts_at',upper).order('id').range(a,z)),
    pages<any>((a,z)=>supabase.from('consultation_date_requests').select('id,client_name,starts_at,duration_minutes,status,booking_id,reading_types(name)').eq('practitioner_id',owner).gte('starts_at',lower).lt('starts_at',upper).order('id').range(a,z)),
    pages<any>((a,z)=>supabase.from('sessions').select('id,client_name,reading_type_name,scheduled_at,spread_duration_minutes,status,booking_id').eq('created_by',owner).gte('scheduled_at',lower).lt('scheduled_at',upper).order('id').range(a,z))
   ])
   const items=mergeAgenda(b.map(x=>({id:x.id,name:x.client_name,starts_at:x.consultation_slots.starts_at,ends_at:x.consultation_slots.ends_at,modality:x.reading_types?.name||'Consulta de Tarô',status:x.status,session_id:x.session_id})),r.map(x=>({id:x.id,name:x.client_name,starts_at:x.starts_at,ends_at:new Date(Date.parse(x.starts_at)+x.duration_minutes*60000).toISOString(),modality:x.reading_types?.name||'Consulta de Tarô',status:x.status,booking_id:x.booking_id})),s.map(x=>({id:x.id,name:x.client_name,starts_at:x.scheduled_at,ends_at:new Date(Date.parse(x.scheduled_at)+(x.spread_duration_minutes||60)*60000).toISOString(),modality:x.reading_type_name,status:x.status,booking_id:x.booking_id,session_id:x.id})))
   if(active)setData({items,slots})
  }catch{if(active)setError('Não foi possível carregar o calendário. Atualize a página para tentar novamente.')}})()
  return()=>{active=false}
 },[owner,month,revision])
 useEffect(()=>{if(!modal)return;previousFocus.current=document.activeElement as HTMLElement;const old=document.body.style.overflow;document.body.style.overflow='hidden';closeButton.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setModal(false)};window.addEventListener('keydown',key);return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',key);previousFocus.current?.focus()}},[modal])
 useEffect(()=>{if(!data||!strip.current)return;const el=strip.current;const idx=Math.max(0,timeOptions.findIndex(t=>localInstant(day,t).getTime()>Date.now()&&t>='08:00'));const target=el.children[idx] as HTMLElement|undefined;if(target)el.scrollLeft=target.offsetLeft-el.offsetLeft},[day,!!data])
 const counts=useMemo(()=>{const map:Record<string,number>={};for(const item of data?.items??[]){const k=dayKey(item.starts_at);map[k]=(map[k]||0)+1}return map},[data])
 const items=(data?.items??[]).filter(i=>dayKey(i.starts_at)===day)
 const daySlots=(data?.slots??[]).filter(i=>dayKey(i.starts_at)===day&&i.is_active)
 const duration=service?.duration_minutes||60
 const selectedTime=when.startsWith(day+'T')?when.slice(11,16):''
 const state=(time:string)=>{
  if(!data||!service)return 'loading'
  const start=localInstant(day,time).getTime(),end=start+duration*60000
  if(start<=Date.now())return 'past'
  if(data.items.some(x=>['requested','confirmed','scheduled','live','completed','done'].includes(x.status)&&overlaps(start,end,Date.parse(x.starts_at)-bufferMs,Date.parse(x.ends_at||x.starts_at)+bufferMs)))return 'busy'
  const matches=data.slots.filter(x=>Date.parse(x.starts_at)===start||((x.is_active||!x.is_bookable)&&overlaps(start,end,Date.parse(x.starts_at)-bufferMs,Date.parse(x.ends_at)+bufferMs)))
  if(matches.length===1&&matches[0].is_active&&matches[0].is_bookable&&matches[0].reading_type_id===service.id&&Date.parse(matches[0].starts_at)===start&&Date.parse(matches[0].ends_at)===end)return 'published'
  return matches.length?'busy':'free'
 }
 const selectedState=selectedTime?state(selectedTime):''
 const changeMonth=(step:number)=>{const next=shiftMonth(month,step);setMonth(next);setDay(next===today.slice(0,7)?today:next+'-01');onChange('');setShareStatus('')}
 const selectDay=(value:string)=>{setDay(value);onChange('');setShareStatus('');setModal(true)}
 const chooseTime=(time:string)=>{onChange(day+'T'+time);setShareStatus('')}
 const publish=async(e:FormEvent)=>{
  e.preventDefault();if(publishing.current||busy||!service||selectedState!=='free'||!pix.ready)return
  if(!clientId&&clientName.trim().length<2){setShareStatus('Informe o nome do cliente.');return}
  const target=phone.trim()?whatsappTarget(phone):null
  if(phone.trim()&&!target){setShareStatus('Confira o WhatsApp do cliente com DDD e código do país.');return}
  if(target&&!pix.settings){setShareStatus('Cadastre sua chave Pix em Minha conta antes de compartilhar.');return}
  const settings=pix.settings
  if(settings){try{pixPayload(settings)}catch{setShareStatus('Confira os dados Pix cadastrados.');return}}
  publishing.current=true;setShareStatus('')
  const tab=target?window.open('about:blank','_blank'):null
  if(tab)tab.opener=null
  try{
   const result=await onPublish(clientName.trim(),target?'+'+target:'',clientId)
   if(!result){tab?.close();return}
   if(target){
    const url=whatsappUrl(target,directConsultationMessage(day,selectedTime,result,settings?.recipient_name))
    if(tab&&!tab.closed)tab.location.href=url
    else window.location.assign(url)
   }
   onChange('');setClientName('');setClientId('');setPhone('')
  }catch{tab?.close();setShareStatus('Confira a agenda antes de tentar novamente.')}
  finally{publishing.current=false}
 }
 const copyInvite=async(id:string)=>{try{const {data,error}=await supabase.from('sessions').select('id,guest_token,guest_link_active,status').eq('id',id).eq('created_by',owner).single();if(error||!data?.guest_link_active||!['scheduled','live'].includes(data.status))throw Error('inactive');await navigator.clipboard.writeText(guestInvite(data));setShareStatus('Link copiado!')}catch{setShareStatus('Não foi possível copiar o convite. Abra a ficha da leitura.')}} 
 const title=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'))
 return <div className="agenda-composer">
 <div className="agenda-main stack">
  <div className="agenda-section-heading"><strong>01 · Escolha a data</strong><span>Horário de Brasília</span></div>
  <div className="agenda-month">
   <div className="agenda-month-nav"><button type="button" className="btn ghost sm" aria-label="Mês anterior" onClick={()=>changeMonth(-1)}>‹</button><h3>{title}</h3><button type="button" className="btn ghost sm" aria-label="Próximo mês" onClick={()=>changeMonth(1)}>›</button></div>
   <div className="agenda-grid">{['DOM','SEG','TER','QUA','QUI','SEX','SÁB'].map(d=><span className="agenda-weekday" key={d}>{d}</span>)}{monthGrid(month).map((d,i)=>d?<button type="button" key={d} className="agenda-day" data-selected={day===d} data-today={today===d} aria-label={dateLabel(d)+', '+(data?(counts[d]||0)+' consultas':'carregando consultas')} aria-pressed={day===d} onClick={()=>selectDay(d)}><strong>{Number(d.slice(-2))}</strong>{!!counts[d]&&<span className="agenda-count">{counts[d]}</span>}</button>:<span key={'blank'+i}/>)}</div>
   <p className="muted" style={{margin:'8px 0 0'}}>{dateLabel(day)} selecionado · {data?(counts[day]||0)+' consulta(s)':'Carregando agenda…'}</p>
   {error&&<p role="alert">{error}</p>}
  </div>
  <div className="agenda-section-heading"><strong>02 · Qual horário?</strong><span>Horários a cada 15 min · pausa de 45 min</span></div>
  <div className="agenda-time-wrap"><button type="button" className="btn ghost sm" aria-label="Horários anteriores" onClick={()=>strip.current?.scrollBy({left:-300,behavior:'smooth'})}>‹</button><div ref={strip} className="agenda-time-strip">{timeOptions.map(t=>{const st=state(t);return <button type="button" key={t} className="agenda-time" data-selected={selectedTime===t} disabled={!['free','published'].includes(st)} aria-pressed={selectedTime===t} onClick={()=>chooseTime(t)}><strong>{t}</strong><small>{({free:'Disponível',published:'Publicado',busy:'Ocupado',past:'Passado',loading:'—'} as Record<string,string>)[st]}</small></button>})}</div><button type="button" className="btn ghost sm" aria-label="Próximos horários" onClick={()=>strip.current?.scrollBy({left:300,behavior:'smooth'})}>›</button></div>
  <p className="muted">Deslize para ver todos os horários. Reserve 45 minutos livres entre os atendimentos, além da duração da modalidade.</p>
 </div>
 <aside className="agenda-summary stack"><div className="kicker">Horário selecionado</div><h3>{dateLabel(day)}</h3><div className="agenda-summary-clock">{selectedTime||'--:--'}</div><p>{service?.name||'Selecione a modalidade'} · {duration} min</p><strong>{price}</strong><p>{selectedState==='published'?'Horário já publicado':selectedState==='free'?'Disponível para agendamento':'Escolha um horário disponível'}</p>
 {pix.settings?<PixPreview settings={pix.settings}/>:<p>{pix.error||(!pix.ready?'Carregando Pix…':'Cadastre o Pix em Minha conta para compartilhar o pagamento.')}</p>}
 <label className="field">Cliente<select value={clientId} onChange={e=>{setClientId(e.target.value);const found=clients.find(c=>c.id===e.target.value);setClientName(found?.full_name||'');setPhone(found?.phone||'')}}><option value="">Novo cliente</option>{clients.map(c=><option key={c.id} value={c.id}>{c.full_name}{c.phone?' · '+c.phone:''}</option>)}</select></label>
 {!clientId&&<label className="field">Nome do cliente<input maxLength={120} value={clientName} onChange={e=>setClientName(e.target.value)} placeholder="Nome completo"/></label>}
 <label className="field">WhatsApp do cliente (opcional)<input type="tel" maxLength={25} value={phone} placeholder="DDD + telefone" onChange={e=>setPhone(e.target.value)}/></label>
 {shareStatus&&<small role="status">{shareStatus}</small>}
 <form onSubmit={publish}><button className="btn gold" disabled={busy||selectedState!=='free'||!service||!pix.ready||(!clientId&&clientName.trim().length<2)}>{busy?'Agendando…':'Publicar horário'}</button></form>

 </aside>
 {modal&&createPortal(<div className="modal-back agenda-modal-back" onClick={()=>setModal(false)}><section role="dialog" aria-modal="true" aria-labelledby="agenda-day-title" className="card agenda-modal stack" onClick={e=>e.stopPropagation()}><div className="session-row"><div><div className="kicker">Agenda do dia</div><h2 id="agenda-day-title">{dateLabel(day)}</h2></div><button ref={closeButton} type="button" className="btn ghost sm" onClick={()=>setModal(false)}>Fechar</button></div><div className="agenda-modal-body stack">{!data?<p>{error||'Carregando…'}</p>:!items.length?<p>Nenhuma consulta registrada neste dia.</p>:items.map(item=><article className="stat" key={item.status+':'+item.id}><strong>{clockLabel(item.starts_at)} · {item.name}</strong><div>{item.modality}</div><small>{statusLabel(item.status)}</small>{item.session_id&&<div><Link className="btn ghost sm" to={'/historico/'+item.session_id}>Ficha da leitura</Link>{['scheduled','confirmed','live'].includes(item.status)&&<Link className="btn sm" to={'/leitura/'+item.session_id}>Entrar na sala</Link>}{['scheduled','confirmed','live'].includes(item.status)&&<button type="button" className="btn ghost sm" onClick={()=>void copyInvite(item.session_id!)}>Copiar link Guest</button>}</div>}</article>)}{!!daySlots.length&&<><h3>Horários publicados</h3>{daySlots.map(slot=><div key={slot.id} className="stat">{clockLabel(slot.starts_at)} — {clockLabel(slot.ends_at)} · {slot.is_bookable?'Disponível':'Reservado'}</div>)}</>}</div>{shareStatus&&<small role="status">{shareStatus}</small>}<button type="button" className="btn gold" onClick={()=>setModal(false)}>Selecionar horário neste dia</button></section></div>,document.body)}
 </div>
}
