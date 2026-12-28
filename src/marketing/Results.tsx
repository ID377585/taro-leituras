import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {guidance,total,recommendChannel,type Report} from './strategy'
import {download} from './Collections'
import type {Workspace} from './workspace'
const money=(value:number)=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const percent=(a:number,b:number)=>b?(100*a/b).toFixed(1).replace('.',',')+'%':'—'
const cell=(s:string|number)=>'"'+String(s).replace(/^[\s=+@-]/,"'$&").replace(/"/g,'""')+'"'
export default function Results({w,compact=false,apply}:{w:Workspace,compact?:boolean,apply?:(channel:string)=>void}){
  const [days,period]=useState(0)
  const [report,put]=useState<Report>()
  const [error,fail]=useState(false)
  const [count,refresh]=useState(0)
  const [campaign,group]=useState('')
  const [filter,choose]=useState('')
  useEffect(()=>{
    let alive=true
    put(undefined);fail(false)
    supabase.rpc('studio_growth',{period_days:days}).then(({data,error})=>{
      if(!alive)return
      if(error||!Array.isArray(data?.rows))fail(true)
      else put(data)
    })
    return ()=>{alive=false}
  },[days,count])
  if(error)return <button className="btn ghost" onClick={()=>refresh(count+1)}>Relatório indisponível · tentar novamente</button>
  if(!report)return <p role="status">Consultando reservas e agenda…</p>
  const b=w.brand
  const {remaining,count:needed,tips}=guidance(report,b)
  const suggestion=recommendChannel(report.rows)
  const labels=new Map(w.campaigns.flatMap(c=>c.items.map(d=>[d.id,c.name+' · '+d.title] as const)))
  const selected=w.campaigns.find(c=>c.id===campaign)
  const tokens=new Set(selected?.items.map(d=>d.id))
  const details=new Map(w.campaigns.flatMap(c=>c.items.map(d=>[d.id,d] as const)))
  const rows=report.rows.filter(r=>(!filter||filter===r.channel)&&(!selected||tokens.has(r.piece)))
  const attributed=total(rows.filter(r=>labels.has(r.piece)))
  const t=total(rows)
  const by=(kind:'category'|'slug')=>{
    const groups=new Map<string,typeof rows>()
    for(const row of rows){
      const draft=details.get(row.piece)
      if(!draft)continue
      const name=kind==='category'?draft.category||({area_love:'Relacionamentos',area_career:'Trabalho',area_spiritual:'Autoconhecimento'}[draft.theme||'area_love']):draft.slug.replaceAll('-',' ')
      groups.set(name,[...groups.get(name)||[],row])
    }
    return Array.from(groups,([name,parts])=>({name,...total(parts)})).sort((a,b)=>b.gross-a.gross||b.hits-a.hits)
  }
  const header=['Origem','Conteúdo','Visitas','Reservas','Pagas','Estornos','Canceladas','Bruto (R$)']
  const table=rows.map(r=>[r.channel,labels.get(r.piece)||r.piece||'Sem atribuição',r.hits,r.requests,r.paid,r.refunds,r.canceled,money(r.gross)])
  return <section className="stack mk-report">
    <div className="mk-row"><h3>{compact?'Helena · Estratégia do mês':'Conversões e receita'}</h3>
      {!compact&&<><select aria-label="Período" value={days} onChange={e=>{period(+e.target.value);choose('')}}>
        <option value={0}>Mês atual</option>{[7,30,90].map(n=><option key={n} value={n}>Últimos {n} dias</option>)}
      </select>
      <select aria-label="Filtrar campanha" value={campaign} onChange={e=>group(e.target.value)}><option value="">Todas as campanhas</option>
        {w.campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Origem" value={filter} onChange={e=>choose(e.target.value)}><option value="">Todas as origens</option>
        {[...new Set(report.rows.map(r=>r.channel))].map(s=><option key={s}>{s}</option>)}</select></>}
      <button className="btn sm ghost" onClick={()=>refresh(count+1)}>Atualizar</button>
    </div>
    <small>{report.since} a {report.until} · São Paulo · Reservas criadas no período e situação atual de pagamento. Bruto em reais de reservas pagas, antes das taxas.</small>
    <div className="mk-stats">{[[t.hits,'Visitas aos links'],[t.requests,'Reservas'],[t.paid,'Pagas'],[money(t.gross),'Bruto']].map(([n,k])=><div key={k}><strong>{n}</strong>{k}</div>)}</div>
    <p>Reservas pagas · {percent(t.paid,t.requests)} · {t.refunds} estornos · {t.canceled} cancelamentos</p>
    {!compact&&<div className="mk-advice"><strong>Funil das peças identificadas</strong>
      <p>{attributed.hits} visitas · {attributed.requests} reservas · {attributed.paid} pagas · {money(attributed.gross)}</p>
      <small>Reservas por visita · {percent(attributed.requests,attributed.hits)}. Ticket médio pago · {attributed.paid?money(attributed.gross/attributed.paid):'—'}. Visitas e reservas são contadas no período e podem ocorrer em datas diferentes.</small>
    </div>}
    {!filter&&!selected&&<><small>Bruto nos {days||Number(report.until.slice(-2))} dias anteriores a este período · {money(report.previous)}. Horários livres nos próximos 7 dias, a partir de amanhã · {report.slots}.</small>
      {!days&&b.goal>0&&<><progress max={b.goal*100} value={Math.min(t.gross,b.goal*100)}/>
        <strong>{percent(t.gross,b.goal*100)} da meta de {money(Math.round(b.goal*100))} · {remaining?'Faltam '+money(remaining)+(needed?' ou '+needed+' consultas pelo preço de referência.':''):'Meta atingida.'}</strong></>}
      <div className="mk-advice"><div className="kicker">Recomendações da Helena</div>{tips.map(x=><p key={x}>{x}</p>)}
        {suggestion?<><p>Teste {suggestion.channel} na próxima campanha. São {suggestion.paid} pagamentos em {suggestion.requests} reservas. A estimativa ajustada pela média do perfil é {percent(suggestion.score,1)}.</p>
          {apply&&<button className="btn sm" onClick={()=>apply(suggestion.channel)}>Usar canal no próximo plano</button>}</>
          :<p>Ainda não há vantagem clara entre os canais. Alterne as redes até ter pelo menos cinco reservas em cada uma de duas redes.</p>}
      </div></>}
    {!compact&&<>
      {(['category','slug'] as const).map(kind=><details key={kind} className="mk-panel">
        <summary>Receita por {kind==='category'?'categoria':'carta'}</summary>
        <small>Com base nos rascunhos atuais que têm atribuição no período.</small>
        {by(kind).length?by(kind).map(x=><p key={x.name}><strong>{x.name}</strong> · {money(x.gross)} · {x.hits} visitas · {x.requests} reservas · {x.paid} pagas</p>):<p>Sem atribuições no período.</p>}
      </details>)}
      {rows.length?<div className="mk-table"><table><thead><tr>{header.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
        {table.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>:<p>Sem dados para a seleção.</p>}
      <small>Visitas aproximadas à plataforma pelos novos links, uma por sessão e peça neste navegador. A origem é informada pelo link. Atribuição não comprova causalidade. Somente reservas vinculadas a horários entram no relatório.</small>
      <div className="mk-row"><button className="btn sm" onClick={()=>download(new Blob(['\uFEFF'+[header,...table].map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'resultados-'+report.until+'.csv')}>CSV para Excel</button>
      <button className="btn ghost sm" onClick={()=>window.print()}>Imprimir ou salvar PDF</button></div>
    </>}
  </section>
}
