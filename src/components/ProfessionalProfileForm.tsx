import {socialFields,socialUrl,type SocialLinks} from '../services/socialLinks'
import {useEffect,useState,type FormEvent} from 'react'
import {supabase} from '../lib/supabase'
import {cardFields,type ProfessionalCard} from './ProfessionalDirectory'
const empty=(owner_id:string,display_name:string):ProfessionalCard=>({owner_id,display_name,phone1:'',phone2:'',phone3:'',public_email:'',bio:'',photo_data:'',published:false,social_links:{}})
async function resizePhoto(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Selecione uma imagem JPG, PNG ou WebP de até 8 MB.')
 const url=URL.createObjectURL(file)
 try{
  const image=new Image();image.src=url;await image.decode()
  if(!image.naturalWidth||!image.naturalHeight)throw Error('Imagem inválida.')
  const canvas=document.createElement('canvas'),scale=Math.min(1,360/Math.max(image.naturalWidth,image.naturalHeight))
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Imagem indisponível.')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height)
  const data=canvas.toDataURL('image/jpeg',.78);if(data.length>160000)throw Error('Imagem muito grande. Escolha outra.')
  return data
 }finally{URL.revokeObjectURL(url)}
}
export default function ProfessionalProfileForm({ownerId,name}:{ownerId:string;name:string}){
 const [card,setCard]=useState(()=>empty(ownerId,name)),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[msg,setMsg]=useState('')
 useEffect(()=>{let active=true;setReady(false);void supabase.from('professional_public_profiles').select(cardFields).eq('owner_id',ownerId).maybeSingle().then(({data,error})=>{if(!active)return;if(error){setMsg('Não foi possível carregar os dados profissionais.');return}setCard(data as ProfessionalCard??empty(ownerId,name));setReady(true)});return()=>{active=false}},[ownerId,name])
 const change=(key:keyof ProfessionalCard,value:string|boolean)=>setCard(prev=>({...prev,[key]:value}))
 const save=async(e:FormEvent)=>{e.preventDefault();if(!ready||busy||photoBusy)return;const social_links:SocialLinks={};for(const [key,label] of socialFields){const raw=card.social_links?.[key]?.trim();if(!raw)continue;const url=socialUrl(key,raw);if(!url){setMsg(key==='website'?'Informe um endereço de site válido, começando com https://.':'Informe um link HTTPS válido de '+label+'.');return}social_links[key]=url}setBusy(true);setMsg('');try{const {error}=await supabase.from('professional_public_profiles').upsert({...card,social_links,owner_id:ownerId,display_name:card.display_name.trim(),updated_at:new Date().toISOString()},{onConflict:'owner_id'}).select('owner_id').single();if(error)throw error;setMsg('Dados profissionais salvos com sucesso.')}catch{setMsg('Não foi possível salvar. Confira os dados e tente novamente.')}finally{setBusy(false)}}
 return <form className="stack" onSubmit={save}>
  <h3>Dados de apresentação e contato</h3>
  <p className="muted">Estes dados profissionais serão usados no e-book das suas consultas. A publicação no diretório profissional do site é opcional e independente do depoimento sobre a plataforma. O e-mail de login não é divulgado automaticamente.</p>
  <fieldset disabled={!ready||busy||photoBusy} style={{border:0,padding:0,minWidth:0}} className="stack">
  <label className="field">Nome de apresentação<input required maxLength={120} value={card.display_name} onChange={e=>change('display_name',e.target.value)}/></label>
  {(['phone1','phone2','phone3'] as const).map((key,i)=><label className="field" key={key}>Telefone {i+1}<input type="tel" maxLength={40} value={card[key]} onChange={e=>change(key,e.target.value)}/></label>)}
  <label className="field">E-mail profissional<input type="email" maxLength={254} value={card.public_email} onChange={e=>change('public_email',e.target.value)}/></label>
  <h4>Redes sociais</h4>
  {socialFields.map(([key,label])=><label className="field" key={key}>{label}<input type="url" maxLength={1000} placeholder={key==='website'?'https://www.seusite.com.br':'https://...'} value={card.social_links?.[key]??''} onChange={e=>setCard(prev=>({...prev,social_links:{...prev.social_links,[key]:e.target.value}}))}/></label>)}
  <label className="field">Bio<textarea rows={5} maxLength={1200} value={card.bio} onChange={e=>change('bio',e.target.value)}/></label>
  {card.photo_data&&<img src={card.photo_data} alt="Foto profissional" style={{width:110,height:110,borderRadius:'50%',objectFit:'cover'}}/>}
  <label className="field">Foto do perfil<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setPhotoBusy(true);setMsg('');try{change('photo_data',await resizePhoto(file))}catch(err){setMsg((err as Error).message)}finally{setPhotoBusy(false)}}}/></label>
  {card.photo_data&&<button type="button" className="btn ghost sm" onClick={()=>change('photo_data','')}>Remover foto</button>}
  <label className="field" style={{flexDirection:'row',alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={card.published} onChange={e=>change('published',e.target.checked)}/> Autorizo a publicação do meu perfil (foto, nome, bio e redes sociais) no diretório público.</label>
  </fieldset>
  {msg&&<p role="status" className="alert info">{msg}</p>}
  <button className="btn gold" disabled={!ready||busy||photoBusy}>{busy?'Salvando…':photoBusy?'Processando foto…':'Salvar dados profissionais'}</button>
 </form>
}
