import {addTags,contrast,simplify} from './organize'
import {useEffect,useRef,useState} from 'react'
import {supabase} from '../lib/supabase'
import {themes,copyDraft,type Brand,type Draft,type Card} from './editorial'
import {assetFile,uid,valid,type Campaign,type Asset,type Workspace} from './workspace'

export function download(blob:Blob,filename:string){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
type Tools={w:Workspace,owner:string,change:(fn:(w:Workspace)=>Workspace)=>void,notify:(message:string)=>void}
function Thumbnail({asset,owner}:{asset:Asset,owner:string}){
  const el=useRef<HTMLDivElement>(null)
  const [src,set]=useState('')
  useEffect(()=>{
    if(!el.current||typeof IntersectionObserver==='undefined')return
    let live=true
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return
      observer.disconnect()
      void supabase.storage.from('studio-assets').createSignedUrl(owner+'/'+asset.id,300).then(({data})=>{
        if(live&&data?.signedUrl)set(data.signedUrl)
      }).catch(()=>{})
    })
    observer.observe(el.current)
    return ()=>{live=false;observer.disconnect()}
  },[asset.id,owner])
  return <div ref={el} style={{minHeight:80}}>{src&&(asset.type.startsWith('video')?
    <video preload="metadata" playsInline muted style={{width:'100%',height:140,objectFit:'contain'}} src={src+'#t=0.1'}/>:
    <img src={src} alt="" loading="lazy" style={{width:'100%',height:140,objectFit:'contain'}}/>)}</div>
}
export function Collection({w,owner,change,notify,open,mode,upload,attach}:Tools&{
  open:(c:Campaign,d?:Draft)=>void,mode:string,upload:(f:File)=>Promise<void>,attach?:(a:Asset)=>void
}){
  const [folder,group]=useState('')
  const [chosen,choose]=useState<string[]>([])
  const [sending,busy]=useState(false)
  const [order,sort]=useState('recent')
  const [q,search]=useState('')
  const [kind,filter]=useState('')
  const [favorites,toggle]=useState(false)
  const [preview,set]=useState<Asset>()
  const [url,show]=useState('')
  const trash=mode==='Lixeira',library=mode==='Biblioteca'
  const matches=(s:string)=>simplify(s).includes(simplify(q))
  function campaign(c:Campaign,patch:Partial<Campaign>){
    change(s=>({...s,campaigns:s.campaigns.map(x=>x.id===c.id?{...x,...patch}:x)}))
  }
  function item(c:Campaign,d:Draft,patch:Partial<Draft>){
    campaign(c,{items:c.items.map(x=>x.id===d.id?{...x,...patch}:x)})
  }
  function asset(a:Asset,patch:Partial<Asset>){
    if(patch.trash&&(w.templates?.some(t=>[t.design,...t.pageStyles||[]].some(s=>s?.layers?.some(l=>l.src===a.id)))||[w.brand,...w.presets||[]].some(b=>[b.logo,b.portrait,b.background,...Object.values(b.cardArt||{})].includes(a.id))||w.campaigns.some(c=>c.items.some(d=>d.media===a.id||[d.design,...d.pageStyles||[]].some(t=>t?.layers?.some(l=>l.src===a.id)))))){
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
  const files=w.assets.filter(a=>!!a.trash===trash&&(!favorites||a.favorite)&&matches([a.name,a.tags,a.folder].join(' '))&&a.type.startsWith(kind)&&(!folder||a.folder===folder))
  if(order==='name')files.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
  if(order==='size')files.sort((a,b)=>b.size-a.size)
  const folders=[...new Set(w.assets.filter(a=>!a.trash).map(a=>a.folder).filter(Boolean))]
  function organize(a:Asset){
    const name=prompt('Nome do arquivo',a.name)?.trim()
    if(!name)return
    const folder=prompt('Pasta (deixe vazio para retirar da pasta)',a.folder||'')
    if(folder===null)return
    const tags=prompt('Etiquetas separadas por vírgula',a.tags||'')
    if(tags!==null)asset(a,{name:name.slice(0,120),folder:folder.trim().slice(0,45),tags:tags.trim().slice(0,180)})
  }
  const selected=files.filter(a=>chosen.includes(a.id))
  async function bundle(){
    if(selected.reduce((n,f)=>n+f.size,0)>100*1048576){notify('Divida a seleção em lotes de até 100 MB.');return}
    busy(true)
    try{
      const {zipSync}=await import('fflate')
      const batch:Record<string,Uint8Array>={}
      for(const [i,a] of selected.entries()){
        const f=await assetFile(owner,a)
        batch[(i+1)+'-'+a.name.replace(/[^a-zA-Z0-9_.-]/g,'_')]=new Uint8Array(await f.arrayBuffer())
      }
      download(new Blob([new Uint8Array(zipSync(batch,{level:0}))],{type:'application/zip'}),'biblioteca.zip')
    }catch{notify('Não foi possível baixar todos os arquivos.')}finally{busy(false)}
  }
  return <div className="stack">
    <div className="mk-row"><input type="search" aria-label="Buscar" placeholder="Buscar por nome ou texto" value={q} onChange={e=>search(e.target.value)}/>
    {mode!=='Campanhas'&&!trash&&<button className="btn sm ghost" aria-pressed={favorites} onClick={()=>toggle(!favorites)}>{favorites?'Mostrar todos':'☆ Favoritos'}</button>}
    {library&&<><select aria-label="Formato" value={kind} onChange={e=>filter(e.target.value)}><option value="">Todos os formatos</option><option value="image">Imagens</option><option value="video">Vídeos</option><option value="audio">Áudios</option><option value="text">Textos</option></select>
      <select aria-label="Pasta" value={folder} onChange={e=>group(e.target.value)}><option value="">Todas as pastas</option>{folders.map(f=><option key={f}>{f}</option>)}</select>
      <select aria-label="Ordenar arquivos" value={order} onChange={e=>sort(e.target.value)}><option value="recent">Mais recentes</option><option value="name">Nome</option><option value="size">Maior tamanho</option></select>
      <label className="btn gold sm">{sending?'Enviando…':'Adicionar mídias'}<input hidden type="file" multiple disabled={sending} accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/*" onChange={async e=>{
        const selected=Array.from(e.target.files||[]);e.target.value=''
        busy(true)
        try{for(const f of selected)await upload(f)}catch{notify('Envio interrompido. Confira os arquivos na biblioteca.')}finally{busy(false)}
      }}/></label></>}
    </div>
    {trash&&<p>Restaurar uma campanha recupera seus rascunhos. Os agendamentos permanecem independentes.</p>}
    {(mode==='Campanhas'||trash)&&<><h3>Campanhas · {groups.length}</h3><div className="mk-shelf">{groups.map(c=>{
      const dates=c.items.filter(d=>!d.trash).map(d=>d.when.slice(0,10)).sort()
      return <article key={c.id}><small>{c.archived?'Arquivada':themes[c.theme]} · {dates.length} rascunhos</small><h3>{c.name}</h3>
      <small>{dates.length?dates[0]+' → '+dates[dates.length-1]:'Campanha vazia'}</small>
      <div className="mk-row">{!trash&&<>
        {!c.archived&&<button className="btn sm" onClick={()=>open(c)}>Abrir</button>}
        <button className="btn sm ghost" onClick={()=>{const name=prompt('Nome da campanha',c.name)?.trim();if(name)campaign(c,{name:name.slice(0,90)})}}>Renomear</button>
        <button className="btn sm ghost" onClick={()=>change(s=>({...s,campaigns:[{...c,id:uid(),name:c.name+' · Cópia',archived:false,items:c.items.filter(d=>!d.trash).map(d=>copyDraft(d,uid()))},...s.campaigns]}))}>Duplicar</button>
        <button className="btn sm ghost" onClick={()=>campaign(c,{archived:!c.archived})}>{c.archived?'Reativar':'Arquivar'}</button></>}
        <button className="btn sm ghost" onClick={()=>campaign(c,{trash:!trash})}>{trash?'Restaurar':'Mover para lixeira'}</button>
      </div></article>})}</div></>}
    {(library||trash)&&<><h3>Arquivos · {files.length} · {(files.reduce((n,a)=>n+a.size,0)/1048576).toFixed(1)} MB</h3>
    {library&&files.length>0&&<div className="mk-row">
      <button className="btn sm ghost" onClick={()=>choose(selected.length===files.length?[]:files.map(a=>a.id))}>{selected.length===files.length?'Limpar seleção':'Selecionar visíveis'}</button>
      <button className="btn sm" disabled={sending||!selected.length} onClick={bundle}>Baixar ZIP · {selected.length}</button>
      <button className="btn sm ghost" disabled={sending||!selected.length} onClick={()=>{
        const value=prompt('Nome da pasta para os arquivos selecionados')
        if(value===null)return
        change(s=>({...s,assets:s.assets.map(a=>selected.some(x=>x.id===a.id)?{...a,folder:value.trim().slice(0,45)}:a)}));choose([]);group('')
      }}>Mover para pasta</button>
      <button className="btn sm ghost" disabled={sending||!selected.length} onClick={()=>{
        const value=prompt('Adicionar etiquetas separadas por vírgula, mantendo as atuais')?.trim()
        if(!value)return
        const ids=new Set(selected.map(a=>a.id))
        if(selected.some(a=>addTags(a.tags||'',value).length>180)){
          notify('As etiquetas excedem 180 caracteres em um ou mais arquivos. Nenhum foi alterado.');return
        }
        change(s=>({...s,assets:s.assets.map(a=>ids.has(a.id)?{...a,tags:addTags(a.tags||'',value)}:a)}))
        notify('Etiquetas atualizadas em '+ids.size+' arquivo(s).')
      }}>Adicionar etiquetas</button>
      <button className="btn sm ghost" disabled={sending||!selected.length} onClick={()=>{
        const ids=new Set(selected.map(a=>a.id)),favorite=selected.some(a=>!a.favorite)
        change(s=>({...s,assets:s.assets.map(a=>ids.has(a.id)?{...a,favorite}:a)}));choose([])
      }}>{selected.every(a=>a.favorite)&&selected.length?'Retirar dos favoritos':'Favoritar seleção'}</button></div>}
    {url&&preview&&<div className="mk-view">{preview.type.startsWith('image')?<img src={url} alt={preview.name}/>:preview.type.startsWith('video')?<video src={url} playsInline controls/>:<audio controls src={url}/>}<a className="btn sm" href={url} download={preview.name}>Baixar</a><button className="btn sm ghost" onClick={()=>set(undefined)}>Fechar</button></div>}
    <div className="mk-shelf">{files.map(a=><article key={a.id}>{library&&/^(image|video)/.test(a.type)&&<Thumbnail asset={a} owner={owner}/>}<small>{a.type} · {Math.ceil(a.size/1024)} KB</small>{library&&<label><input type="checkbox" checked={chosen.includes(a.id)} onChange={e=>choose(e.target.checked?[...chosen,a.id]:chosen.filter(x=>x!==a.id))}/> Selecionar</label>}<strong>{a.name}</strong><small>{[a.folder,a.tags].filter(Boolean).join(' · ')}</small><div className="mk-row">
      {!trash&&<button className="btn sm ghost" onClick={()=>organize(a)}>Organizar</button>}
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
        <button className="btn sm ghost" onClick={()=>campaign(c,{items:[...c.items,copyDraft(d,uid())]})}>Duplicar</button></>}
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
  const [presetName,label]=useState('')
  const [slug,choose]=useState('')
  const b=w.brand
  const patch=(fields:Partial<Brand>)=>change(s=>({...s,brand:{...s.brand,...fields}}))
  const score=(tone:string)=>Math.min(contrast(tone,b.color),contrast(tone,b.gradient||'#100e20'))
  const ink=score(b.ink||'#fff9ee'),accent=score(b.accent||'#ffe6b5')
  const options=w.assets.filter(a=>!a.trash&&a.type.startsWith('image')).map(a=><option key={a.id} value={a.id}>{a.name}</option>)
  return <div className="stack" style={{gridColumn:'1/-1'}}>
    <div className="mk-row">
      {[
        ['Ametista e ouro','#45305d','#100e20','#fff9ee','#ffe6b5'],
        ['Noite azul','#193783','#080f2b','#ffffff','#ffe7a8'],
        ['Jardim','#15594c','#092620','#ffffff','#f1dfaf'],
        ['Terracota','#76392d','#321d24','#fff7ec','#ffd598'],
        ['Grafite','#292632','#101117','#ffffff','#dbdcfe']
      ].map(([name,color,gradient,ink,accent])=><button type="button" key={name} className="btn sm"
        style={{background:'linear-gradient(110deg,'+color+','+gradient+')',color:accent}}
        onClick={()=>patch({color,gradient,ink,accent})}>{name}</button>)}
    </div>
    <small aria-live="polite">Contraste da paleta · texto {ink.toFixed(1)}∶1 · destaques {accent.toFixed(1)}∶1.
      {Math.min(ink,accent)<4.5?' Atenção ao contraste baixo. Escolha outra paleta ou ajuste as cores.':''} Cálculo nas duas cores de fundo, sem a foto e os efeitos.</small>
    <div className="mk-fields">
      {([['slogan','Slogan'],['specialty','Especialidades'],['whatsapp','WhatsApp'],['watermark','Marca-d’água']] as const).map(([k,label])=><label key={k} className="field">{label}<input value={b[k]||''} maxLength={55} onChange={e=>patch({[k]:e.target.value})}/></label>)}
      <label className="field">Cor da arte<select value={b.color} onChange={e=>patch({color:e.target.value})}>
        {!['#45305d','#193783','#15594c','#292632'].includes(b.color)&&<option value={b.color}>Personalizada · {b.color}</option>}
        <option value="#45305d">Ametista</option><option value="#193783">Azul royal</option><option value="#15594c">Esmeralda</option><option value="#292632">Ônix</option>
      </select></label>
      <label className="field">Fundo<input type="color" value={b.color} onChange={e=>patch({color:e.target.value})}/></label>
      <label className="field">Hexadecimal<input key={b.color} defaultValue={b.color} maxLength={7} onBlur={e=>{if(/^#[a-f0-9]{6}$/i.test(e.target.value))patch({color:e.target.value});else e.target.value=b.color}}/></label>
      <label className="field">Fim do degradê<input type="color" value={b.gradient||'#100e20'} onChange={e=>patch({gradient:e.target.value})}/></label>
      <label className="field">Texto principal<input type="color" value={b.ink||'#fff9ee'} onChange={e=>patch({ink:e.target.value})}/></label>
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
    <div className="mk-row">
      <label className="field">Nome do modelo<input maxLength={40} value={presetName} onChange={e=>label(e.target.value)} placeholder="Ex. Leituras de janeiro"/></label>
      <button className="btn sm" disabled={(w.presets?.length||0)>=10} onClick={()=>{
        change(s=>({...s,presets:[{...s.brand,presetName:presetName.trim()||s.brand.name},...s.presets||[]]}));label('')
      }}>Salvar modelo visual</button>
      <small>{w.presets?.length||0}/10 · Os modelos mantêm sua rotina, endereço, personalidade e metas atuais.</small>
    </div>
    <div className="mk-shelf">{w.presets?.map((style,i)=><article key={i}>
      <strong>{style.presetName||style.name}</strong>
      <div className="mk-row"><span style={{background:style.color,width:36,height:22}}/><span style={{background:style.accent||'#ffe6b5',width:36,height:22}}/>{style.font||'Georgia'}</div>
      <div className="mk-row"><button className="btn sm ghost" onClick={()=>{
        const {logo,portrait,background,accent,font,slogan,position,watermark,qr,frame,cardArt,color,ink,gradient}=style
        patch({logo,portrait,background,accent,font,slogan,position,watermark,qr,frame,cardArt,color,ink,gradient})
      }}>Aplicar modelo</button>
      <button className="btn sm ghost" onClick={()=>{
        if(confirm('Atualizar este modelo com a identidade atual?'))change(s=>({...s,presets:s.presets?.map((p,k)=>i===k?{...s.brand,presetName:p.presetName||p.name}:p)}))
      }}>Atualizar modelo</button>
      <button className="btn sm ghost" onClick={()=>{if(confirm('Excluir o modelo salvo? A identidade atual permanece.'))change(s=>({...s,presets:s.presets?.filter((_,n)=>n!==i)}))}}>Excluir modelo</button></div>
    </article>)}</div>
  </div>
}
