import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
import {themes,type Brand,type Draft,type Card} from './editorial'
import {assetFile,uid,valid,type Campaign,type Asset,type Workspace} from './workspace'

export function download(blob:Blob,filename:string){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
type Tools={w:Workspace,owner:string,change:(fn:(w:Workspace)=>Workspace)=>void,notify:(message:string)=>void}
export function Collection({w,owner,change,notify,open,mode,upload,attach}:Tools&{
  open:(c:Campaign,d?:Draft)=>void,mode:string,upload:(f:File)=>Promise<void>,attach?:(a:Asset)=>void
}){
  const [q,search]=useState('')
  const [kind,filter]=useState('')
  const [favorites,toggle]=useState(false)
  const [preview,set]=useState<Asset>()
  const [url,show]=useState('')
  const trash=mode==='Lixeira',library=mode==='Biblioteca'
  const matches=(s:string)=>s.toLowerCase().includes(q.trim().toLowerCase())
  function campaign(c:Campaign,patch:Partial<Campaign>){
    change(s=>({...s,campaigns:s.campaigns.map(x=>x.id===c.id?{...x,...patch}:x)}))
  }
  function item(c:Campaign,d:Draft,patch:Partial<Draft>){
    campaign(c,{items:c.items.map(x=>x.id===d.id?{...x,...patch}:x)})
  }
  function asset(a:Asset,patch:Partial<Asset>){
    if(patch.trash&&([w.brand,...w.presets||[]].some(b=>[b.logo,b.portrait,b.background,...Object.values(b.cardArt||{})].includes(a.id))||w.campaigns.some(c=>c.items.some(d=>d.media===a.id)))){
      notify('Arquivo em uso. Desvincule da marca, modelo ou rascunho antes de mover.');return
    }
    change(s=>({...s,assets:s.assets.map(x=>x.id===a.id?{...x,...patch}:x)}))
    if(preview===a)set(undefined)
  }
  useEffect(()=>{
    show('')
    if(!preview)return
    let live=true,src=''
    assetFile(owner,preview).then(file=>{if(live){src=URL.createObjectURL(file);show(src)}}).catch(()=>notify('Arquivo indisponível.'))
    return ()=>{live=false;if(src)URL.revokeObjectURL(src)}
  },[preview,owner])
  const groups=w.campaigns.filter(c=>!!c.trash===trash&&matches(c.name))
  const drafts=w.campaigns.filter(c=>!c.trash).flatMap(c=>c.items.filter(d=>!!d.trash===trash&&(!favorites||d.favorite)&&matches([c.name,d.caption,d.title,d.script].join(' '))).map(d=>({c,d})))
  const files=w.assets.filter(a=>!!a.trash===trash&&(!favorites||a.favorite)&&matches(a.name)&&a.type.startsWith(kind))
  return <div className="stack">
    <div className="mk-row"><input type="search" aria-label="Buscar" placeholder="Buscar por nome ou texto" value={q} onChange={e=>search(e.target.value)}/>
    {mode!=='Campanhas'&&!trash&&<button className="btn sm ghost" aria-pressed={favorites} onClick={()=>toggle(!favorites)}>{favorites?'Mostrar todos':'☆ Favoritos'}</button>}
    {library&&<><select aria-label="Formato" value={kind} onChange={e=>filter(e.target.value)}><option value="">Todos os formatos</option><option value="image">Imagens</option><option value="video">Vídeos</option><option value="audio">Áudios</option><option value="text">Textos</option></select>
      <label className="btn gold sm">Adicionar mídia<input hidden type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/*" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/></label></>}
    </div>
    {trash&&<p>Restaurar uma campanha recupera seus rascunhos. Os agendamentos permanecem independentes.</p>}
    {(mode==='Campanhas'||trash)&&<><h3>Campanhas · {groups.length}</h3><div className="mk-shelf">{groups.map(c=>{
      const dates=c.items.filter(d=>!d.trash).map(d=>d.when.slice(0,10)).sort()
      return <article key={c.id}><small>{c.archived?'Arquivada':themes[c.theme]} · {dates.length} rascunhos</small><h3>{c.name}</h3>
      <small>{dates.length?dates[0]+' → '+dates[dates.length-1]:'Campanha vazia'}</small>
      <div className="mk-row">{!trash&&<>
        {!c.archived&&<button className="btn sm" onClick={()=>open(c)}>Abrir</button>}
        <button className="btn sm ghost" onClick={()=>{const name=prompt('Nome da campanha',c.name)?.trim();if(name)campaign(c,{name:name.slice(0,90)})}}>Renomear</button>
        <button className="btn sm ghost" onClick={()=>change(s=>({...s,campaigns:[{...c,id:uid(),name:c.name+' · Cópia',archived:false,items:c.items.filter(d=>!d.trash).map(d=>({...d,id:uid(),approved:false}))},...s.campaigns]}))}>Duplicar</button>
        <button className="btn sm ghost" onClick={()=>campaign(c,{archived:!c.archived})}>{c.archived?'Reativar':'Arquivar'}</button></>}
        <button className="btn sm ghost" onClick={()=>campaign(c,{trash:!trash})}>{trash?'Restaurar':'Mover para lixeira'}</button>
      </div></article>})}</div></>}
    {(library||trash)&&<><h3>Arquivos · {files.length} · {(files.reduce((n,a)=>n+a.size,0)/1048576).toFixed(1)} MB</h3>
    {url&&preview&&<div className="mk-view">{preview.type.startsWith('image')?<img src={url} alt={preview.name}/>:preview.type.startsWith('video')?<video src={url} playsInline controls/>:<audio controls src={url}/>}<a className="btn sm" href={url} download={preview.name}>Baixar</a><button className="btn sm ghost" onClick={()=>set(undefined)}>Fechar</button></div>}
    <div className="mk-shelf">{files.map(a=><article key={a.id}><small>{a.type} · {Math.ceil(a.size/1024)} KB</small><strong>{a.name}</strong><div className="mk-row">
      <button className="btn sm" onClick={()=>set(a)}>Visualizar</button>
      {!trash&&<><button className="btn sm ghost" onClick={()=>asset(a,{favorite:!a.favorite})}>{a.favorite?'★':'☆'} Favorito</button>
      {attach&&<button className="btn sm ghost" onClick={()=>attach(a)}>Usar no rascunho</button>}</>}
      <button className="btn sm ghost" onClick={()=>asset(a,{trash:!trash})}>{trash?'Restaurar':'Mover para lixeira'}</button>
    </div></article>)}</div></>}
    {mode!=='Campanhas'&&(!kind||kind==='text')&&<><h3>Rascunhos · {drafts.length}</h3><div className="mk-shelf">{drafts.map(({d,c})=><article key={d.id}>
      <small>{c.name} · {d.network} · {d.when.replace('T',' ')}</small>
      <strong>{d.title}</strong><small>{c.archived?'Arquivado':d.approved?'Aprovado':Date.parse(d.when)<=Date.now()?'Reprogramar':'Em edição'}</small>
      <div className="mk-row">{!trash&&<>
        {!c.archived&&<button className="btn sm" onClick={()=>open(c,d)}>Editar</button>}
        <button className="btn sm ghost" onClick={()=>item(c,d,{favorite:!d.favorite})}>{d.favorite?'★':'☆'} Favorito</button>
        <button className="btn sm ghost" onClick={()=>download(new Blob([[d.title,d.caption,d.script].join('\n\n')]),d.slug+'.txt')}>Baixar</button>
        <button className="btn sm ghost" onClick={()=>campaign(c,{items:[...c.items,{...d,id:uid(),approved:false}]})}>Duplicar</button></>}
        <button className="btn sm ghost" onClick={()=>item(c,d,{trash:!trash})}>{trash?'Restaurar':'Mover para lixeira'}</button>
      </div></article>)}</div></>}
  </div>
}

export function Versions({owner,change,notify,revision,recover,w}:Tools&{revision:number,recover:()=>Workspace|null}){
  const [rows,set]=useState<{revision:number,saved_at:string}[]>([])
  const [prev,view]=useState<Workspace>()
  const [message,say]=useState('Carregando versões…')
  useEffect(()=>{
    let live=true
    supabase.from('studio_versions').select('revision,saved_at').eq('owner_id',owner).order('revision',{ascending:false}).then(({data,error})=>{
      if(live){set(data||[]);say(error?'Histórico indisponível.':'Últimas 30 versões anteriores salvas na nuvem.')}
    })
    return ()=>{live=false}
  },[revision,owner])
  return <div className="stack"><p>{message}</p>
    <div className="mk-row"><button className="btn ghost sm" onClick={()=>download(new Blob([JSON.stringify({owner,w})]),'central.json')}>Exportar cópia dos textos e referências</button>
    {recover()&&<button className="btn ghost sm" onClick={()=>view(recover()!)}>Ver cópia local anterior</button>}</div>
    {prev&&<div className="mk-advice"><strong>{prev.brand.name} · {prev.campaigns.length} campanhas · {prev.assets.length} arquivos</strong>
      <details><summary>Conferir textos</summary>{prev.campaigns.map(c=><div key={c.id}><h3>{c.name}</h3>{c.items.map(d=><p key={d.id}>{d.when} · {d.caption} · {d.script}</p>)}</div>)}</details>
      <button className="btn sm" onClick={()=>{
        if(!confirm('Restaurar marca, campanhas e biblioteca? Salve as alterações pendentes antes de continuar.'))return
        change(current=>({...prev,assets:[...prev.assets,...current.assets.filter(a=>!prev.assets.some(x=>x.id===a.id)).map(a=>({...a,trash:true}))]}))
        view(undefined);notify('Versão restaurada. Arquivos mais recentes foram para a lixeira.')
      }}>Restaurar versão</button></div>}
    {rows.map(r=><button key={r.revision} className="btn ghost sm" onClick={async()=>{
      const {data}=await supabase.from('studio_versions').select('payload').eq('owner_id',owner).eq('revision',r.revision).single()
      if(data&&valid(data.payload))view(data.payload);else notify('Versão indisponível.')
    }}>Versão {r.revision} · {new Date(r.saved_at).toLocaleString('pt-BR')}</button>)}
  </div>
}

export function Identity({owner,w,change,upload,cards,notify}:Tools&{upload:(file:File)=>Promise<void>,cards:Card[]}){
  const [working,wait]=useState(false)
  async function cutout(){
    const asset=w.assets.find(a=>a.id===w.brand.portrait)
    if(!asset||working)return
    wait(true)
    try{
      const {portraitCutout}=await import('../services/virtualBackground')
      await upload(await portraitCutout(await assetFile(owner,asset)))
      notify('Confira a biblioteca e selecione o novo retrato sem fundo se estiver disponível.')
    }catch{notify('Não foi possível recortar neste dispositivo. A foto original foi mantida.')}
    finally{wait(false)}
  }
  const [slug,choose]=useState('')
  const b=w.brand
  const patch=(fields:Partial<Brand>)=>change(s=>({...s,brand:{...s.brand,...fields}}))
  const options=w.assets.filter(a=>!a.trash&&a.type.startsWith('image')).map(a=><option key={a.id} value={a.id}>{a.name}</option>)
  return <div className="stack" style={{gridColumn:'1/-1'}}>
    <div className="mk-fields">
      {([['slogan','Slogan'],['specialty','Especialidades'],['whatsapp','WhatsApp'],['watermark','Marca-d’água']] as const).map(([k,label])=><label key={k} className="field">{label}<input value={b[k]||''} maxLength={55} onChange={e=>patch({[k]:e.target.value})}/></label>)}
      <label className="field">Fundo<input type="color" value={b.color} onChange={e=>patch({color:e.target.value})}/></label>
      <label className="field">Hexadecimal<input key={b.color} defaultValue={b.color} maxLength={7} onBlur={e=>{if(/^#[a-f0-9]{6}$/i.test(e.target.value))patch({color:e.target.value});else e.target.value=b.color}}/></label>
      <label className="field">Destaques<input type="color" value={b.accent||'#ffe6b5'} onChange={e=>patch({accent:e.target.value})}/></label>
      <label className="field">Fonte<select value={b.font||'Georgia'} onChange={e=>patch({font:e.target.value})}>{['Georgia','Arial','Verdana','Times New Roman'].map(f=><option key={f}>{f}</option>)}</select></label>
      <label className="field">Posição do logo<select value={b.position||'left'} onChange={e=>patch({position:e.target.value as Brand['position']})}><option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option></select></label>
    </div>
    <div className="mk-row">
      <label><input type="checkbox" checked={b.frame!==false} onChange={e=>patch({frame:e.target.checked})}/> Moldura</label>
      <label><input type="checkbox" checked={!!b.qr} onChange={e=>patch({qr:e.target.checked})}/> QR Code de agendamento (requer endereço HTTPS)</label>
      {b.portrait&&<button className="btn ghost sm" disabled={working} onClick={cutout}>{working?'Recortando…':'Remover fundo e salvar cópia'}</button>}
      <label className="btn ghost sm">Adicionar imagem à biblioteca<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/></label>
    </div>
    <div className="mk-fields">
    {([['logo','Logotipo'],['portrait','Retrato'],['background','Imagem de fundo']] as const).map(([k,label])=><label key={k} className="field">{label}<select value={b[k]||''} onChange={e=>patch({[k]:e.target.value})}><option value="">Sem imagem</option>{options}</select></label>)}
    <label className="field">Personalizar carta<select value={slug} onChange={e=>choose(e.target.value)}><option value="">Escolha a carta</option>{cards.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
    {slug&&<label className="field">Imagem da carta<select value={b.cardArt?.[slug]||''} onChange={e=>patch({cardArt:{...b.cardArt,[slug]:e.target.value}})}><option value="">Original</option>{options}</select></label>}
    </div>
    <div className="mk-row"><button className="btn sm" onClick={()=>change(s=>({...s,presets:[s.brand,...s.presets||[]].slice(0,10)}))}>Salvar modelo visual</button>
      {w.presets?.map(({price,goal,theme,hour,...style},i)=><button key={i} className="btn sm ghost" style={{borderLeft:'6px solid '+style.color}} onClick={()=>change(s=>({...s,brand:{...style,theme:b.theme,hour:b.hour,goal:b.goal,price:b.price}}))}>Aplicar {style.name} · {i+1}</button>)}
    </div>
  </div>
}
