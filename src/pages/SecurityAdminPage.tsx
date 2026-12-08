import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

type AuditEntry = { id: string; actor_role: string | null; event_type: string; target_table: string; created_at: string }

export default function SecurityAdminPage(){
 const {profile}=useAuth()
 const [events,setEvents]=useState<AuditEntry[]>([])
 const [busy,setBusy]=useState(true)
 const [error,setError]=useState('')
 const [updated,setUpdated]=useState('')
 const load=async()=>{
   setBusy(true);setError('')
   try{
     const {data,error:queryError}=await supabase.from('security_audit_events').select('id,actor_role,event_type,target_table,created_at').order('created_at',{ascending:false}).limit(100)
     if(queryError)throw queryError
     setEvents((data??[]) as AuditEntry[]);setUpdated(new Date().toLocaleString('pt-BR'))
   }catch{setEvents([]);setError('Não foi possível consultar a auditoria.')}
   finally{setBusy(false)}
 }
 useEffect(()=>{if(profile?.active&&profile.role==='admin')void load()},[profile?.id,profile?.active,profile?.role])
 if(!profile?.active||profile.role!=='admin')return <div role="alert" className="card">Acesso exclusivo de administradores ativos.</div>
 return <main className="stack">
   <section className="card stack"><div className="kicker">Administração</div><h1>Central de segurança</h1><p className="muted">Histórico de ações auditadas pelo banco. Não representa todos os ataques, acessos ou bloqueios de bots.</p><div className="grid cols-2"><div className="stat"><div className="l">Eventos exibidos (até 100)</div><strong>{busy?'—':error?'—':events.length}</strong></div><div className="stat"><div className="l">Última consulta</div><strong>{updated||'—'}</strong></div></div><button className="btn ghost" disabled={busy} onClick={()=>void load()}>Atualizar auditoria</button></section>
   <section className="card stack"><h2>Eventos recentes</h2>{error&&<div role="alert" className="alert err">{error}</div>}{busy?<p>Carregando…</p>:!error&&events.length===0?<p>Nenhum evento registrado.</p>:events.map(e=><div key={e.id} className="session-row"><div className="grow"><strong>{e.event_type}</strong><div className="muted">{e.target_table} · {e.actor_role||'Servidor'}</div></div><time dateTime={e.created_at}>{new Date(e.created_at).toLocaleString('pt-BR')}</time></div>)}</section>
 </main>
}
