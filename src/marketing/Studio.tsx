import {editorialSuggestion} from './editorial'
import Academy from './Academy'
import Results from './Results'
import {video,slides,inspectMovie} from './video'
import {useEffect,useRef,useState} from 'react'
import type {ScheduledPost} from '../types'
import {supabase} from '../lib/supabase'
import {compose,day,shift,freeDays,goals,networks,plan,summary,themes,tracked,warning,type Card,type Brand,type Draft,type Theme} from './editorial'
import {renderCover,jpeg} from './art'
import './studio.css'

function read<T>(key:string,fallback:T):T{
  try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}
}
export default function Studio({owner,name,posts,onReview}:{owner:string,name:string,posts:ScheduledPost[],onReview:(d:Draft,file:File)=>void}){
  const key='taro:studio:1:'+owner
  const [b,setBrand]=useState<Brand>(()=>read(key,{name,service:'Consulta individual de tarô',url:'',theme:'area_love',hour:'12:00',color:'#45305d',goal:0,price:0}))
  const [drafts,setDrafts]=useState<Draft[]>(()=>read(key+':drafts',[]))
  const [cards,setCards]=useState<Card[]>([])
  const [start,setStart]=useState(shift(day(new Date()),1))
  const [count,setCount]=useState(7)
  const [net,setNet]=useState('')
  const [slots,setSlots]=useState<number|null>(null)
  const [msg,setMsg]=useState('')
  const [idx,select]=useState(0)
  const [voice,setVoice]=useState<File>()
  const [ready,setReady]=useState(false)
  const [audioURL,setAudioURL]=useState('')
  const [videoURL,setVideoURL]=useState('')
  const [check,setCheck]=useState('')
  const [movie,setMovie]=useState<File>()
  const generation=useRef(0)
  useEffect(()=>{
    const url=voice?URL.createObjectURL(voice):''
    setAudioURL(url)
    return ()=>{if(url)URL.revokeObjectURL(url)}
  },[voice])
  useEffect(()=>{
    const url=movie?URL.createObjectURL(movie):''
    setVideoURL(url)
    return ()=>{if(url)URL.revokeObjectURL(url)}
  },[movie])
  const [speed,setSpeed]=useState(0)
  const [tab,setTab]=useState('Planner')
  const [generating,setGenerating]=useState('')
  const [proposal,propose]=useState<{draft:Draft,caption:string,source:string}|null>(null)
  const [variant,changeVariant]=useState(0)
  const [rolling,setRolling]=useState(false)
  const [week,setWeek]=useState<string[]>([])
  const [offset,setOffset]=useState(0)
  const [cardError,setError]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const prompter=useRef<HTMLDivElement>(null)
  const d=drafts[idx]
  useEffect(()=>{generation.current++;setVoice(undefined)},[idx,d?.slug,d?.script,d?.title])
  useEffect(()=>setMovie(undefined),[voice,idx,d?.slug,d?.script,d?.title,b])
  const stats=summary(posts,new Date())
  const card=cards.find(c=>c.slug===d?.slug)
  function update(change:Partial<Draft>){setDrafts(drafts.map((v,i)=>i===idx?{...v,...change}:v))}
  useEffect(()=>{
    let active=true
    supabase.from('cards').select('name,slug,area_love,area_career,area_spiritual,light_short').order('slug').then(({data,error})=>{
      if(active){setCards(data||[]);setError(!!error||!data?.length)}
    })
    const now=Date.now()
    supabase.from('consultation_slots').select('id',{count:'exact',head:true}).eq('practitioner_id',owner).eq('is_active',true).eq('is_bookable',true)
      .gte('starts_at',new Date(now).toISOString()).lt('starts_at',new Date(now+7*86400000).toISOString()).then(r=>{if(active)setSlots(r.count)})
    return ()=>{active=false}
  },[owner])
  useEffect(()=>{
    try{localStorage.setItem(key,JSON.stringify(b));localStorage.setItem(key+':drafts',JSON.stringify(drafts))}
    catch{setMsg('O navegador bloqueou o salvamento local. Exporte seus rascunhos.')}
  },[b,drafts,key])
  useEffect(()=>{
    setReady(false)
    if(!d||!canvas.current||tab!=='Planner')return
    let live=true
    const off=document.createElement('canvas')
    renderCover(off,b,d,d.network==='tiktok').then(()=>{
      if(!live||!canvas.current)return
      const target=canvas.current
      target.width=off.width;target.height=off.height
      target.getContext('2d')!.drawImage(off,0,0);setReady(true)
    }).catch(()=>{if(live)setMsg('Arte indisponível. Verifique a imagem da carta.')})
    return ()=>{live=false}
  },[d?.slug,d?.title,d?.network,b,tab])
  useEffect(()=>{
    if(!speed)return
    const t=setInterval(()=>{const el=prompter.current
      if(!el||el.scrollTop+el.clientHeight>=el.scrollHeight-1)setSpeed(0)
      else el.scrollTop+=1
    },1000/speed)
    return ()=>clearInterval(t)
  },[speed])
  useEffect(()=>{
    let alive=true
    const refresh=()=>supabase.from('helena_plans').select('enabled,next_week,channel,theme,local_hour,timezone').eq('owner_id',owner).maybeSingle().then(({data})=>{
      if(!alive||!data?.enabled)return
      setRolling(true)
      setWeek(data.next_week||[])
      if(data.timezone!==Intl.DateTimeFormat().resolvedOptions().timeZone){setWeek([]);setMsg('O fuso da rotina mudou. Pause e reative para usar o horário deste navegador.');return}
      setNet(data.channel)
      setBrand(prev=>({...prev,theme:data.theme,hour:data.local_hour.slice(0,5)}))
    })
    void refresh()
    const tick=setInterval(()=>{
      supabase.from('helena_plans').select('enabled,next_week,timezone').eq('owner_id',owner).maybeSingle().then(({data})=>{
        if(!alive||!data)return
        setRolling(data.enabled)
        setWeek(data.enabled&&data.timezone===Intl.DateTimeFormat().resolvedOptions().timeZone?data.next_week:[])
      })
    },300000)
    return ()=>{alive=false;clearInterval(tick)}
  },[owner])
  async function toggleWeek(){
    const tz=Intl.DateTimeFormat().resolvedOptions().timeZone
    if(!rolling&&!['America/Sao_Paulo','America/Manaus','America/Rio_Branco','America/Noronha','UTC'].includes(tz)){
      setMsg('Fuso ainda não disponível no planejamento do servidor. Use o planner local.');return
    }
    const {error}=rolling?await supabase.from('helena_plans').update({enabled:false}).eq('owner_id',owner):await supabase.from('helena_plans').upsert({owner_id:owner,enabled:!rolling,theme:b.theme,channel:net,local_hour:b.hour,timezone:tz},{onConflict:'owner_id'})
    if(error){setMsg('Não foi possível alterar a rotina do servidor. O planner local continua disponível.');return}
    setWeek([]);setRolling(!rolling)
    setMsg(rolling?'Planejamento pausado. Os posts já agendados foram mantidos.':'Rotina ativada. O servidor atualiza as lacunas a cada hora. Volte para gerar e revisar os textos.')
  }
  function suggestLocal(reason=''){
    const caption=card&&editorialSuggestion(d,card,b.theme,variant)
    if(!caption||warning(caption+'\n\n'+b.name)){
      propose(null);setMsg('Confira a carta e o texto antes de gerar a sugestão.');return
    }
    propose({draft:d,caption,source:'Sugestão editorial local'})
    changeVariant(v=>v+1)
    setMsg(reason)
  }
  async function rewrite(){
    setGenerating('Preparando sugestão…');propose(null)
    try{
      const {data,error}=await supabase.functions.invoke('helena-marketing',{body:{operation:'copy',network:d.network,theme:b.theme,goal:d.goal,slug:d.slug}})
      if(error){
        const status=error.context?.status
        suggestLocal(status===409?'IA não configurada neste perfil. Veja a alternativa local.':status===429?'Cota da IA atingida. Veja a alternativa local.':'IA indisponível. Veja a alternativa local.')
        return
      }
      if(!data?.caption||warning(data.caption+'\n\n'+b.name))throw Error()
      propose({draft:d,caption:data.caption,source:'Sugestão da IA'})
      setMsg('')
    }catch{suggestLocal('A IA não retornou uma legenda válida. Veja a alternativa local.')}
    finally{setGenerating('')}
  }
  async function narrate(){
    const version=generation.current
    setGenerating('Gerando voz…')
    try{
      const text=slides(d).join(' ')
      if(text.length>320||warning(text))throw Error('Revise o roteiro. Use até 320 caracteres nos quadros.')
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw Error('Entre novamente para gerar a voz.')
      const res=await fetch('/api/narracao',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
        redirect:'error',body:JSON.stringify({text}),signal:AbortSignal.timeout(25000)})
      if(res.status===422)throw Error('Encurte o roteiro para caber em 29 segundos.')
      if(!res.ok||!res.headers.get('content-type')?.includes('audio/wav'))throw Error('Voz indisponível. Você pode anexar seu próprio áudio.')
      const wav=await res.blob()
      if(version!==generation.current)return
      setVoice(new File([wav],'voz-pt.wav',{type:'audio/wav'}))
      setMsg('Ouça a narração antes de exportar.')
    }catch(e){setMsg(e instanceof Error?e.message:'Falha ao gerar voz.')}
    finally{setGenerating('')}
  }
  async function exportVideo(){
    setGenerating('Gravando… Mantenha a aba visível.')
    const version=generation.current
    try{const file=await video(b,d,voice);if(generation.current!==version)return
      setCheck('Verificando neste dispositivo…');setMovie(file)
      const message=await inspectMovie(file,!!voice).catch(e=>e instanceof Error?e.message:'Confira o vídeo na prévia.')
      if(generation.current===version){setCheck(message);setMsg('Vídeo gerado. Revise antes de compartilhar.')}}
    catch(e){setMsg(e instanceof Error?e.message:'Não foi possível exportar o vídeo.')}
    finally{setGenerating('')}
  }
  const available=freeDays(week,posts,net,day(new Date()))
  function generate(useWeek=false){
    const next=useWeek?plan(b,cards,shift(day(new Date()),1),7,posts,net,offset)
      .filter(x=>available.includes(x.when.slice(0,10)))
      :plan(b,cards,start,count,posts,net,offset)
    if(!next.length){setMsg('Não há pautas livres para esta seleção. Confira a data, o horário e os posts existentes.');return}
    if(drafts.length&&!confirm('Substituir os rascunhos locais? Os agendamentos serão mantidos.'))return
    setDrafts(next);select(0);setOffset((offset+1)%10)
    setMsg(next.length+' rascunhos criados. '+((useWeek?7:count)-next.length)+' dias omitidos por conflito ou repetição. Revise cada peça antes de agendar.')
  }
  function download(blob:Blob,filename:string){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  async function cover(review:boolean){
    try{
      const file=await jpeg(canvas.current!)
      if(review)onReview({...d,title:d.title+' · '+card?.name},file)
      else download(file,d.slug+'-'+d.network+'.jpg')
    }catch{setMsg('Não foi possível preparar a imagem.')}
  }
  const tip=d&&warning(d.caption+' '+d.title)
  const url=d&&tracked(b.url,d.network,d.slug,d.when.slice(0,10))
  return <section className="card stack studio">
    <div className="mk-stats">{[[stats.pending,'Horários futuros'],[7-stats.gaps.length,'Dias cobertos de 7'],[stats.alerts.length,'Para revisar'],[stats.published,'Com retorno de envio']].map(([n,l])=><div key={l}><strong>{n}</strong>{l}</div>)}</div>
    <div className="mk-advice"><div className="kicker">Helena · Planejamento assistido</div>
      {stats.alerts.length>0?<p role="alert">Confira os envios atrasados ou incompletos antes de repetir uma publicação.</p>:null}
      <p>{stats.gaps.length?'Dias sem agendamento futuro nesta semana móvel: '+stats.gaps.map(k=>k.slice(8)+'/'+k.slice(5,7)).join(', ')+'.':'Há conteúdo agendado para os próximos sete dias.'} {slots!==null&&(slots?slots+' horários marcados como reserváveis nos próximos 7 dias. Confira a agenda antes de divulgar.':'Sem horários reserváveis nos próximos 7 dias. Prefira conteúdos educativos.')}</p>
      <small>Inclui horários importados. Confira a programação no Metricool. Rascunhos e marca ficam neste navegador por perfil.</small>
    </div>
    <div className="mk-row">{['Planner','Minha marca','Plano de crescimento','Resultados','Aprender'].map(t=><button key={t} className={'btn sm '+(tab===t?'':'ghost')} aria-pressed={tab===t} onClick={()=>{setTab(t);setSpeed(0);setMsg('')}}>{t}</button>)}</div>
    {tab==='Minha marca'&&<div className="mk-fields">
      <label className="field">Assinatura<input maxLength={65} value={b.name} onChange={e=>setBrand({...b,name:e.target.value})}/></label>
      <label className="field">Serviço<input maxLength={70} value={b.service} onChange={e=>setBrand({...b,service:e.target.value})}/></label>
      <label className="field">Página de consultas (https)<input type="url" value={b.url} onChange={e=>setBrand({...b,url:e.target.value})}/>{b.url&&!tracked(b.url,'instagram','carta',start)&&'Informe um link HTTPS válido.'}</label>
      <label className="field">Cor da arte<select value={b.color} onChange={e=>setBrand({...b,color:e.target.value})}>{Object.entries({'#45305d':'Ametista','#193783':'Azul royal','#15594c':'Esmeralda','#292632':'Ônix'}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <small>Gere novas legendas após mudar a marca. Confira se o link do perfil está atualizado.</small>
    </div>}
    {tab==='Plano de crescimento'&&<div className="mk-fields">
      <label className="field">Meta bruta mensal (R$)<input type="number" min="0" value={b.goal} onChange={e=>setBrand({...b,goal:Math.max(0,+e.target.value)})}/></label>
      <label className="field">Valor por consulta (R$)<input type="number" min="0" value={b.price} onChange={e=>setBrand({...b,price:Math.max(0,+e.target.value)})}/></label>
      <p>{b.goal&&b.price?Math.ceil(b.goal/b.price)+' consultas pagas por mês, cerca de '+Math.ceil(b.goal/b.price/4.33)+' por semana. Simulação antes de custos.':'Preencha os dois valores para simular a meta.'}</p>
    </div>}
    {tab==='Resultados'&&<Results/>}
    {tab==='Aprender'&&<Academy/>}
    {tab==='Planner'&&<>
      <div className="mk-fields">
        <label className="field">Campanha<select value={b.theme} onChange={e=>setBrand({...b,theme:e.target.value as Theme})}>{Object.entries(themes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="field">Início<input type="date" min={day(new Date())} value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label className="field">Hora local<input type="time" value={b.hour} onChange={e=>setBrand({...b,hour:e.target.value})}/></label>
        <label className="field">Duração<select value={count} onChange={e=>setCount(+e.target.value)}>{[1,7,10,30].map(n=><option key={n} value={n}>{n} dia{n>1?'s':''}</option>)}</select></label>
        <label className="field">Canal<select value={net} onChange={e=>setNet(e.target.value)}><option value="">Alternar redes</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      <div className="mk-row"><button className="btn gold" disabled={!cards.length||!start||start<day(new Date())||!b.hour} onClick={()=>generate()}>Criar plano</button>
        {!!drafts.length&&<button className="btn ghost sm" onClick={()=>download(new Blob([JSON.stringify(drafts,null,2)],{type:'application/json'}),'planner.json')}>Exportar roteiros</button>}
        <small>{cardError?'Erro ao consultar cartas. Atualize a página.':cards.length?cards.length+' cartas disponíveis':'Carregando cartas…'}</small>
      </div>
      <div className="mk-row">
        <button className="btn ghost sm" disabled={!rolling&&!b.hour} onClick={toggleWeek}>{rolling?'Pausar planejamento':'Ativar planejamento semanal'}</button>
        {rolling&&<button className="btn sm" disabled={!available.length||!cards.length} onClick={()=>generate(true)}>Preparar dias livres ({available.length})</button>}
        <small>A contagem combina a fila interna e os horários importados para os sete dias a partir de amanhã. Revise antes de enviar. Para mudar a rotina, pause e ative com os novos dados.</small>
      </div>
      {generating&&<p role="status">{generating}</p>}
      {d&&<div className="mk-grid">
        <div className="mk-list">{drafts.map((p,i)=><button key={i} aria-pressed={idx===i} onClick={()=>{select(i);setSpeed(0);setMsg('');if(prompter.current)prompter.current.scrollTop=0}}>
          <small>{p.when.slice(8,10)}/{p.when.slice(5,7)} · {p.network} · {p.goal}</small>{p.title}</button>)}</div>
        <div className="stack">
          <div className="mk-fields"><label className="field">Carta<select value={d.slug} onChange={e=>update(compose(b,cards.find(c=>c.slug===e.target.value)!,d.when.slice(0,10),d.network,idx,d.goal))}>{cards.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
          <label className="field">Objetivo<select value={d.goal} onChange={e=>card&&update(compose(b,card,d.when.slice(0,10),d.network,idx,e.target.value))}>{goals.map(g=><option key={g}>{g}</option>)}</select></label></div>
          <small>Trocar carta ou objetivo recria o texto e o roteiro.</small>
          <label className="field">Capa<textarea rows={2} maxLength={100} value={d.title} onChange={e=>update({title:e.target.value})}/></label>
          <label className="field">Legenda<textarea rows={8} value={d.caption} onChange={e=>update({caption:e.target.value})}/></label>
          <div className="mk-row">
            <button disabled={!!generating||!card} className="btn ghost sm" onClick={()=>suggestLocal()}>Sugerir legenda local</button>
            <button disabled={!!generating} className="btn ghost sm" onClick={rewrite}>Sugerir legenda com IA</button>
          </div>
          <small>A opção local funciona sem API. A IA recebe apenas carta, tema, objetivo e rede. A legenda atual só muda se você aceitar.</small>
          {proposal?.draft===d&&<div className="mk-advice"><strong>{proposal.source}</strong><p style={{whiteSpace:'pre-line'}}>{proposal.caption}</p>
            <button className="btn sm" onClick={()=>{update({caption:proposal.caption+'\n\n'+b.name});propose(null)}}>Usar sugestão</button>
            <button className="btn ghost sm" onClick={()=>propose(null)}>Descartar</button>
          </div>}
          {url&&<label className="field">Link de campanha<input readOnly value={url} onFocus={e=>e.target.select()}/></label>}
          <details><summary>Roteiro e teleprompter</summary>
            <textarea aria-label="Roteiro" rows={5} value={d.script} onChange={e=>update({script:e.target.value})}/>
            <div className="mk-prompt" ref={prompter}>{d.script}</div>
            <div className="mk-row">{[0,20,35,50].map((v,i)=><button key={v} className="btn ghost sm" onClick={()=>{if(v&&!speed&&prompter.current)prompter.current.scrollTop=0;setSpeed(v)}}>{['Parar','Lento','Normal','Rápido'][i]}</button>)}</div>
          </details>
        </div>
        <div className="stack">
          <canvas ref={canvas} aria-label="Prévia da capa" style={{visibility:ready?'visible':'hidden'}}/>
          <button className="btn ghost sm" disabled={!ready} onClick={()=>cover(false)}>Baixar JPG</button>
          <details><summary>Vídeo vertical · até 30 s</summary>
            <ol>{slides(d).map(x=><li key={x}>{x}</li>)}</ol>
            <small>A voz sintética usa o texto dos quadros acima. Evite informações pessoais.</small>
            <button className="btn ghost sm" type="button" disabled={!ready||!!generating||!!warning(d.script)} onClick={narrate}>Gerar voz em português</button>
            <label className="field">Ou anexar sua narração
              <input key={idx+d.slug+d.script+d.title} disabled={!!generating} type="file" accept="audio/*" onChange={e=>setVoice(e.target.files?.[0])}/>
            </label>
            <small>{voice?'Narração selecionada · '+voice.name:'Sem narração'} · MP4 ou WebM conforme o navegador. O áudio fica neste dispositivo.</small>
            {audioURL&&<div><audio controls preload="metadata" src={audioURL} style={{maxWidth:'100%'}}/><button className="btn ghost sm" disabled={!!generating} onClick={()=>setVoice(undefined)}>Remover áudio</button></div>}
            <button className="btn ghost sm" disabled={!ready||!!generating||!!warning(d.script)} onClick={exportVideo}>Gerar vídeo</button>
            {movie&&videoURL&&<div className="stack">
              <small role="status">{check}</small>
              <video src={videoURL} controls playsInline style={{maxHeight:350,maxWidth:'100%'}}/>
              <a className="btn gold" download={movie.name} href={videoURL}>Baixar vídeo · {movie.name.split('.').pop()?.toUpperCase()}</a>
              {typeof navigator.canShare==='function'&&navigator.canShare({files:[movie]})&&<button className="btn ghost" onClick={()=>navigator.share({files:[movie]}).catch(()=>setMsg('Compartilhamento não concluído.'))}>Salvar ou compartilhar</button>}
            </div>}
          </details>
          {tip&&<span role="alert">{tip}</span>}
          {d.network==='tiktok'?<p>Baixe e revise o vídeo. Para enviar, use Agendar vídeo no TikTok em Contas de publicação, se habilitado.</p>:<button className="btn gold" disabled={!ready||!!tip||!card||!d.title.trim()||!d.caption.trim()} onClick={()=>cover(true)}>Revisar e agendar</button>}
        </div>
      </div>}
    </>}
    {msg&&<p role="status">{msg}</p>}
  </section>
}
