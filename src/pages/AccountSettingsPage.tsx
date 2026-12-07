import { FormEvent, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

export default function AccountSettingsPage(){
  const {profile}=useAuth()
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
    </section>
    <form className="card stack" onSubmit={submit}><div><div className="kicker">Segurança</div><h2>Alterar minha senha</h2><p className="muted">Se recebeu uma senha temporária, troque-a no primeiro acesso.</p></div>
      <label className="field">Nova senha<input type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password"/></label>
      <label className="field">Confirmar nova senha<input type="password" minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password"/></label>
      {message&&<div className={`alert ${message.includes('sucesso')?'ok':'err'}`}>{message}</div>}
      <div><button className="btn gold" disabled={busy}>{busy?'Salvando…':'Alterar senha'}</button></div>
    </form>
  </div>
}
