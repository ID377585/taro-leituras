import {useState} from 'react'
import {guestInvite} from '../services/consultationCalendar'
export default function CopyGuestInvite({session}:{session:{id:string;guest_token:string;guest_link_active:boolean;status:string}}){
 const [status,setStatus]=useState('')
 if(!session.guest_link_active||!['live','scheduled'].includes(session.status))return null
 return <><button type="button" className="btn ghost sm" onClick={async()=>{try{await navigator.clipboard.writeText(guestInvite(session));setStatus('Link copiado!')}catch{setStatus('Não foi possível copiar o link.')}}}>Copiar link Guest</button>{status&&<small role="status">{status}</small>}</>
}
