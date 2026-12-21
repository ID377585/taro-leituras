import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {NetPill} from '../components/SocialCalendar'
import {warning} from './editorial'

type Info={deliveries?:{id:string,when:string,network:string,state?:string}[],available:boolean,brand:string,fb:string,ig:string,tt:string,connected:boolean,syncing:boolean,last:string,failed:boolean,queue:{slot:string,state:string,remote_id:string}[]}
async function request(action:string,body:Record<string,unknown>={}){
  const {data,error}=await supabase.functions.invoke('helena-channels',{body:{action,...body}})
  if(error||!data)throw Error('Sem confirmação. Confira a agenda antes de prosseguir.')
  if(data.message)throw Error(data.message)
  if(action!=='status'&&!data.ok)throw Error('Integração indisponível.')
  return data
}
export default function Channels({owner,channels,refresh,onManaged}:{onManaged:(managed:boolean)=>void,owner:string,channels:string[]|null,refresh:()=>void}){
  const [info,set]=useState<Info>()
  const [busy,wait]=useState(false)
  const [note,say]=useState('')
  const [clip,choose]=useState<File>()
  const [preview,show]=useState('')
  const [valid,validate]=useState(false)
  useEffect(()=>{
    let live=true
    const poll=()=>request('status').then(x=>{if(live){set(x);onManaged(!!x.available)}}).catch(()=>{if(live)say('Não foi possível consultar os vínculos.')})
    void poll()
    const timer=setInterval(poll,300000)
    return ()=>{live=false;clearInterval(timer)}
  },[owner,onManaged])
  useEffect(()=>{
    validate(false)
    if(!clip){show('');return}
    const url=URL.createObjectURL(clip);show(url)
    return ()=>URL.revokeObjectURL(url)
  },[clip])
  if(!info)return <p role="status">{note||'Consultando contas…'}</p>
  if(!info.available)return <section className="card stack">
    <div className="kicker">Contas de publicação</div>
    <h3>Conecte as redes deste perfil</h3>
    <p>Você pode criar e baixar conteúdos sem conectar contas. Cada profissional deve usar seus próprios destinos. A conexão não publica nada.</p>
    {channels?.length?<p>Meta configurada · Página {info.fb} {info.ig&&' · @'+info.ig}</p>:null}
    {(['meta','connect'] as const).map(action=><details key={action}>
      <summary>{action==='meta'?(channels?.length?'Renovar acesso à Meta':'Vincular Facebook e Instagram'):'Vincular TikTok e sincronizar pelo Metricool'}</summary>
      <form className="stack" onSubmit={e=>{e.preventDefault();void run(action,e.currentTarget)}}>
        <p>{action==='meta'?'Use a Página do Facebook e o Instagram profissional conectado a ela.':'É preciso ter as três redes na mesma marca do Metricool, fuso de São Paulo e acesso à API. A agenda será consultada a cada hora.'}</p>
        <label className="field">ID da Página do Facebook<input required name="fb" inputMode="numeric" pattern="[0-9]+" maxLength={30} defaultValue={info.fb} readOnly={!!info.fb}/></label>
        <label className="field">Usuário do Instagram<input required name="ig" placeholder="@seuperfil" maxLength={31} defaultValue={info.ig} readOnly={!!info.ig}/></label>
        {action==='connect'&&<>
          <label className="field">Usuário do TikTok<input required name="tt" placeholder="@seuperfil" maxLength={31}/></label>
          <label className="field">ID do usuário Metricool (userId)<input required name="mc_user" inputMode="numeric" pattern="[0-9]+" maxLength={20}/></label>
          <label className="field">ID da marca (blogId)<input required name="brand" inputMode="numeric" pattern="[0-9]+" maxLength={20}/></label>
        </>}
        <label className="field">{action==='meta'?'Token da Página':'Token da API do Metricool'}<input required type="password" name="secret" autoComplete="off"/></label>
        <label><input required name="approved" type="checkbox"/> Confirmo que administro estas contas e autorizo o vínculo com meu perfil.</label>
        <button disabled={busy} className="btn gold">{action==='meta'?'Verificar e conectar':'Verificar e sincronizar'}</button>
      </form>
    </details>)}
    <p role="status">{note}</p>
  </section>
  async function run(action:string,form?:HTMLFormElement){
    if(busy)return
    wait(true);say('Validando…')
    try{
      const fields=Object.fromEntries(form?new FormData(form):[])
      if(form&&(action==='connect'||action==='meta')){
        const field=form.elements.namedItem('secret') as HTMLInputElement|null
        if(field)field.value=''
      }
      if(action==='schedule'){
        if(!valid||!clip||clip.type!=='video/mp4'||warning(String(fields.caption)))throw Error('Revise o MP4 e a legenda.')
        const path=owner+'/'+crypto.randomUUID()+'.mp4'
        const {error}=await supabase.storage.from('post-media').upload(path,clip,{contentType:'video/mp4',upsert:false})
        if(error)throw Error('Falha ao carregar o vídeo. Nada foi agendado.')
        fields.file=path
      }
      const result=await request(action,{...fields,approved:fields.approved==='on'})
      if(result.id){form?.reset();choose(undefined)}
      say(result.id?'Agendado no TikTok para 12h de São Paulo · ID '+result.id:action==='meta'?'Página e Instagram identificados. Permissão de publicação ainda depende da Meta.':action==='resume'?'Leitura automática retomada.':action==='pause'?'Sincronização pausada.':'Agenda atualizada.')
      refresh()
    }catch(e){say(e instanceof Error?e.message:'Confira a integração.')}
    finally{await request('status').then(x=>{set(x);onManaged(!!x.available)}).catch(()=>{say('Não foi possível consultar o resultado. Recarregue a página antes de repetir.')});wait(false)}
  }
  return <section className="card stack">
    <div><div className="kicker">Contas de publicação</div><h3>Destinos da marca {info.brand}</h3></div>
    <div className="channel-list">{[['facebook','Facebook',info.fb],['instagram','Instagram','@'+info.ig],['tiktok','TikTok','@'+info.tt]].map(([net,label,account])=>
      <div key={net}><NetPill net={net}/> <strong>{label}</strong><div>{account}</div>
        <small>{net==='tiktok'?(info.connected?'Via Metricool':'API pendente'):(channels?.includes(net)?'Meta configurada':'Vincular pela Meta')}</small></div>)}</div>
    <details><summary>Vincular Facebook e Instagram</summary>
      <form className="stack" onSubmit={e=>{e.preventDefault();void run('meta',e.currentTarget)}}>
        <p>Use o token da Página profissional com acesso à publicação no Facebook e Instagram. A Central verifica os dois destinos antes de salvar.</p>
        <label className="field">Token da Página<input required name="secret" type="password" autoComplete="off"/></label>
        <button disabled={busy} className="btn gold">Verificar e vincular à Meta</button>
      </form>
    </details>
    <details><summary>Vincular TikTok e sincronizar pelo Metricool</summary>
      <form className="stack" onSubmit={e=>{e.preventDefault();void run('connect',e.currentTarget)}}>
        <a href={'https://app.metricool.com/brands/connections?blogId='+info.brand} target="_blank" rel="noreferrer">Conferir as três contas no Metricool</a>
        <p>Requer plano com API. A sincronização lê a agenda a cada hora, mesmo com o site fechado. Nenhum post é enviado ao vincular.</p>
        <label className="field">Token da API do Metricool<input required name="secret" type="password" autoComplete="off"/></label>
        <button disabled={busy} className="btn gold">Verificar marca e ativar sincronização</button>
      </form>
    </details>
    {info.connected&&<><div>Sincronização {info.failed?'pausada por falha':info.syncing?'ativa':'pausada'} · Última leitura {info.last?new Date(info.last).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'pendente'}</div>
      <div className="mk-row"><button disabled={busy} className="btn ghost" onClick={()=>run('sync')}>Atualizar agora</button>
      {!info.syncing&&<button disabled={busy} className="btn ghost" onClick={()=>run('resume')}>Retomar leitura automática</button>}
      {info.syncing&&<button disabled={busy} className="btn ghost" onClick={()=>run('pause')}>Pausar leitura automática</button>}</div>
      <details><summary>Agendar vídeo no TikTok · @{info.tt}</summary>
        <form className="stack" onSubmit={e=>{e.preventDefault();void run('schedule',e.currentTarget)}}>
          <label className="field">MP4 vertical autoral de 15 a 30 segundos<input required type="file" accept="video/mp4" onChange={e=>{validate(false);choose(e.target.files?.[0])}}/></label>
          {preview&&<video style={{maxHeight:320,maxWidth:'100%'}} controls playsInline src={preview} onLoadedMetadata={e=>{const v=e.currentTarget;validate(v.videoHeight>v.videoWidth&&v.duration>=15&&v.duration<=30)}}/>}
          {preview&&!valid&&<small>Confira a duração e a orientação do vídeo.</small>}
          <label className="field">Título<input required name="title" maxLength={90}/></label>
          <label className="field">Legenda<textarea required name="caption" maxLength={2000}/></label>
          <label className="field">Dia às 12h de São Paulo<input required type="date" name="day"/></label>
          <label><input type="checkbox" required name="approved"/> Revisei o vídeo autoral e autorizo a publicação automática em @{info.tt}. O arquivo será hospedado em endereço público.</label>
          <button disabled={!valid||busy} className="btn gold">Agendar no TikTok</button>
        </form>
      </details>
    </>}
    {!!info.deliveries?.length&&<details>
      <summary>Entregas no Metricool · {info.deliveries.length} registros</summary>
      <p>{info.connected?'O status reflete a última leitura.':'Cópia da agenda. Conecte a API para verificar entregas.'}</p>
      {info.deliveries.map(item=>{
        const date=new Date(item.when)
        const label=item.state==='published'?'Publicado':item.state==='failed'?'Falha':item.state==='unknown'||Date.now()-date.getTime()>900000?'Sem confirmação':'Agendado'
        return <div key={item.id+item.network} style={{padding:'10px 0'}}><NetPill net={item.network}/> {date.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})} · <strong>{label}</strong> · ID {item.id}</div>
      })}
    </details>}
    {info.queue.filter(q=>!info.deliveries?.some(e=>e.id===q.remote_id&&e.network==='tiktok')).map(q=><small key={q.slot}>{q.slot} · TikTok · {q.state==='scheduled'?'Agendado · '+q.remote_id:'Sem confirmação. Não reenviar.'}</small>)}
    <div role="status">{note}</div>
  </section>
}
