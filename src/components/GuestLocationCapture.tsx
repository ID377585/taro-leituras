import {useState} from 'react'
import {sessionChatApi} from '../services/privateSessionChat'
export default function GuestLocationCapture({sessionId,token}:{sessionId:string;token:string}){
 const [consent,setConsent]=useState(false),[address,setAddress]=useState(''),[number,setNumber]=useState(''),[cep,setCep]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[saved,setSaved]=useState(false)
 const capture=async()=>{
  if(!consent||busy||saved)return
  if(!navigator.geolocation){setStatus('Localização não disponível neste dispositivo. Você pode continuar sem compartilhá-la.');return}
  setBusy(true);setStatus('')
  try{
   const pos=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
   await sessionChatApi(sessionId,token,'location',{consent:true,latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy,address,house_number:number,postal_code:cep})
   setSaved(true);setStatus('Localização registrada no histórico privado desta consulta.')
  }catch{setStatus('Não foi possível registrar a localização. Você pode continuar sem compartilhá-la.')}
  finally{setBusy(false)}
 }
 return <details className="card stack" style={{padding:12,textAlign:'left'}}>
 <summary>Compartilhar localização de entrada (opcional)</summary>
 <p className="muted">Com sua autorização, registraremos uma única localização, com data e hora, no histórico privado desta consulta. Não haverá rastreamento contínuo. Você pode entrar sem compartilhar.</p>
 <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={consent} disabled={busy||saved} onChange={e=>setConsent(e.target.checked)}/>Autorizo o registro da minha localização nesta consulta.</label>
 {consent&&<><label className="field">Endereço (confirme se desejar)<input maxLength={240} value={address} disabled={busy||saved} onChange={e=>setAddress(e.target.value)}/></label><div className="grid cols-2"><label className="field">Número<input maxLength={30} value={number} disabled={busy||saved} onChange={e=>setNumber(e.target.value)}/></label><label className="field">CEP<input maxLength={30} value={cep} disabled={busy||saved} onChange={e=>setCep(e.target.value)}/></label></div><button type="button" className="btn ghost sm" disabled={busy||saved} onClick={()=>void capture()}>{saved?'Localização registrada':busy?'Obtendo localização…':'Compartilhar localização agora'}</button></>}
 {status&&<p role="status">{status}</p>}
 </details>
}
