import {useState,useRef,useEffect} from 'react'
import {supabase} from '../lib/supabase'
import {copyDraft,warning,themes,day,shift,type Draft} from './editorial'
import type {Campaign,Workspace} from './workspace'
import {uid} from './workspace'

const topics=['Carta do dia','Relacionamentos','Trabalho','Autoconhecimento','Numerologia','Astrologia','Mapa astral','Horóscopo diário','Horóscopo semanal','Cristais','Espiritualidade','Baralho cigano','Prosperidade','Fases da Lua','Datas comemorativas','Depoimentos autorizados','Bastidores','Escolha uma carta','Enquetes','Apresentação profissional','Divulgação de consultas','Tema personalizado']
export default function Assistant({w,change,notify,budget,current,open,reportBudget}:{reportBudget:(n:number)=>void,w:Workspace,change:(fn:(s:Workspace)=>Workspace)=>void,notify:(s:string)=>void,budget?:number,current?:Campaign,open:(c:Campaign)=>void}){
  const [topic,pick]=useState(topics[0]),[brief,write]=useState('')
  const [pages,count]=useState(4)
  const [amount,size]=useState(1)
  const [progress,show]=useState('')
  const [busy,working]=useState(false)
  const [remaining,left]=useState(budget)
  const abort=useRef<AbortController>()
  const mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;abort.current?.abort()}},[])
  useEffect(()=>{left(budget)},[budget])
  const upcoming=(current?.items||[]).filter(d=>!d.trash&&Date.parse(d.when)>Date.now()).sort((a,b)=>a.when.localeCompare(b.when))
  const total=Math.min(upcoming.length,Math.max(0,remaining||0),10)
  const batch=upcoming.slice(0,amount)
  const limited=amount>total||amount<1||!Number.isInteger(amount)
  const [made,created]=useState('')
  const result=w.campaigns.find(c=>c.id===made)
  async function build(){
    if(limited||busy||!current)return
    if(/[<>@]|https?:|www\.|\d{7}/i.test(brief)||warning(brief||topic)||topic==='Tema personalizado'&&!brief.trim()){
      notify('Confira o pedido. Use um tema sem dados pessoais, links ou promessas de resultado.');return
    }
    if(!confirm('Preparar '+amount+' peça(s) usando até '+amount+' tentativa(s) de IA? O pedido será enviado ao serviço de IA. Cada peça será salva em uma nova campanha para revisão.'))return
    const ctrl=new AbortController()
    abort.current=ctrl
    working(true);show('Preparando campanha…')
    const id=uid(),name=topic+' · '+current.name.slice(0,52)
    const titles:string[]=[]
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw Error('Entre novamente para continuar.')
      for(const [i,d] of batch.entries()){
        if(ctrl.signal.aborted)break
        show('Gerando '+(i+1)+' de '+amount+'…')
        const order=topic+'. Parte '+(i+1)+' de '+amount+'. '+brief.trim()
        const response=await fetch('/api/helena',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
          redirect:'error',signal:ctrl.signal,body:JSON.stringify({slug:d.slug,goal:d.goal,network:d.network,theme:d.theme||current.theme,tone:w.brand.tone||'Natural',pages,brief:order})})
        if(!response.ok)throw Error(response.status===429?'Franquia atingida.':'A geração foi interrompida.')
        const {piece,left:balance}=await response.json()
        if(!mounted.current||ctrl.signal.aborted)break
        left(balance);reportBudget(balance)
        if(!piece||piece.pages?.length!==pages||titles.includes(piece.title)||[piece.caption,piece.script,...piece.pages].some(v=>!v||warning(v)))throw Error('A IA devolveu uma peça repetida ou incompleta.')
        titles.push(piece.title)
        const draft:Draft={...copyDraft(d,uid()),...piece,category:topic,media:undefined,weights:undefined,pageStyles:[],caption:[w.brand.audience,piece.caption,w.brand.name].filter(Boolean).join('\n\n')}
        change(s=>({...s,campaigns:i===0?[{id,name,theme:current.theme,items:[draft]},...s.campaigns]:
          s.campaigns.map(c=>c.id===id?{...c,items:[...c.items,draft]}:c)}))
        created(id)
      }
      show(titles.length+' peças preparadas. Confira os textos e as datas antes de agendar.')
    }catch(e){if(mounted.current)show((ctrl.signal.aborted?'Geração pausada.':e instanceof Error?e.message:'Falha na geração.')+' Peças preservadas nesta rodada: '+titles.length+'.')}
    finally{if(mounted.current)working(false)}
  }
  return <section className="mk-panel stack">
    <div className="kicker">Helena · Campanha com IA</div>
    {!current||!upcoming.length?<p>Crie ou abra no Planner uma campanha com datas futuras para usar como base.</p>:<>
    <p>Usar as cartas, redes e datas de <strong>{current.name}</strong> para criar uma alternativa. Os originais continuam disponíveis. Nenhum envio automático.</p>
    <fieldset className="mk-fields" disabled={busy}>
      <label className="field">Categoria<select value={topic} onChange={e=>pick(e.target.value)}>{topics.map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="field">Peças · até {total}<input type="number" min="1" max={total} value={amount||''} onChange={e=>size(+e.target.value)}/></label>
      <label className="field">Páginas por peça<select value={pages} onChange={e=>count(+e.target.value)}>{Array.from({length:9},(_,i)=><option key={i}>{i+2}</option>)}</select></label>
    </fieldset>
    <label className="field">Pedido para a Helena<textarea rows={3} maxLength={220} disabled={busy} placeholder="Quero uma sequência acolhedora sobre recomeços, com perguntas para o público." value={brief} onChange={e=>write(e.target.value)}/></label>
    <small>Envie somente orientações editoriais. Não inclua informações de clientes. Confira datas, fatos e autorizações antes de usar a resposta.</small>
    {!limited&&<small>{batch[0].when.slice(0,10).split('-').reverse().join('/')} a {batch[batch.length-1].when.slice(0,10).split('-').reverse().join('/')} · {amount} tentativa(s)</small>}
    <div className="mk-row">{busy?<button className="btn sm ghost" onClick={()=>abort.current?.abort()}>Interromper</button>:<button className="btn gold sm" disabled={limited} onClick={build}>Gerar campanha alternativa</button>}
      {result&&!busy&&<button className="btn sm" onClick={()=>open(result)}>Revisar campanha gerada</button>}</div>
    {progress&&<p role="status">{progress}</p>}
    </>}
  </section>
}

export function Notices({w,open}:{w:Workspace,open:(c:Campaign,d:Draft)=>void}){
  const today=day(new Date())
  const list=w.campaigns.filter(c=>!c.trash&&!c.archived).flatMap(c=>{
    const future=c.items.filter(d=>!d.trash&&Date.parse(d.when)>Date.now()).sort((a,b)=>a.when.localeCompare(b.when))
    if(!future.length)return []
    const pending=future.filter(d=>!d.approved)
    return [{c,pending:pending.length,next:pending[0]||future[0],ending:future[future.length-1].when.slice(0,10)<=shift(today,1)}]
  })
  return <section className="mk-panel stack"><h3>Revisões e vencimentos</h3>{!list.length&&<p>Sem campanhas futuras ativas.</p>}
    {list.map(({c,next,pending,ending})=><div key={c.id} className="mk-row">
      <strong>{c.name}</strong><small>{themes[c.theme]} · {pending} por aprovar {ending?'· termina até amanhã':''}</small>
      <button className="btn ghost sm" onClick={()=>open(c,next)}>Ver rascunho</button>
    </div>)}</section>
}
