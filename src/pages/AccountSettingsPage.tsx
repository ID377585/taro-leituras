import ProfessionalWaitingLogo from '../components/ProfessionalWaitingLogo'
import ProfessionalPixForm from '../components/ProfessionalPixForm'
import {PlatformReviewForm} from '../components/PlatformTestimonials'
import ProfessionalProfileForm from '../components/ProfessionalProfileForm'
import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { googleReviewUrl } from '../services/googleReviewUrl'
import { useAuth } from '../auth/AuthContext'

export default function AccountSettingsPage(){
  const {profile}=useAuth()
  const [reviewUrl,setReviewUrl]=useState('')
  const [reviewBusy,setReviewBusy]=useState(true)
  const [reviewReady,setReviewReady]=useState(false)
  const [reviewMessage,setReviewMessage]=useState('')
  useEffect(()=>{
    if(!profile?.id)return
    let active=true
    setReviewBusy(true);setReviewReady(false);setReviewUrl('');setReviewMessage('')
    void supabase.from('professional_review_links').select('google_maps_url').eq('owner_id',profile.id).maybeSingle().then(({data,error})=>{
      if(!active)return
      if(error)setReviewMessage('Não foi possível carregar o link. Reabra a página para tentar novamente.')
      else {setReviewUrl(data?.google_maps_url??'');setReviewReady(true)}
      setReviewBusy(false)
    })
    return ()=>{active=false}
  },[profile?.id])
  const saveReview=async(e:FormEvent)=>{
    e.preventDefault()
    if(!profile?.id||!reviewReady||reviewBusy)return
    const trimmed=reviewUrl.trim()
    const valid=googleReviewUrl(trimmed)
    if(trimmed&&!valid){setReviewMessage('Informe um link HTTPS válido do Google Maps ou de avaliação Google.');return}
    setReviewBusy(true);setReviewMessage('')
    try{
      const result=valid
        ? await supabase.from('professional_review_links').upsert({owner_id:profile.id,google_maps_url:valid,updated_at:new Date().toISOString()},{onConflict:'owner_id'}).select('owner_id').single()
        : await supabase.from('professional_review_links').delete().eq('owner_id',profile.id)
      if(result.error)throw result.error
      setReviewUrl(valid??'')
      setReviewMessage(valid?'Link salvo com sucesso.':'Link removido com sucesso.')
    }catch{setReviewMessage('Não foi possível salvar o link. Tente novamente.')}
    finally{setReviewBusy(false)}
  }
  const [password,setPassword]=useState('')
  const [confirm,setConfirm]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setMessage('')
    if(password.length<8){setMessage('A nova senha precisa ter pelo menos 8 caracteres.');return}
    if(password!==confirm){setMessage('As senhas não coincidem.');return}
    setBusy(true)
    const {error}=await supabase.auth.updateUser({password})
    setBusy(false)
    if(error)setMessage('Não foi possível alterar a senha. Tente novamente.')
    else{setPassword('');setConfirm('');setMessage('Senha alterada com sucesso.')}
  }
  return <div className="grid cols-2" style={{alignItems:'start'}}>
    <section className="card stack"><div><div className="kicker">Minha conta</div><h2>Acesso profissional</h2></div>
      <div className="stat"><div className="l">Nome</div><strong>{profile?.full_name||'—'}</strong></div>
      <div className="stat"><div className="l">Perfil</div><strong>{profile?.role==='admin'?'Administrador':'Profissional'}</strong></div>
      <p className="muted">Seu login identifica você na plataforma. O ESP32 usa uma credencial própria do kit e nunca recebe sua senha pessoal.</p>
      {profile?.id&&<ProfessionalWaitingLogo key={'logo-'+profile.id} ownerId={profile.id}/>}
      {profile?.id&&<ProfessionalProfileForm key={profile.id} ownerId={profile.id} name={profile.full_name||''}/>}
      {profile?.id&&<ProfessionalPixForm key={'pix-'+profile.id} owner={profile.id} name={profile.full_name||''}/>}
    </section>
    <form className="card stack" onSubmit={saveReview}><div><div className="kicker">Avaliações</div><h2>Google Maps</h2><p className="muted">Cadastre o link público de avaliação do seu próprio perfil profissional. Ao encerrar a leitura, o consulente poderá avaliar o atendimento ou cancelar o redirecionamento automático de 10 segundos. Deixe em branco para desativar.</p></div>
      <label className="field">Link do Google Maps ou de avaliação<input type="url" placeholder="https://maps.app.goo.gl/..." value={reviewUrl} maxLength={2048} disabled={reviewBusy||!reviewReady} onChange={e=>setReviewUrl(e.target.value)}/></label>
      {reviewMessage&&<div className="alert info" role="status">{reviewMessage}</div>}
      <div><button className="btn gold" disabled={reviewBusy||!reviewReady}>{reviewBusy?'Carregando…':'Salvar link de avaliação'}</button></div>
      {googleReviewUrl(reviewUrl)&&<a className="btn ghost" href={googleReviewUrl(reviewUrl)!} target="_blank" rel="noopener noreferrer">Conferir meu link</a>}
    </form>
    {profile?.id&&<PlatformReviewForm key={profile.id} ownerId={profile.id} name={profile.full_name||''}/>}
    <form className="card stack" onSubmit={submit}><div><div className="kicker">Segurança</div><h2>Alterar minha senha</h2><p className="muted">Se recebeu uma senha temporária, troque-a no primeiro acesso.</p></div>
      <label className="field">Nova senha<input type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password"/></label>
      <label className="field">Confirmar nova senha<input type="password" minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password"/></label>
      {message&&<div className={`alert ${message.includes('sucesso')?'ok':'err'}`}>{message}</div>}
      <div><button className="btn gold" disabled={busy}>{busy?'Salvando…':'Alterar senha'}</button></div>
    </form>
  </div>
}
