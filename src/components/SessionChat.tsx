import {useEffect,useRef,useState} from 'react'
import {attachmentAccept,consultationClock,type ChatEntry} from '../services/privateSessionChat'
export default function SessionChat({open,side,messages,draft,setDraft,onSend,onClose,disabled=false,busy=false,error='',onDownload}:{open:boolean;side:'host'|'guest';messages:ChatEntry[];draft:string;setDraft:(v:string)=>void;onSend:(file?:File)=>Promise<boolean>;onClose:()=>void;disabled?:boolean;busy?:boolean;error?:string;onDownload:(id:string)=>void}){
 const [file,setFile]=useState<File|undefined>()
 const end=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest'})},[open,messages.length])
 if(!open)return null
 return <section className="session-chat" aria-label="Chat da consulta">
 <header><strong>Chat da consulta</strong><button type="button" onClick={onClose} aria-label="Fechar chat">×</button></header>
 <div className="session-chat-list" aria-live="polite">{!messages.length&&<p>Envie mensagens, fotos, vídeos e documentos. Os arquivos serão guardados no histórico privado da consulta.</p>}
 {messages.map(m=><div key={m.id} className={'session-chat-msg '+(m.sender===side?'mine':'')}><small>{m.sender===side?'Eu':side==='host'?'Consulente':'Profissional'}</small>{m.text&&<span>{m.text}</span>}{m.file_name&&<button type="button" className="btn ghost sm" onClick={()=>onDownload(m.id)}>📎 {m.file_name} · {Math.ceil((m.file_size||0)/1024)} KB · Baixar</button>}</div>)}<div ref={end}/></div>
 {file&&<div className="session-chat-attachment"><span>{file.name}</span><button type="button" disabled={busy} onClick={()=>setFile(undefined)}>Remover</button></div>}
 {error&&<p role="alert" className="session-chat-error">{error}</p>}
 <form onSubmit={async e=>{e.preventDefault();if(await onSend(file))setFile(undefined)}}>
 <label className="session-chat-file" title="Anexar foto, vídeo ou documento">📎<input type="file" aria-label="Anexar foto, vídeo ou documento" accept={attachmentAccept} disabled={disabled||busy} onChange={e=>{setFile(e.target.files?.[0]);e.target.value=''}}/></label>
 <input aria-label="Mensagem do chat" maxLength={500} value={draft} onChange={e=>setDraft(e.target.value)} placeholder={disabled?'Aguarde o início da consulta':'Digite uma mensagem…'} disabled={disabled||busy}/>
 <button type="submit" disabled={disabled||busy||(!draft.trim()&&!file)}>{busy?'Enviando…':'Enviar'}</button>
 </form><small className="session-chat-note">Até 10 MB por arquivo. Envie apenas conteúdo autorizado.</small>
 </section>
}
export function ConsultationTimer({startedAt,delta=0}:{startedAt:string|null;delta?:number}){
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{if(!startedAt)return;setNow(Date.now());const id=window.setInterval(()=>setNow(Date.now()),200);return()=>window.clearInterval(id)},[startedAt])
 const clock=consultationClock(startedAt,now+delta)
 if(!clock)return null
 return <div className={'consultation-timer'+(clock.highlight?' reached':'')+(clock.countdown?' countdown':'')} aria-label={clock.countdown?'Consulta começa em '+clock.label+' segundos':'Duração da consulta '+clock.label}>{clock.label}</div>
}
