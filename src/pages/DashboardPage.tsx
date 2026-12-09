import CopyGuestInvite from '../components/CopyGuestInvite'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { SessionRow } from '../types'

type UpcomingBooking = {
  id:string; client_name:string; status:string; session_id:string|null;
  consultation_slots:{starts_at:string}|null; reading_types:{name:string}|null
}

export default function DashboardPage() {
  const [sessions,setSessions]=useState<SessionRow[]>([])
  const [direct,setDirect]=useState<SessionRow[]>([])
  const [upcoming,setUpcoming]=useState<UpcomingBooking[]>([])
  const [counts,setCounts]=useState({total:0,live:0,month:0,pending:0,confirmed:0})
  const nav=useNavigate()

  useEffect(()=>{
    const monthStart=new Date();monthStart.setDate(1);monthStart.setHours(0,0,0,0)
    const now=new Date().toISOString()
    Promise.all([
      supabase.from('sessions').select('*').order('created_at',{ascending:false}).limit(6),
      supabase.from('sessions').select('id',{count:'exact',head:true}),
      supabase.from('sessions').select('id',{count:'exact',head:true}).eq('status','live'),
      supabase.from('sessions').select('id',{count:'exact',head:true}).gte('created_at',monthStart.toISOString()),
      supabase.from('consultation_bookings').select('id',{count:'exact',head:true}).eq('status','requested'),
      supabase.from('consultation_bookings').select('id',{count:'exact',head:true}).eq('status','confirmed'),
      supabase.from('consultation_bookings')
        .select('id,client_name,status,session_id,consultation_slots!inner(starts_at),reading_types(name)')
        .in('status',['requested','confirmed']).gte('consultation_slots.starts_at',now)
        .order('starts_at',{foreignTable:'consultation_slots',ascending:true}).limit(8),
      supabase.from('sessions').select('*').is('booking_id',null).eq('status','scheduled').gte('scheduled_at',now).order('scheduled_at').limit(20),
    ]).then(([list,total,live,month,pending,confirmed,next,directList])=>{
      setSessions((list.data as SessionRow[])??[])
      setCounts({total:total.count??0,live:live.count??0,month:month.count??0,pending:pending.count??0,confirmed:confirmed.count??0})
      setUpcoming((next.data??[]) as unknown as UpcomingBooking[])
      setDirect((directList.data??[]) as SessionRow[])
    })
  },[])

  const fmt=(d:string)=>new Intl.DateTimeFormat('pt-BR',{
    dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo',
  }).format(new Date(d))

  return <div className="stack">
    <section className="card">
      <div className="session-row">
        <div className="grow">
          <div className="kicker">Central do tarólogo</div>
          <h2>Visão geral do atendimento</h2>
          <p className="muted">Acompanhe agenda, salas preparadas, consultas pendentes e histórico em um único fluxo.</p>
        </div>
        <button className="btn gold" onClick={()=>nav('/consultas')}>Abrir central de consultas</button>
      </div>
      <div className="grid cols-5" style={{marginTop:18}}>
        <div className="stat"><div className="v">{counts.pending}</div><div className="l">Aguardando decisão</div></div>
        <div className="stat"><div className="v">{counts.confirmed}</div><div className="l">Confirmadas</div></div>
        <div className="stat"><div className="v">{counts.live}</div><div className="l">Ao vivo agora</div></div>
        <div className="stat"><div className="v">{counts.month}</div><div className="l">Leituras no mês</div></div>
        <div className="stat"><div className="v">{counts.total}</div><div className="l">Total registrado</div></div>
      </div>
    </section>

    <section className="card stack">
      <div className="session-row">
        <div className="grow"><div className="kicker">Agenda</div><h2>Próximos atendimentos</h2></div>
        <Link className="btn ghost sm" to="/consultas">Gerenciar agenda</Link>
      </div>
      {upcoming.length===0&&direct.length===0&&<p className="muted">Nenhuma consulta futura confirmada ou aguardando aprovação.</p>}
      {direct.map(s=><div key={s.id} className="pos-chip filled"><div style={{flex:1}}><strong>{s.reading_type_name} · {s.client_name}</strong><div className="muted">{s.scheduled_at?fmt(s.scheduled_at):''} · Sala {s.room_code}</div></div><CopyGuestInvite session={s}/><Link className="btn sm" to={'/leitura/'+s.id}>Preparar sala</Link></div>)}
      {upcoming.map(item=><div key={item.id} className="pos-chip filled">
        <div style={{flex:1}}>
          <strong>{item.reading_types?.name||'Leitura'} · {item.client_name}</strong>
          <div className="muted" style={{fontSize:12.5}}>{item.consultation_slots?.starts_at?fmt(item.consultation_slots.starts_at):'Sem horário'} · {item.status==='confirmed'?'Confirmada':'Aguardando confirmação'}</div>
        </div>
        {item.status==='confirmed'&&item.session_id
          ?<Link className="btn sm" to={'/leitura/'+item.session_id}>Entrar na sala</Link>
          :<Link className="btn ghost sm" to="/consultas">Revisar</Link>}
      </div>)}
    </section>

    <section className="card">
      <div className="session-row" style={{marginBottom:10}}>
        <div className="grow"><div className="kicker">Leituras</div><h2>Últimas sessões</h2></div>
        <Link className="btn ghost sm" to="/historico">Ver histórico completo</Link>
      </div>
      <div className="stack">
        {sessions.length===0&&<p className="muted">Nenhuma leitura registrada ainda.</p>}
        {sessions.map(s=><div key={s.id} className="pos-chip filled" style={{padding:'12px 16px'}}>
          <div className="grow" style={{flex:1}}>
            <strong>{s.reading_type_name||'Leitura'}</strong>
            <div className="muted" style={{fontSize:12.5}}>{s.client_name}{s.scheduled_at?' · '+fmt(s.scheduled_at):''} — sala {s.room_code}</div>
          </div>
          <CopyGuestInvite session={s}/>
          <span className={'badge '+(s.status==='live'?'live':s.status==='scheduled'?'gold':'done')}>{s.status==='live'?'LIVE':s.status==='scheduled'?'Agendada':s.status==='done'?'Concluída':'Cancelada'}</span>
          {(s.status==='live'||s.status==='scheduled')
            ?<Link className="btn sm" to={'/leitura/'+s.id}>{s.status==='scheduled'?'Preparar sala':'Entrar na sala'}</Link>
            :<Link className="btn ghost sm" to={'/historico/'+s.id}>Detalhes</Link>}
        </div>)}
      </div>
    </section>
  </div>
}
