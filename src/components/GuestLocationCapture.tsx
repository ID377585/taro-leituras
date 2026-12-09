import {sessionChatApi} from '../services/privateSessionChat'

// Only invoked from an informed entry action. Browser refusal is non-blocking.
export async function captureGuestLocation(sessionId:string,token:string){
 if(!navigator.geolocation)return 'Localização indisponível neste dispositivo.'
 try{
   const pos=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}))
   await sessionChatApi(sessionId,token,'location',{consent:true,latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy,address:'',house_number:'',postal_code:''})
   return 'Localização registrada no histórico privado desta consulta.'
 }catch{return 'Localização não compartilhada. Sua consulta continua normalmente.'}
}
