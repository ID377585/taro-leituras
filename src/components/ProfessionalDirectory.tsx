import {socialFields,socialUrl,type SocialLinks} from '../services/socialLinks'
import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
export type ProfessionalCard={owner_id:string;display_name:string;phone1:string;phone2:string;phone3:string;public_email:string;bio:string;photo_data:string;published:boolean;social_links:SocialLinks}
export const cardFields='owner_id,display_name,phone1,phone2,phone3,public_email,bio,photo_data,published,social_links'
export function useProfessionalCard(id?:string){
 const [card,setCard]=useState<ProfessionalCard|null>(null)
 useEffect(()=>{let active=true;setCard(null);if(id)void supabase.from('professional_public_profiles').select(cardFields).eq('owner_id',id).maybeSingle().then(({data})=>{if(active)setCard(data as ProfessionalCard|null)});return()=>{active=false}},[id])
 return card?.owner_id===id?card:null
}
const directoryFields='owner_id,display_name,bio,photo_data,published,social_links'
type DirectoryCard=Pick<ProfessionalCard,'owner_id'|'display_name'|'bio'|'photo_data'|'published'|'social_links'>
export function ProfessionalDirectory(){
 const [cards,setCards]=useState<DirectoryCard[]>([])
 const [page,setPage]=useState(0),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false)
 useEffect(()=>{let active=true;setLoading(true);setFailed(false);void supabase.from('public_tarologist_directory').select(directoryFields).eq('published',true).order('display_name').order('owner_id').range(page*24,page*24+23).then(({data,error})=>{if(active){setCards((data??[]) as DirectoryCard[]);setFailed(!!error);setLoading(false)}});return()=>{active=false}},[page])
 return <section className="pf-section" id="profissionais"><div className="pf-container"><span className="pf-overline">NOSSA COMUNIDADE</span><h2 className="pf-section-title">Conheça nossos cartomantes e tarólogos</h2>{loading?<p>Carregando profissionais…</p>:failed?<p>Não foi possível carregar os profissionais.</p>:!cards.length?<p>{page===0?'Novos perfis profissionais serão apresentados em breve.':'Não há mais profissionais nesta página.'}</p>:null}<div className="pf-services-grid">{cards.map(p=><article className="pf-service-card" key={p.owner_id}>{/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.photo_data)&&<img src={p.photo_data} alt={'Foto de '+p.display_name} style={{width:96,height:96,borderRadius:'50%',objectFit:'cover'}}/>}<span className="pf-overline" style={{display:'block',marginTop:12}}>Perfil profissional</span><h3>{p.display_name}</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{p.bio}</p><div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:10}}>{socialFields.map(([key,label])=>{const url=socialUrl(key,p.social_links?.[key]);return url?<a key={key} href={url} target="_blank" rel="noopener noreferrer" className="btn ghost sm">{label}</a>:null})}</div></article>)}</div><div className="pf-buttons">{page>0&&<button className="pf-btn pf-btn-outline" disabled={loading} onClick={()=>setPage(p=>p-1)}>Anterior</button>}{cards.length===24&&<button className="pf-btn pf-btn-outline" disabled={loading} onClick={()=>setPage(p=>p+1)}>Mais profissionais</button>}</div></div></section>
}
