import {useState} from 'react'
import type {ScheduledPost} from '../types'
import {copyDraft,day,repeatDates} from './editorial'
import {uid,type Workspace} from './workspace'

export default function Repeat({w,posts,tomorrow,change,notify}:{w:Workspace,posts:ScheduledPost[],tomorrow:string,change:(fn:(s:Workspace)=>Workspace)=>void,notify:(s:string)=>void}){
  const [chosen,choose]=useState('')
  const [start,from]=useState(tomorrow)
  const [interval,every]=useState(7)
  const [count,amount]=useState(4)
  const entries=w.campaigns.filter(c=>!c.archived&&!c.trash).flatMap(c=>c.items.filter(d=>!d.trash).map(d=>({c,d})))
  const item=entries.find(({d})=>d.id===chosen)
  if(!entries.length)return null
  const busy=new Set(entries.filter(({d})=>d.network===item?.d.network).map(({d})=>d.when.slice(0,10)))
  for(const p of posts)if(item&&p.networks.includes(item.d.network)&&['scheduled','partial','publishing','published'].includes(p.status))busy.add(day(new Date(p.scheduled_at)))
  const dates=item?repeatDates(item.d,start,interval,count,busy):[]
  const available=dates.filter(date=>date.free)
  return <details className="mk-panel"><summary>Repetir um rascunho no calendário</summary>
    <div className="mk-fields">
      <label className="field">Conteúdo de origem<select value={chosen} onChange={e=>choose(e.target.value)}><option value="">Escolha o rascunho</option>
        {entries.map(({c,d})=><option key={d.id} value={d.id}>{c.name} · {d.network} · {d.title.slice(0,54)}</option>)}</select></label>
      <label className="field">Primeira data<input type="date" min={tomorrow} value={start} onChange={e=>from(e.target.value)}/></label>
      <label className="field">Intervalo<select value={interval} onChange={e=>every(+e.target.value)}><option value={1}>Diário</option><option value={7}>Semanal</option><option value={14}>Quinzenal</option><option value={30}>Mensal</option></select></label>
      <label className="field">Ocorrências<input type="number" min={1} max={12} value={count||''} onChange={e=>amount(+e.target.value)}/></label>
    </div>
    <div className="mk-row">{dates.map(({when,free})=><small key={when}>{when.slice(0,10).split('-').reverse().join('/')} · {free?when.slice(11):'Ignorar'}</small>)}</div>
    <p>Até 12 datas. Dias passados ou ocupados na mesma rede serão ignorados. Revise as cópias e os arquivos antes de agendar.</p>
    <button className="btn gold sm" disabled={!available.length||start<tomorrow} onClick={()=>{
      if(!item)return
      const copies=available.map(({when})=>copyDraft(item.d,uid(),when))
      change(s=>({...s,campaigns:s.campaigns.map(c=>c.id===item.c.id?{...c,items:[...c.items,...copies]}:c)}))
      notify(copies.length+' rascunhos adicionados em '+item.c.name+'. Nenhum envio agendado.')
      choose('')
    }}>Criar cópias ({available.length})</button>
  </details>
}
