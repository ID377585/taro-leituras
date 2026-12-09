import {useState} from 'react'
import {sessionChatApi} from '../services/privateSessionChat'
export type LocationPermission={consent:boolean;address:string;number:string;cep:string}
export const emptyLocationPermission:LocationPermission={consent:false,address:'',number:'',cep:''}
export async function captureGuestLocation(sessionId:string,token:string,value:LocationPermission){
 if(!value.consent)return ''
 if(!navigator.geolocation)return 'Localização indisponível neste dispositivo.'
 try{
   const pos=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
   await sessionChatApi(sessionId,token,'location',{consent:true,latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy,address:value.address,house_number:value.number,postal_code:value.cep})
   return 'Localização registrada no histórico privado desta consulta.'
 }catch{return 'Não foi possível registrar a localização. Sua consulta continua normalmente.'}
}
export default function GuestLocationCapture({value,onChange}:{value:LocationPermission;onChange:(v:LocationPermission)=>void}){
 const [expanded,setExpanded]=useState(false)
 return <div className="card stack" style={{padding:12,textAlign:'left'}}>
 <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={value.consent} onChange={e=>{onChange({...value,consent:e.target.checked});setExpanded(e.target.checked)}}/>Autorizo compartilhar minha localização de entrada (opcional).</label>
 <p className="muted">Ao entrar, o navegador solicitará permissão. Será registrado um único ponto com data, hora e precisão aproximada no histórico privado desta consulta, sem rastreamento contínuo. Você pode entrar sem compartilhar.</p>
 {value.consent&&<><button type="button" className="btn ghost sm" onClick={()=>setExpanded(v=>!v)}>{expanded?'Ocultar endereço':'Complementar endereço'}</button>{expanded&&<><label className="field">Endereço (opcional)<input maxLength={240} value={value.address} onChange={e=>onChange({...value,address:e.target.value})}/></label><div className="grid cols-2"><label className="field">Número<input maxLength={30} value={value.number} onChange={e=>onChange({...value,number:e.target.value})}/></label><label className="field">CEP<input maxLength={30} value={value.cep} onChange={e=>onChange({...value,cep:e.target.value})}/></label></div><small>O endereço é informado por você; o GPS fornece coordenadas, não garante o número ou CEP.</small></>}</>}
 </div>
}
