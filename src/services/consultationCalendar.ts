export const zone='America/Sao_Paulo'
export const dayKey=(date:Date|string)=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day}
export const clockLabel=(date:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(date))
export const dateLabel=(day:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'full'}).format(new Date(day+'T12:00:00-03:00'))
export const localInstant=(day:string,time:string)=>new Date(day+'T'+time+':00-03:00')
export function shiftMonth(month:string,step:number){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+step,1)).toISOString().slice(0,7)}
export function monthGrid(month:string){const [y,m]=month.split('-').map(Number);const first=new Date(Date.UTC(y,m-1,1)).getUTCDay();const count=new Date(Date.UTC(y,m,0)).getUTCDate();return Array.from({length:Math.ceil((first+count)/7)*7},(_,i)=>i<first||i>=first+count?null:month+'-'+String(i-first+1).padStart(2,'0'))}
export const overlaps=(a:number,b:number,c:number,d:number)=>a<d&&c<b
export const bufferMs=45*60000
export const separated=(a:number,b:number,c:number,d:number)=>!overlaps(a,b,c-bufferMs,d+bufferMs)
export const timeOptions=Array.from({length:96},(_,i)=>String(Math.floor(i/4)).padStart(2,'0')+':'+String(i%4*15).padStart(2,'0'))
export type AgendaItem={id:string;starts_at:string;ends_at?:string;name:string;modality:string;status:string;session_id?:string|null;booking_id?:string|null}
export const statusLabel=(s:string)=>({requested:'Aguardando aprovação',confirmed:'Confirmada',completed:'Concluída',scheduled:'Agendada',live:'Em atendimento',done:'Concluída',canceled:'Cancelada'} as Record<string,string>)[s]||s
export function mergeAgenda(bookings:AgendaItem[],requests:AgendaItem[],sessions:AgendaItem[]){
 const ids=new Set(bookings.map(b=>b.id)),linked=new Set(bookings.map(b=>b.session_id).filter(Boolean))
 return [...bookings,...requests.filter(r=>r.status==='requested'&&(!r.booking_id||!ids.has(r.booking_id))),...sessions.filter(s=>!linked.has(s.id)&&(!s.booking_id||!ids.has(s.booking_id)))].filter(x=>x.status!=='canceled').sort((a,b)=>a.starts_at.localeCompare(b.starts_at))
}
export function proposalMessage(day:string,time:string,modality:string,duration:number,price:string,published:boolean){
 return 'Olá! '+(published?'Tenho este horário publicado para solicitação de consulta':'Gostaria de sugerir este horário para sua consulta')+' de Tarô.\n\nData: '+dateLabel(day)+'\nHorário: '+time+' (horário de Brasília)\nModalidade: '+modality+'\nDuração: '+duration+' min\nValor: '+price+'\n\n'+(published?'Solicite pelo calendário da plataforma: https://taro-leituras.vercel.app/reservar':'Este horário é uma sugestão, sujeito à disponibilidade e confirmação. Podemos confirmar?')
}

export type DirectConsultation={id:string;guest_token:string;room_code:string;client_name:string;reading_type_name:string;duration_minutes:number;price_cents:number}
export function guestInvite(session:{id:string;guest_token:string}){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.id)||!/^[0-9a-f]{32}$/i.test(session.guest_token))throw Error('Convite inválido')
 return 'https://taro-leituras.vercel.app/sala/'+session.id+'?t='+session.guest_token
}
export function directConsultationMessage(day:string,time:string,session:DirectConsultation,recipient?:string){
 const price=session.price_cents>0?(session.price_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Valor a confirmar'
 return 'Olá. Agendei o horário para a consulta de Tarô (Vídeo chamada).\n\nData: '+dateLabel(day)+'\nHorário: '+time+' (horário de Brasília)\nModalidade: '+session.reading_type_name+'\nDuração: '+session.duration_minutes+' min\nValor: '+price+'\n\nSegue o Link de acesso para a sua Consulta: '+guestInvite(session)+(recipient?'\n\n*Pagamento via Pix*\nRecebedor: '+recipient+'\nEnviarei a chave e o QR Code separadamente. Confira o nome do recebedor no banco. A consulta depende da confirmação do horário e do pagamento.':'')
}
