import {lazy,Suspense} from 'react'
import Assistant,{Notices} from './Assistant'
import Usage from './Usage'
import Repeat from './Repeat'
import Recorder from './Recorder'
import {prepare,tones,personalize,audit} from './strategy'
import {contentKey,timeSlots} from './editorial'
const Editor=lazy(()=>import('./Editor'))
import {Collection,Identity,Versions,download} from './Collections'
import {useWorkspace,assetFile,uid,type Campaign,type Asset} from './workspace'
import {editorialSuggestion,windowDays,retime,replan} from './editorial'
import Academy from './Academy'
import Results from './Results'
import {video,slides,inspectMovie,sceneCaptions} from './video'
import {useEffect,useRef,useState} from 'react'
import type {ScheduledPost} from '../types'
import {supabase} from '../lib/supabase'
import {compose,day,shift,freeDays,goals,networks,plan,summary,themes,tracked,warning,type Card,type Brand,type Draft,type Theme} from './editorial'
import {renderCover,jpeg} from './art'
import './studio.css'

export default function Studio({cloud,owner,name,posts,onReview,calendar,history,accounts}:{cloud:ReturnType<typeof useWorkspace>,owner:string,name:string,posts:ScheduledPost[],onReview:(d:Draft,file:File)=>void,calendar:(edit:(cid:string,id:string,date?:string)=>void)=>React.ReactNode,history:React.ReactNode,accounts:React.ReactNode}){
  const {w,change}=cloud
  const b=w.brand
  const setBrand=(brand:Brand)=>change(s=>({...s,brand}))
  const [selected,pick]=useState('')
  const [campaignName,rename]=useState('')
  const current=w.campaigns.find(c=>!c.trash&&!c.archived&&c.id===selected)||w.campaigns.find(c=>!c.trash&&!c.archived)
  const drafts=current?.items.filter(x=>!x.trash)||[]
  const [now,tick]=useState(()=>new Date())
  useEffect(()=>{const t=setInterval(()=>tick(new Date()),30000);return ()=>clearInterval(t)},[])
  const today=day(now),tomorrow=shift(today,1)
  const [cards,setCards]=useState<Card[]>([])
  const [start,setStart]=useState(shift(day(new Date()),1))
  const [times,customize]=useState(()=>Array.from({length:7},()=>({active:true,first:'',second:''})))
  const [count,setCount]=useState(7)
  const [net,setNet]=useState('')
  const [slots,setSlots]=useState<number|null>(null)
  const [msg,setMsg]=useState('')
  const [itemId,select]=useState('')
  const idx=Math.max(0,drafts.findIndex(x=>x.id===itemId))
  const [inspected,approveVideo]=useState(false)
  const [batch,setBatch]=useState('')
  const [past,undoStack]=useState<Draft[]>([])
  const [future,redoStack]=useState<Draft[]>([])
  const [voice,setVoice]=useState<File>()
  const uploaded=useRef(new Set<string>())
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
  const [budget,setBudget]=useState<number>()
  const [generating,setGenerating]=useState('')
  useEffect(()=>{
    let alive=true
    if(tab==='Helena')void supabase.rpc('studio_ai_budget',{consume:false}).then(({data,error})=>{
      if(alive)setBudget(!error&&Number.isInteger(data)?data:undefined)
    })
    return ()=>{alive=false}
  },[tab,owner])
  const [proposal,propose]=useState<{draft:Draft,caption:string,source:string,piece?:Pick<Draft,'title'|'caption'|'script'|'pages'>}|null>(null)
  const [variant,changeVariant]=useState(0)
  const [rolling,setRolling]=useState(false)
  const [routine,configure]=useState<{theme:Theme,hour:string,net:string,tz:string}>()
  const [offset,setOffset]=useState(0)
  const [cardError,setError]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const prompter=useRef<HTMLDivElement>(null)
  const d=drafts[idx]
  const theme=d?.theme||current?.theme||b.theme
  const expired=drafts.filter(x=>Date.parse(x.when)<=+now)
  const activeBrand={...b,theme,hour:d?.when.slice(11,16)||b.hour}
  const lastDay=useRef(today)
  useEffect(()=>{if(start<today||start===shift(lastDay.current,1))setStart(tomorrow);lastDay.current=today},[today])
  useEffect(()=>{setVoice(undefined)},[d?.id,d?.slug,d?.script,d?.title])
  const appearance=JSON.stringify({...b,theme:undefined,hour:undefined,goal:undefined,price:undefined})
  useEffect(()=>{generation.current++;setMovie(undefined);approveVideo(false)},[voice,d?.id,d?.slug,d?.script,d?.title,d?.when,d?.design,d?.pageStyles,d?.voiceRate,d?.voiceStart,d?.voiceEnd,d?.pages,d?.duration,d?.weights,d?.transition,d?.fade,d?.volume,appearance])
  useEffect(()=>{undoStack([]);redoStack([]);propose(null);setSpeed(0)},[d?.id])
  const stats=summary(posts,now)
  const card=cards.find(c=>c.slug===d?.slug)
  function replaceItems(items:Draft[]){
    change(s=>({...s,campaigns:s.campaigns.map(c=>c.id===current?.id?{...c,items}:c)}))
  }
  function update(patch:Partial<Draft>,remember=true){
    if(!current||!d)return
    if(patch.title!==undefined&&d.pages&&!patch.pages)patch={...patch,pages:[patch.title,...d.pages.slice(1)]}
    if(patch.pages?.length)patch={...patch,title:patch.pages[0]}
    if(remember){undoStack([...past.slice(-49),d]);redoStack([])}
    replaceItems(current.items.map(v=>v.id===d.id?{...(remember?v:{} as Draft),approved:false,...patch}:v))
  }
  function regenerate(c:Card,goal:string,part?:'script'|'caption'|'title'){
    const next=compose(activeBrand,c,d.when.slice(0,10),d.network,idx,goal)
    if(part){if(confirm('Substituir apenas este campo? Você pode desfazer.'))update({[part]:next[part]});return}
    const choice=prompt('1 — Manter meus textos e trocar apenas carta ou objetivo.\n2 — Recriar capa, legenda e roteiro.\nCancelar para voltar.','1')
    if(choice==='1'){update({slug:c.slug,goal});setMsg('Textos preservados. Confira as referências à carta e ao objetivo.')}
    if(choice==='2')update(next)
  }
  const tools={owner,w,change,notify:setMsg}
  async function upload(file:File){
    if(!file.size||file.size>52428800){setMsg('Use um arquivo de até 50 MB.');return}
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('')
    const existing=w.assets.find(x=>x.digest===digest)
    if(!existing&&uploaded.current.has(digest)){setMsg('Este arquivo já foi enviado neste lote.');return}
    if(existing){setMsg(existing.trash?'Arquivo idêntico encontrado na lixeira. Restaure-o.':'Arquivo já guardado como '+existing.name+'.');return}
    const {data:fits,error:checkError}=await supabase.rpc('studio_upload_fits',{bytes:file.size})
    if(checkError||!fits){setMsg(checkError?'Não foi possível conferir a franquia.':'Espaço do plano insuficiente. Verifique Consumo.');return}
    const asset={id:uid(),name:file.name,type:file.type,size:file.size,digest}
    setMsg('Enviando arquivo privado…')
    const {error}=await supabase.storage.from('studio-assets').upload(owner+'/'+asset.id,file,{contentType:file.type,upsert:false})
    if(error){setMsg('Falha ao enviar. Confira o formato e a conexão.');return}
    uploaded.current.add(digest)
    change(s=>({...s,assets:[asset,...s.assets]}))
    setMsg('Arquivo adicionado à biblioteca.')
  }
  function open(c:Campaign,item?:Draft){pick(c.id);select(item?.id||'');setTab('Planner');setMsg('')}
  const media=w.assets.find(a=>a.id===d?.media&&!a.trash)
  async function useAsset(a:Asset){
    try{
      const file=await assetFile(owner,a)
      if(a.type.startsWith('audio')){setVoice(file);setTab('Planner');setMsg('Narração selecionada para este vídeo.');return}
      if(a.type.startsWith('video'))await inspectMovie(file,false)
      if(d.network==='tiktok'&&!a.type.startsWith('video'))throw Error('Escolha um vídeo para este canal.')
      onReview(d,file)
    }catch(e){setMsg(e instanceof Error?e.message:'Arquivo indisponível.')}
  }
  useEffect(()=>{
    let active=true
    supabase.from('cards').select('name,slug,area_love,area_career,area_spiritual,light_short').order('slug').then(({data,error})=>{
      if(active){setCards(data||[]);setError(!!error||!data?.length)}
    })
    const from=new Date(tomorrow+'T00:00')
    const end=new Date(shift(tomorrow,7)+'T00:00')
    supabase.from('consultation_slots').select('id',{count:'exact',head:true}).eq('practitioner_id',owner).eq('is_active',true).eq('is_bookable',true)
      .gte('starts_at',from.toISOString()).lt('starts_at',end.toISOString()).then(r=>{if(active)setSlots(r.count)})
    return ()=>{active=false}
  },[owner,tomorrow])
  useEffect(()=>{
    setReady(false)
    const sample=tab==='Minha marca'&&cards.length?compose(b,cards[0],tomorrow,'instagram',0):d
    if(!sample||!canvas.current||!['Planner','Minha marca'].includes(tab))return
    let live=true
    const off=document.createElement('canvas')
    const renderTimer=setTimeout(()=>renderCover(off,b,sample,sample.design?.format?sample.design.format==='story':sample.network==='tiktok').then(()=>{
      if(!live||!canvas.current)return
      const target=canvas.current
      target.width=off.width;target.height=off.height
      target.getContext('2d')!.drawImage(off,0,0);setReady(true)
    }).catch(()=>{if(live)setMsg('Arte indisponível. Verifique a imagem da carta.')}),180)
    return ()=>{live=false;clearTimeout(renderTimer)}
  },[d?.slug,d?.title,d?.network,d?.when,d?.design,d?.pageStyles,d?.pages,appearance,tab,cards,tomorrow])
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
      if(!alive||!data)return
      setRolling(data.enabled)
      configure({theme:data.theme,net:data.channel,hour:data.local_hour.slice(0,5),tz:data.timezone})
    })
    void refresh()
    const tick=setInterval(refresh,300000)
    return ()=>{alive=false;clearInterval(tick)}
  },[owner])
  async function toggleWeek(){
    const tz=Intl.DateTimeFormat().resolvedOptions().timeZone
    if(!rolling&&!['America/Sao_Paulo','America/Manaus','America/Rio_Branco','America/Noronha','UTC'].includes(tz)){
      setMsg('Fuso ainda não disponível no planejamento do servidor. Use o planner local.');return
    }
    const {error}=rolling?await supabase.from('helena_plans').update({enabled:false}).eq('owner_id',owner):await supabase.from('helena_plans').upsert({owner_id:owner,enabled:!rolling,theme:b.theme,channel:net,local_hour:b.hour,timezone:tz},{onConflict:'owner_id'})
    if(error){setMsg('Não foi possível alterar a rotina do servidor. O planner local continua disponível.');return}
    configure({theme:b.theme,hour:b.hour,net,tz});setRolling(!rolling)
    setMsg(rolling?'Planejamento pausado. Os posts já agendados foram mantidos.':'Rotina ativada. O servidor atualiza as lacunas a cada hora. Volte para gerar e revisar os textos.')
  }
  function suggestLocal(reason=''){
    const caption=card&&editorialSuggestion(d,card,theme,variant)
    if(!caption||warning(caption+'\n\n'+b.name)){
      propose(null);setMsg('Confira a carta e o texto antes de gerar a sugestão.');return
    }
    propose({draft:d,caption:personalize(caption,b),source:'Sugestão editorial local'})
    changeVariant(v=>v+1)
    setMsg(reason)
  }
  async function rewrite(){
    setGenerating('Preparando sugestão…');propose(null)
    try{
      const {data}=await supabase.auth.getSession()
      if(!data.session?.access_token)throw Error()
      const response=await fetch('/api/helena',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({network:d.network,theme,goal:d.goal,slug:d.slug,tone:b.tone||'Natural'})})
      if(!response.ok){
        suggestLocal([409,429].includes(response.status)?'IA sem saldo diário ou desativada neste perfil. Veja a sugestão local.':'Serviço de IA indisponível. Veja a sugestão local.')
        return
      }
      const {piece,left}=await response.json()
      if(!piece?.caption||[piece.caption,piece.script,...piece.pages].some(x=>warning(x)))throw Error()
      propose({draft:d,caption:[b.audience,piece.caption].filter(Boolean).join('\n\n'),piece,source:'Helena · IA generativa · '+left+' tentativas restantes hoje'})
      setMsg('')
    }catch{suggestLocal('A IA não retornou uma sugestão válida. Veja a alternativa local.')}
    finally{setGenerating('')}
  }
  const [personal,connect]=useState<boolean>()
  const [rendered,percent]=useState<number>()
  async function checkVoice(){
    try{
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw Error()
      const r=await fetch('/api/narracao',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({operation:'status'})})
      if(!r.ok)throw Error()
      connect((await r.json()).connected)
    }catch{setMsg('Não foi possível verificar sua voz.')}
  }
  async function narrate(custom=false){
    if(custom&&!confirm('Enviar o roteiro à ElevenLabs para usar sua voz autorizada? Esta operação consome créditos.'))return
    const version=generation.current
    setGenerating('Gerando voz…')
    try{
      const text=custom?d.script:slides(d).join(' ')
      if(text.length>950||warning(text))throw Error('Revise o roteiro. Use até 950 caracteres.')
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw Error('Entre novamente para gerar a voz.')
      const res=await fetch('/api/narracao',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
        redirect:'error',body:JSON.stringify({text,operation:custom?'personal':'speak'}),signal:AbortSignal.timeout(25000)})
      if(res.status===429)throw Error('Franquia de narração atingida. Confira Consumo.')
      if(res.status===422)throw Error('Encurte o roteiro para caber em 90 segundos.')
      if(!res.ok||!res.headers.get('content-type')?.includes(custom?'audio/mpeg':'audio/wav'))throw Error('Voz indisponível. Você pode anexar seu próprio áudio.')
      const wav=await res.blob()
      if(version!==generation.current)return
      setVoice(new File([wav],custom?'voz-pessoal.mp3':'voz-pt.wav',{type:wav.type}))
      setMsg('Ouça a narração antes de exportar.')
    }catch(e){setMsg(e instanceof Error?e.message:'Falha ao gerar voz.')}
    finally{setGenerating('')}
  }
  async function exportVideo(){
    setGenerating('Gravando… Mantenha a aba visível.')
    const version=generation.current
    percent(0)
    const awake=navigator.wakeLock?.request('screen').catch(()=>undefined)
    try{const file=await video(b,d,voice,percent);if(generation.current!==version)return
      approveVideo(false);setCheck('Verificando neste dispositivo…');setMovie(file)
      const message=await inspectMovie(file,!!voice,d.duration||30)
      if(generation.current===version){approveVideo(true);setCheck(message);setMsg('Vídeo gerado. Revise antes de compartilhar.')}}
    catch(e){setCheck('Vídeo não validado.');setMsg(e instanceof Error?e.message:'Não foi possível exportar o vídeo.')}
    finally{setGenerating('');percent(undefined);void awake?.then(lock=>lock?.release()).catch(()=>{})}
  }
  const available=freeDays(windowDays(today),posts,routine?.net||'',today)
    .filter(date=>!w.campaigns.some(c=>!c.trash&&!c.archived&&c.items.some(item=>!item.trash&&item.when.startsWith(date)&&(!routine?.net||item.network===routine.net))))
  function generate(useWeek=false){
    const scheduled=useWeek&&routine
    const config=scheduled?{...b,theme:scheduled.theme,hour:scheduled.hour}:b
    const baseDrafts=plan(config,cards,useWeek?tomorrow:start,useWeek?7:count,posts,scheduled?scheduled.net:net,offset)
    const input=(useWeek?baseDrafts:timeSlots(baseDrafts,times,b.hour))
      .filter(x=>Date.parse(x.when)>Date.now()&&(!useWeek||available.includes(x.when.slice(0,10))))
    const next=prepare(input,cards,config,pastDrafts,posts,uid)
    if(!next.length){setMsg('Nenhum horário futuro livre. Confira data, hora e fila.');return}
    const c={id:uid(),name:campaignName.trim()||themes[config.theme]+' · '+next[0].when.slice(0,10),theme:config.theme,items:next}
    change(s=>({...s,campaigns:[c,...s.campaigns]}))
    open(c);rename('');setOffset((offset+1)%10)
    setMsg(next.length+' rascunhos criados. '+new Set(next.map(x=>x.when.slice(0,10))).size+' dias cobertos. As outras campanhas foram mantidas.')
  }
  async function cover(review:boolean,save=false){
    try{
      const file=await jpeg(canvas.current!)
      if(save)await upload(new File([file],d.slug+'.jpg',{type:file.type}))
      else if(review)onReview({...d,title:d.title+' · '+card?.name},file)
      else download(file,d.slug+'-'+d.network+'.jpg')
    }catch{setMsg('Não foi possível preparar a imagem.')}
  }
  const pastDrafts=w.campaigns.filter(c=>!c.trash).flatMap(c=>c.items.filter(x=>!x.trash))
  const week=windowDays(today)
  const pendingWeek=w.campaigns.filter(c=>!c.trash&&!c.archived).flatMap(c=>c.items.filter(x=>!x.trash&&week.includes(x.when.slice(0,10))))
  const waiting=stats.gaps.filter(date=>pendingWeek.some(x=>x.when.startsWith(date)))
  const issues=d?audit(d,pastDrafts,posts,slots):[]
  const tip=d&&(warning(d.caption)||warning(d.title)||d.pages?.map(warning).find(Boolean))
  const url=d&&tracked(b.url,d.network,contentKey(d),d.when.slice(0,10))
  const blocked=!!tip||!d?.title.trim()||!d?.caption.trim()||Date.parse(d?.when)<=+now
  if(!cloud.loaded)return <section className="card">Abrindo o estúdio…</section>
  return <section className="card stack studio">
    <div className="mk-top"><div><div className="kicker">Semana editorial · {tomorrow.split('-').reverse().join('/')} a {shift(today,7).split('-').reverse().join('/')}</div>
    <h2>{tab==='Planner'?'Planejamento':tab}</h2></div>
    <div className="mk-row"><small role="status">{cloud.status} · v{cloud.revision}</small><button className="btn ghost sm" onClick={()=>void cloud.sync()}>Sincronizar</button></div></div>
    {cloud.localError&&<strong role="alert">Sem espaço para cópia local. Confira o salvamento na nuvem antes de sair.</strong>}
    {cloud.conflict&&<div className="mk-advice" role="alert">Outra versão · {cloud.conflict.payload.campaigns.length} campanhas. Salve uma cópia antes de escolher.
      <div className="mk-row"><button className="btn sm ghost" onClick={()=>download(new Blob([JSON.stringify(w)]),'copia-local.json')}>Baixar local</button>
      <button className="btn sm" onClick={()=>cloud.resolve(false)}>Usar nuvem e guardar cópia local</button>
      <button className="btn sm ghost" onClick={()=>{if(confirm('Substituir a versão da nuvem pela deste aparelho?'))cloud.resolve(true)}}>Manter este aparelho</button></div></div>}
    <div className="mk-stats">{[[stats.pending,'Agendados na semana'],[7-stats.gaps.length,'Dias cobertos de 7'],[stats.alerts.length,'Revisar · total'],[stats.published,'Confirmados · total']].map(([n,l])=><div key={l}><strong>{n}</strong>{l}</div>)}</div>
    <div className="mk-advice"><div className="kicker">Helena · Planejamento assistido</div>
      {stats.alerts.length>0?<p role="alert">Confira os envios atrasados ou incompletos antes de repetir uma publicação.</p>:null}
      <p>{waiting.length>0&&<strong>{waiting.length} dias com rascunhos aguardando revisão. </strong>}{stats.gaps.length?'Dias sem agendamento futuro nesta semana móvel: '+stats.gaps.map(k=>k.slice(8)+'/'+k.slice(5,7)).join(', ')+'.':'Há conteúdo agendado para os próximos sete dias.'} {slots!==null&&(slots?slots+' horários marcados como reserváveis nos próximos 7 dias. Confira a agenda antes de divulgar.':'Sem horários reserváveis nos próximos 7 dias. Prefira conteúdos educativos.')}</p>
      <small>Inclui horários importados. Confira a programação no Metricool. Rascunhos não contam como agendamentos.</small>
    </div>
    <div className="mk-row mk-tabs">{['Planner','Editor visual','Gravação','Helena','Campanhas','Rascunhos','Biblioteca','Calendário','Minha marca','Versões','Lixeira','Plano de crescimento','Resultados','Consumo','Aprender','Histórico','Contas'].map(t=><button key={t} className={'btn sm '+(tab===t?'':'ghost')} aria-pressed={tab===t} onClick={()=>{setTab(t);setSpeed(0);setMsg('')}}>{t}</button>)}</div>
    {msg&&<p className="mk-note" role="status">{msg}</p>}
    <div hidden={tab!=='Contas'}>{accounts}</div>
    {tab==='Calendário'&&<Repeat w={w} posts={posts} tomorrow={tomorrow} change={change} notify={setMsg}/>}
    {tab==='Calendário'&&calendar((cid,id,date)=>{
      const campaign=w.campaigns.find(c=>c.id===cid)
      const item=campaign?.items.find(x=>x.id===id)
      if(!campaign||!item)return
      if(!date){open(campaign,item);return}
      const when=date+item.when.slice(10)
      if(Date.parse(when)<=Date.now()){setMsg('Escolha um horário futuro.');return}
      if(posts.some(p=>p.networks.includes(item.network)&&day(new Date(p.scheduled_at))===date&&['scheduled','publishing'].includes(p.status))){
        setMsg('Já existe agendamento nessa rede e data. Escolha outro dia.');return
      }
      if(w.campaigns.some(c=>!c.trash&&!c.archived&&c.items.some(x=>x.id!==id&&!x.trash&&x.network===item.network&&x.when===when))){
        setMsg('Outro rascunho já ocupa este horário nessa rede.');return
      }
      change(s=>({...s,campaigns:s.campaigns.map(c=>c.id===cid?{...c,items:c.items.map(x=>x.id===id?retime(x,when):x)}:c)}))
      setMsg('Data do rascunho alterada. A fila de agendamentos não mudou.')
    })}
    {['Editor visual','Gravação'].includes(tab)&&<>
      {!d?<button className="btn gold" onClick={()=>setTab('Planner')}>Crie uma campanha no Planner para começar</button>:<>
      <div className="mk-row"><button className="btn ghost sm" onClick={()=>setTab('Planner')}>← Voltar ao rascunho</button>
        <strong>{current?.name} · {d.title}</strong>
        <button className="btn sm ghost" disabled={!past.length} onClick={()=>{redoStack([d,...future]);update(past[past.length-1],false);undoStack(past.slice(0,-1))}}>Desfazer</button>
      </div>
      {tab==='Editor visual'?<Suspense fallback={<p>Abrindo editor…</p>}><Editor cards={cards} w={w} change={change} key={d.id} b={b} d={d} update={update} notify={setMsg} upload={upload}/></Suspense>:
        <Recorder script={d.script} narrate={setVoice} upload={upload} notify={setMsg}/>}
      </>}
    </>}
    {tab==='Helena'&&<>
      <Assistant reportBudget={setBudget} w={w} current={current} open={open} budget={budget} change={change} notify={setMsg}/>
      <Notices w={w} open={open}/>
      <div className="mk-fields">
        <label className="field">Personalidade<select value={b.tone||''} onChange={e=>setBrand({...b,tone:e.target.value})}><option value="">Natural</option>{tones.map(t=><option key={t}>{t}</option>)}</select></label>
        <label className="field">Saudação ao público<input placeholder="Ex.: Para quem está recomeçando" value={b.audience||''} maxLength={80} onChange={e=>setBrand({...b,audience:e.target.value})}/></label>
        <label className="field">Evitar repetir cartas<select value={b.cooldown??7} onChange={e=>setBrand({...b,cooldown:+e.target.value})}>{[1,7,14,30].map(n=><option key={n} value={n}>{n} dia(s)</option>)}</select></label>
      </div>
      <div className="mk-panel stack"><strong>Criação com IA</strong>
        <small>{budget===undefined?'Consultando cota do perfil…':budget<0?'Geração de peças não habilitada neste perfil.':budget+' tentativas disponíveis hoje. A cota é renovada à meia-noite de São Paulo.'}</small>
        <small>A Helena prepara uma capa, legenda, roteiro e carrossel de quatro páginas. Confira o resultado antes de criar uma cópia. As sugestões locais e a rotina automática não usam a cota.</small>
        {d&&<button className="btn sm ghost" disabled={!!generating||!card} onClick={()=>{setTab('Planner');void rewrite()}}>Sugerir peça para o rascunho atual</button>}
      </div>
      <div className="mk-panel stack"><strong>Revisão da semana</strong>
        <p>{waiting.length} dias com rascunho e sem agendamento · {stats.gaps.length-waiting.length} dias sem conteúdo ativo · {7-stats.gaps.length} dias agendados.</p>
        {waiting.length>0&&<button className="btn sm ghost" onClick={()=>{
          const next=pendingWeek.find(x=>x.when.startsWith(waiting[0]))!
          open(w.campaigns.find(c=>c.items.includes(next))!,next)
        }}>Revisar próximo rascunho</button>}
        <small>{slots===0?'Priorize educação enquanto não há vagas.':slots===null?'Confira a disponibilidade na agenda.':'Inclua o link de reserva nos conteúdos de agendamento.'}</small>
      </div>
      <div className="mk-panel stack"><strong>Planejamento automático</strong>
        <label><input type="checkbox" checked={!!b.autoDrafts} onChange={e=>setBrand({...b,autoDrafts:e.target.checked})}/> Preencher dias livres com rascunhos educativos</label>
        <small>{rolling?'Rotina semanal ativa.':'Ative também o planejamento semanal no Planner.'} A cada hora, o servidor confere os próximos sete dias. Nada é enviado às redes. Dias com uma peça arquivada ou na lixeira também ficam reservados.</small>
        <small>Planejamento, personalidade, recomendações e revisão usam regras editoriais. A opção de legenda com IA depende da configuração do perfil.</small>
        <button className="btn gold" disabled={!cards.length} onClick={()=>generate()}>Criar campanha · {themes[b.theme]} · {count} dia(s)</button>
      </div>
      <Results w={w} compact apply={channel=>{setNet(channel);setTab('Planner');setMsg('Canal selecionado para a próxima campanha: '+channel+'. Confira em Nova campanha.')}}/>
    </>}
    {tab==='Histórico'&&history}
    {['Campanhas','Rascunhos','Biblioteca','Lixeira'].includes(tab)&&<>
      {tab==='Biblioteca'&&d&&<small>Rascunho selecionado · {d.title}</small>}
      <Collection key={tab} {...tools} mode={tab} open={open} upload={upload} attach={d?(a)=>{update({media:a.id});setTab('Planner');setMsg('Arquivo vinculado ao rascunho.')}:undefined}/>
    </>}
    {tab==='Versões'&&<Versions {...tools} revision={cloud.revision} recover={cloud.recover}/>}
    {tab==='Minha marca'&&<div className="mk-fields">
      <label className="field">Assinatura<input maxLength={65} value={b.name} onChange={e=>setBrand({...b,name:e.target.value})}/></label>
      <label className="field">Serviço<input maxLength={70} value={b.service} onChange={e=>setBrand({...b,service:e.target.value})}/></label>
      <label className="field">Página de consultas (https)<input type="url" value={b.url} onChange={e=>setBrand({...b,url:e.target.value})}/>{b.url&&!tracked(b.url,'instagram','carta',start)&&'Informe um link HTTPS válido.'}</label>
      <label className="field">Cor da arte<select value={b.color} onChange={e=>setBrand({...b,color:e.target.value})}>{Object.entries({'#45305d':'Ametista','#193783':'Azul royal','#15594c':'Esmeralda','#292632':'Ônix'}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <Identity {...tools} cards={cards} upload={upload}/>
      <canvas ref={canvas} aria-label="Exemplo da marca" style={{width:260,display:ready?'block':'none'}}/>
      <small>Gere novas legendas após mudar a marca. Confira se o link do perfil está atualizado.</small>
    </div>}
    {tab==='Plano de crescimento'&&<div className="mk-fields">
      <label className="field">Meta bruta mensal (R$)<input type="number" min="0" value={b.goal} onChange={e=>setBrand({...b,goal:Math.max(0,+e.target.value)})}/></label>
      <label className="field">Valor por consulta (R$)<input type="number" min="0" value={b.price} onChange={e=>setBrand({...b,price:Math.max(0,+e.target.value)})}/></label>
      <p>{b.goal&&b.price?Math.ceil(b.goal/b.price)+' consultas pagas por mês, cerca de '+Math.ceil(b.goal/b.price/4.33)+' por semana. Simulação antes de custos.':'Preencha os dois valores para simular a meta.'}</p>
    </div>}
    {tab==='Plano de crescimento'&&<Results w={w} compact apply={channel=>{setNet(channel);setTab('Planner');setMsg('Canal selecionado para a próxima campanha: '+channel+'. Confira em Nova campanha.')}}/>}
    {tab==='Consumo'&&<Usage/>}
    {tab==='Resultados'&&<Results w={w}/>}
    {tab==='Aprender'&&<Academy/>}
    {tab==='Planner'&&<>
      <details className="mk-create" open={!current||undefined}>
        <summary>＋ Nova campanha · {themes[b.theme]} · {start.split('-').reverse().join('/')}</summary>
      <div className="mk-fields">
        <label className="field">Nome opcional<input value={campaignName} maxLength={90} onChange={e=>rename(e.target.value)}/></label>
        <label className="field">Tema da próxima campanha<select value={b.theme} onChange={e=>setBrand({...b,theme:e.target.value as Theme})}>{Object.entries(themes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="field">Início<input type="date" min={day(new Date())} value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label className="field">Hora local<input type="time" value={b.hour} onChange={e=>setBrand({...b,hour:e.target.value})}/></label>
        <label className="field">Duração<select value={count} onChange={e=>setCount(+e.target.value)}>{[1,7,10,15,30,60,90].map(n=><option key={n} value={n}>{n} dia{n>1?'s':''}</option>)}</select></label>
        <label className="field">Canal<select value={net} onChange={e=>setNet(e.target.value)}><option value="">Alternar redes</option>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      <details className="mk-panel"><summary>Dias da semana e horários da campanha</summary>
        <p>Vale para o plano criado aqui. A rotina automática permanece independente. Deixe o primeiro horário em branco para seguir a hora local.</p>
        {times.map((t,i)=>{
          const label=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'][i]
          const patch=(part:Partial<typeof t>)=>customize(list=>list.map((v,j)=>j===i?{...v,...part}:v))
          return <div className="mk-fields" key={label}>
            <label><input type="checkbox" checked={t.active} onChange={e=>patch({active:e.target.checked})}/> {label}</label>
            <label className="field">Primeiro · {t.first||b.hour}<input type="time" disabled={!t.active} aria-label={'Primeiro horário · '+label} value={t.first} onChange={e=>patch({first:e.target.value})}/></label>
            <label className="field">Segundo, opcional<input type="time" disabled={!t.active} aria-label={'Segundo horário · '+label} value={t.second} onChange={e=>patch({second:e.target.value})}/></label>
          </div>
        })}
      </details>
      <div className="mk-row"><button className="btn gold" disabled={!cards.length||!start||start<day(new Date())||!b.hour} onClick={()=>generate()}>Criar plano</button>
        {!!drafts.length&&<button className="btn ghost sm" onClick={()=>download(new Blob([JSON.stringify(drafts,null,2)],{type:'application/json'}),'planner.json')}>Exportar roteiros</button>}
        <small>{cardError?'Erro ao consultar cartas. Atualize a página.':cards.length?cards.length+' cartas disponíveis':'Carregando cartas…'}</small>
      </div>
      </details>
      <div className="mk-row">
        <button className="btn ghost sm" disabled={!rolling&&!b.hour} onClick={toggleWeek}>{rolling?'Pausar planejamento':'Ativar planejamento semanal'}</button>
        {rolling&&<button className="btn sm" disabled={!available.length||!cards.length||!routine||routine.tz!==Intl.DateTimeFormat().resolvedOptions().timeZone} onClick={()=>generate(true)}>Preparar dias livres ({available.length})</button>}
        <small>{rolling&&routine&&('Rotina: '+themes[routine.theme]+' · '+routine.hour+' · '+(routine.net||'todas')+' · '+routine.tz+'. ')}O preparo exclui rascunhos ativos, a fila interna e os horários importados para os sete dias a partir de amanhã. Revise antes de enviar. Para mudar a rotina, pause e ative com os novos dados.</small>
      </div>
      {generating&&<p role="status">{generating}</p>}
      {current&&<div className="mk-panel stack">
        <div className="mk-row"><label className="field">Campanha em edição<select value={current.id} onChange={e=>open(w.campaigns.find(c=>c.id===e.target.value)!)}>{w.campaigns.filter(c=>!c.trash&&!c.archived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <strong>{themes[theme]} · {drafts.length} rascunhos</strong>
        <button className="btn sm ghost" onClick={()=>{
          const valid=drafts.filter(x=>!x.approved&&!audit(x,pastDrafts,posts,slots).length&&!pastDrafts.some(y=>y.id!==x.id&&y.when===x.when&&y.network===x.network))
          if(!valid.length){setMsg('Nenhuma peça sem alertas disponível para aprovação.');return}
          if(confirm('Aprovar '+valid.length+' rascunhos sem alertas? Nenhum será agendado.')){
            replaceItems(current.items.map(x=>valid.includes(x)?{...x,approved:true}:x));setMsg(valid.length+' rascunhos aprovados.')
          }
        }}>Aprovar peças sem alertas</button>
        <button className="btn sm ghost" onClick={()=>change(s=>({...s,campaigns:s.campaigns.map(c=>c.id===current.id?{...c,archived:true}:c)}))}>Arquivar</button></div>
        {!!expired.length&&<strong role="alert">{expired.length} rascunho(s) com horário vencido. Reprograme antes de agendar.</strong>}
        {!!drafts.length&&<div className="mk-row"><label className="field">Reprogramar a partir de<input type="date" value={batch||tomorrow} min={tomorrow} onChange={e=>setBatch(e.target.value)}/></label>
        {[false,true].map(all=><button key={String(all)} className="btn sm ghost" disabled={(!all&&!expired.length)||(batch||tomorrow)<tomorrow}
          onClick={()=>{if(confirm('Mover as datas dos rascunhos para dias livres? Os agendamentos não mudam.')){
            replaceItems(replan(current.items,posts,now,batch||tomorrow,all));setMsg('Datas atualizadas. Confira os horários antes de agendar.')
          }}}>{all?'Mover todos':'Mover vencidos'}</button>)}</div>}
      </div>}
      {d&&<div className="mk-advice"><div className="kicker">Revisão da Helena · {issues.length} pontos</div>{issues.map(x=><p key={x}>{x}</p>)}{!issues.length&&<small>Sem alertas automáticos. Confira a prévia e o destino.</small>}</div>}
      {d&&<div className="mk-grid">
        <div className="mk-list">{drafts.map((p,i)=><button key={p.id} aria-pressed={idx===i} onClick={()=>{select(p.id!);setSpeed(0);setMsg('');if(prompter.current)prompter.current.scrollTop=0}}>
          <small>{p.when.slice(8,10)}/{p.when.slice(5,7)} · {p.network} · {p.goal} {Date.parse(p.when)<=+now?'· Vencido':p.approved?'· Aprovado':''}</small>{p.title}</button>)}</div>
        <div className="stack">
          <label className="field">Data e hora do rascunho<input type="datetime-local" value={d.when} onChange={e=>{if(Number.isFinite(Date.parse(e.target.value)))update(retime(d,e.target.value))}}/></label>
          <div className="mk-row">
            <button className="btn sm ghost" disabled={!past.length} onClick={()=>{redoStack([d,...future]);update(past[past.length-1],false);undoStack(past.slice(0,-1))}}>Desfazer</button>
            <button className="btn sm ghost" disabled={!future.length} onClick={()=>{undoStack([...past,d]);update(future[0],false);redoStack(future.slice(1))}}>Refazer</button>
            <button className="btn sm ghost" onClick={()=>update({trash:true})}>Mover para lixeira</button>
          </div>
          <div className="mk-fields"><label className="field">Carta<select value={d.slug} onChange={e=>regenerate(cards.find(c=>c.slug===e.target.value)!,d.goal)}>{cards.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
          <label className="field">Objetivo<select value={d.goal} onChange={e=>card&&regenerate(card,e.target.value)}>{goals.map(g=><option key={g}>{g}</option>)}</select></label></div>
          <div className="mk-row">{(['title','caption','script'] as const).map((field,i)=><button key={field} className="btn ghost sm" disabled={!card} onClick={()=>card&&regenerate(card,d.goal,field)}>Refazer {['capa','legenda','roteiro'][i]}</button>)}</div>
          <label className="field">Capa<textarea rows={2} maxLength={100} value={d.title} onChange={e=>update({title:e.target.value})}/></label>
          <label className="field">Legenda<textarea rows={8} value={d.caption} onChange={e=>update({caption:e.target.value})}/></label>
          <div className="mk-row">
            <button disabled={!!generating||!card} className="btn ghost sm" onClick={()=>suggestLocal()}>Sugerir legenda local</button>
            <button disabled={!!generating} className="btn ghost sm" onClick={rewrite}>Sugerir legenda com IA</button>
          </div>
          <small>A opção local funciona sem API. A IA recebe carta, tema, objetivo, rede e tom. A geração usa a cota do perfil. A legenda atual só muda se você aceitar.</small>
          {proposal?.draft===d&&<div className="mk-advice"><strong>{proposal.source}</strong><p style={{whiteSpace:'pre-line'}}>{proposal.caption}</p>
            {proposal.piece&&<details open><summary>Roteiro e quatro páginas</summary>
              <p>{proposal.piece.script}</p><ol>{proposal.piece.pages?.map((page,n)=><li key={n}>{page}</li>)}</ol>
              <button className="btn sm" onClick={()=>{
                const next=proposal.piece!
                const copy={...d,...next,id:uid(),media:undefined,caption:proposal.caption+'\n\n'+b.name,pageStyles:[],approved:false}
                replaceItems([...current!.items,copy]);select(copy.id);propose(null);setMsg('Cópia criada. O original foi preservado.')
              }}>Criar rascunho com a peça completa</button></details>}
            <button className="btn sm" onClick={()=>{update({caption:proposal.caption+'\n\n'+b.name});propose(null)}}>Usar sugestão</button>
            <button className="btn ghost sm" onClick={()=>propose(null)}>Descartar</button>
          </div>}
          {url&&<div className="mk-row"><button className="btn sm ghost" onClick={()=>navigator.clipboard?.writeText(url).then(()=>setMsg('Link copiado.')).catch(()=>setMsg('Selecione o link para copiar.'))}>Copiar link rastreável</button>
            <button className="btn sm ghost" disabled={d.caption.includes(url)} onClick={()=>update({caption:d.caption.trim()+'\n\n'+url})}>Incluir link na legenda</button></div>}
          {url&&<label className="field">Link de campanha<input readOnly value={url} onFocus={e=>e.target.select()}/></label>}
          <details><summary>Roteiro e teleprompter</summary>
            <textarea aria-label="Roteiro" rows={5} value={d.script} onChange={e=>update({script:e.target.value})}/>
            <div className="mk-prompt" ref={prompter}>{d.script}</div>
            <div className="mk-row">{[0,20,35,50].map((v,i)=><button key={v} className="btn ghost sm" onClick={()=>{if(v&&!speed&&prompter.current)prompter.current.scrollTop=0;setSpeed(v)}}>{['Parar','Lento','Normal','Rápido'][i]}</button>)}</div>
          </details>
        </div>
        <div className="stack">
          <canvas ref={canvas} aria-label="Prévia da capa" style={{visibility:ready?'visible':'hidden'}}/>
          <button className="btn sm" onClick={()=>setTab('Editor visual')}>Editar arte e carrossel</button>
          <button className="btn ghost sm" onClick={()=>setTab('Gravação')}>Gravar com teleprompter</button>
          <button className="btn ghost sm" disabled={!ready} onClick={()=>cover(false)}>Baixar JPG</button>
          <button className="btn ghost sm" disabled={!ready} onClick={()=>cover(false,true)}>Guardar JPG na biblioteca</button>
          {media&&<div className="stack"><small>{media.name}</small><button className="btn sm" disabled={blocked&&!media.type.startsWith('audio')} onClick={()=>useAsset(media)}>{media.type.startsWith('audio')?'Usar narração':'Revisar arquivo'}</button><button className="btn sm ghost" onClick={()=>update({media:''})}>Desvincular</button></div>}
          <details><summary>Estúdio de vídeo · vertical</summary>
            <label className="field">Duração do vídeo<select value={d.duration||30} disabled={!!generating} onChange={e=>update({duration:+e.target.value})}>{[15,30,60,90].map(n=><option key={n} value={n}>{n} s</option>)}</select></label>
            <label><input type="checkbox" checked={!!d.fade} onChange={e=>update({fade:e.target.checked})}/> Transição suave</label>
            <button className="btn sm ghost" onClick={()=>download(new Blob([sceneCaptions(d)],{type:'text/plain;charset=utf-8'}),d.slug+'.srt')}>Baixar textos das cenas (.srt)</button>
            <small>Os tempos acompanham as páginas do vídeo. O arquivo não transcreve a voz.</small>
            {voice&&<><label className="field">Velocidade da voz · {d.voiceRate||1}×<input type="range" min=".75" max="1.5" step=".05" value={d.voiceRate||1} onChange={e=>update({voiceRate:+e.target.value})}/></label>
              <label className="field">Entrada (s)<input type="number" min="0" step=".1" value={d.voiceStart??''} onChange={e=>update({voiceStart:e.target.value?+e.target.value:undefined})}/></label>
              <label className="field">Saída (s) · vazio até o fim<input type="number" min=".1" step=".1" value={d.voiceEnd||''} onChange={e=>update({voiceEnd:+e.target.value})}/></label>
              <small>Ouça o original abaixo. Confira o trecho e a velocidade na prévia do vídeo gerado.</small></>}
            <label className="field">Volume da voz<input type="range" min="0" max="1" step=".05" value={d.volume??1} onChange={e=>update({volume:+e.target.value})}/></label>
            <label className="field">Movimento<select value={d.transition||'zoom'} onChange={e=>update({transition:e.target.value})}><option value="zoom">Aproximar</option><option value="static">Fixo</option><option value="out">Afastar</option></select></label>
            <details><summary>Tempo de cada cena</summary><small>Ajuste o peso relativo. O vídeo mantém a duração total.</small>
              {slides(d).map((text,i,all)=>{
                const weights=all.map((_,n)=>d.weights?.[n]||1)
                const seconds=(d.duration||30)*weights[i]/weights.reduce((a,v)=>a+v,0)
                return <label key={i} className="field">{i+1} · {seconds.toFixed(1)} s · {text}
                  <input type="range" min="1" max="8" step="1" value={weights[i]} onChange={e=>{weights[i]=+e.target.value;update({weights})}}/></label>
              })}</details>
            {rendered!==undefined&&<label>Gerando vídeo · {rendered}%<progress style={{width:'100%'}} value={rendered} max={100}/></label>}
            <small>A voz sintética usa o texto dos quadros acima, até 90 s. Evite informações pessoais.</small>
            <button className="btn ghost sm" type="button" disabled={!ready||!!generating||!!warning(d.script)} onClick={()=>narrate()}>Gerar voz em português</button>
            <button className="btn ghost sm" onClick={checkVoice}>Verificar minha voz na ElevenLabs</button>
            {personal===false&&<small>Voz personalizada ainda sem vínculo neste perfil. Use Gravação para narrar com o microfone.</small>}
            {personal&&<button className="btn sm" disabled={!!generating} onClick={()=>narrate(true)}>Narrar roteiro com minha voz · usa créditos</button>}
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
              <button className="btn sm" disabled={!inspected||!!generating||blocked} onClick={()=>onReview(d,movie)}>Revisar vídeo</button>
              <button className="btn sm ghost" onClick={()=>upload(movie)}>Guardar vídeo na biblioteca</button>
              {typeof navigator.canShare==='function'&&navigator.canShare({files:[movie]})&&<button className="btn ghost" onClick={()=>navigator.share({files:[movie]}).catch(()=>setMsg('Compartilhamento não concluído.'))}>Salvar ou compartilhar</button>}
            </div>}
          </details>
          {tip&&<span role="alert">{tip}</span>}
          {Date.parse(d.when)<=+now&&<strong>Escolha uma data futura.</strong>}
          <button className="btn ghost sm" disabled={blocked&&!d.approved} onClick={()=>update({approved:!d.approved})}>{d.approved?'Aprovado · voltar à edição':'Aprovar rascunho'}</button>
          {d.network==='tiktok'?<small>Gere ou vincule um vídeo para revisar.</small>:<button className="btn gold" disabled={!ready||blocked||!card} onClick={()=>cover(true)}>Revisar imagem</button>}
        </div>
      </div>}
    </>}

  </section>
}
