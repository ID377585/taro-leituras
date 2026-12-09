import {useEffect,useRef,useState,type FormEvent} from 'react'
import {supabase} from '../lib/supabase'
export const validWaitingLogo=(v:unknown):v is string=>typeof v==='string'&&v.length<=240000&&/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
async function prepareLogo(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024||!file.size)throw Error('Selecione uma imagem PNG, JPG ou WebP de até 8 MB.')
 const url=URL.createObjectURL(file)
 try{
  const img=new Image();img.src=url;await img.decode()
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('Dimensões de imagem inválidas ou muito grandes.')
  const canvas=document.createElement('canvas'),scale=Math.min(1,600/Math.max(img.naturalWidth,img.naturalHeight))
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Imagem indisponível.')
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  for(const quality of [.9,.8,.65,.5]){const data=canvas.toDataURL('image/webp',quality);if(validWaitingLogo(data))return data}
  throw Error('Imagem muito detalhada. Escolha uma logomarca menor.')
 }finally{URL.revokeObjectURL(url)}
}
export default function ProfessionalWaitingLogo({ownerId}:{ownerId:string}){
 const [logo,setLogo]=useState(''),[stored,setStored]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState('')
 const lock=useRef(false)
 useEffect(()=>{let active=true;setReady(false);setLogo('');setStored('');setMsg('');void supabase.from('professional_waiting_logos').select('logo_data').eq('owner_id',ownerId).maybeSingle().then(({data,error})=>{if(!active)return;if(error){setMsg('Não foi possível carregar a logomarca.');return}const value=validWaitingLogo(data?.logo_data)?data.logo_data:'';setLogo(value);setStored(value);setReady(true)});return()=>{active=false}},[ownerId])
 const save=async(e:FormEvent)=>{e.preventDefault();if(!ready||lock.current||logo===stored)return;lock.current=true;setBusy(true);setMsg('');try{
  const r=logo?await supabase.from('professional_waiting_logos').upsert({owner_id:ownerId,logo_data:logo,updated_at:new Date().toISOString()},{onConflict:'owner_id'}).select('owner_id').single():await supabase.from('professional_waiting_logos').delete().eq('owner_id',ownerId)
  if(r.error)throw r.error
  setStored(logo);setMsg(logo?'Logomarca salva com sucesso.':'Logomarca removida.')
 }catch{setMsg('Não foi possível salvar. Tente novamente.')}finally{lock.current=false;setBusy(false)}}
 return <form className="stack" onSubmit={save}>
  <h3>LOGO MARCA</h3>
  <p className="muted">Sua marca aparecerá na sala de espera dos seus consulentes, antes do início da videochamada.</p>
  {logo&&<div className="waiting-logo-preview"><img src={logo} alt="Prévia da logomarca na sala de espera"/></div>}
  <label className="field">Selecionar logomarca<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!ready||busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||lock.current)return;lock.current=true;setBusy(true);setMsg('');try{setLogo(await prepareLogo(file))}catch(err){setMsg((err as Error).message)}finally{lock.current=false;setBusy(false)}}}/></label>
  <small className="muted">PNG, JPG ou WebP · até 8 MB. A imagem é otimizada, preservando a proporção e a transparência quando disponível.</small>
  {logo&&<button type="button" className="btn ghost sm" disabled={busy||!ready} onClick={()=>setLogo('')}>Remover logomarca</button>}
  {msg&&<p role="status" className="alert info">{msg}</p>}
  <button className="btn gold" disabled={!ready||busy||logo===stored}>{busy?'Processando…':'Salvar logomarca'}</button>
 </form>
}
