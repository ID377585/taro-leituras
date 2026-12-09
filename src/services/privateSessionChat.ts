import {useCallback,useEffect,useRef,useState} from 'react'
import {supabase} from '../lib/supabase'
export type ChatEntry={id:string;sender:'host'|'guest';text:string;file_name:string|null;file_type:string|null;file_size:number|null;created_at:string}
export type GuestLocation={latitude:number;longitude:number;accuracy_m:number;address:string;house_number:string;postal_code:string;captured_at:string}
export type ChatData={messages:ChatEntry[];started_at:string|null;duration:number|null;location:GuestLocation|null;server_now:number}
export async function sessionChatApi(sessionId:string,token:string|undefined,action:string,extra:Record<string,unknown>={}){
 const {data,error}=await supabase.functions.invoke('session-chat-private',{body:{session_id:sessionId,...(token!==undefined?{token}:{}),action,...extra}})
 if(error||data?.error)throw Error(data?.error||'Não foi possível concluir a operação. Confira sua conexão.')
 return data
}
export const attachmentAccept='.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.avif,.bmp,.mp4,.mov,.webm,.m4v,.avi,.mkv,.mpeg,.mpg,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.odt,.ods,.odp'
export async function encodeAttachment(file:File){
 if(file.size<=0||file.size>10485760)throw Error('Selecione um arquivo de até 10 MB.')
 if(!attachmentAccept.split(',').includes('.'+file.name.split('.').pop()?.toLowerCase()))throw Error('Formato de arquivo não permitido.')
 const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.readAsDataURL(file)})
 return {name:file.name,data}
}
export async function downloadChatFile(sessionId:string,token:string|undefined,messageId:string){
 const {url}=await sessionChatApi(sessionId,token,'download',{message_id:messageId})
 const a=document.createElement('a');a.href=url;a.rel='noreferrer';a.referrerPolicy='no-referrer';a.click()
}
export const formatConsultationDuration=(n:number)=>{const s=Math.max(0,Math.floor(n));return Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
export function consultationClock(startedAt:string|null,now:number){
 if(!startedAt)return null
 const start=Date.parse(startedAt);if(!Number.isFinite(start))return null
 const left=Math.max(0,Math.ceil((start-now)/1000)),elapsed=Math.max(0,Math.floor((now-start)/1000))
 return {countdown:left,elapsed,label:left?String(left):formatConsultationDuration(elapsed),highlight:elapsed>=2700}
}
export function usePrivateSessionChat(sessionId:string|undefined,token:string|undefined,side:'host'|'guest',enabled:boolean,open:boolean){
 const [data,setData]=useState<ChatData|null>(null),[unread,setUnread]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[clockDelta,setClockDelta]=useState(0)
 const seen=useRef(new Set<string>()),openRef=useRef(open),scope=useRef(''),busyRef=useRef(false),requestSeq=useRef(0)
 const key=sessionId+'|'+(token??'')+'|'+side
 openRef.current=open
 useEffect(()=>{scope.current=key;seen.current.clear();setData(null);setUnread(0);setBusy(false);busyRef.current=false;setError('');setClockDelta(0);return()=>{scope.current=''}},[key])
 useEffect(()=>{if(open)setUnread(0)},[open])
 const refresh=useCallback(async()=>{
  if(!sessionId||!enabled)return
  const t0=Date.now(),seq=++requestSeq.current
  try{const next=await sessionChatApi(sessionId,token,'list') as ChatData;if(scope.current!==key||seq!==requestSeq.current)return
   let count=0
   for(const m of next.messages){if(!seen.current.has(m.id)&&m.sender!==side)count++;seen.current.add(m.id)}
   if(count&&!openRef.current)setUnread(v=>v+count)
   setData(next);setClockDelta(next.server_now-(t0+Date.now())/2)
  }catch{ /* retry on next poll; do not erase persisted messages */ }
 },[sessionId,token,side,key,enabled])
 useEffect(()=>{if(!enabled)return;let stopped=false;let timer:number;const poll=async()=>{await refresh();if(!stopped)timer=window.setTimeout(poll,10000)};void poll();return()=>{stopped=true;window.clearTimeout(timer)}},[refresh,enabled])
 const send=async(text:string,file?:File)=>{
  if(!sessionId||busyRef.current)return false
  busyRef.current=true;setBusy(true);setError('')
  try{const encoded=file?await encodeAttachment(file):undefined;await sessionChatApi(sessionId,token,'send',{text,...(encoded?{file:encoded}:{})});await refresh();return true}
  catch(e){if(scope.current===key)setError((e as Error).message);return false}
  finally{if(scope.current===key){busyRef.current=false;setBusy(false)}}
 }
 const download=async(id:string)=>{if(!sessionId)return;setError('');try{await downloadChatFile(sessionId,token,id)}catch(e){setError((e as Error).message)}}
 return {data,unread,busy,error,send,download,refresh,clockDelta}
}
