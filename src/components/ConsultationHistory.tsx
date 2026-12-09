import {useEffect,useState} from 'react'
import {sessionChatApi,downloadChatFile,formatConsultationDuration,type ChatData} from '../services/privateSessionChat'
export default function ConsultationHistory({sessionId}:{sessionId:string}){
 const [data,setData]=useState<ChatData|null>(null),[error,setError]=useState('')
 useEffect(()=>{let live=true;setData(null);setError('');void sessionChatApi(sessionId,undefined,'list').then(d=>{if(live)setData(d)}).catch(()=>{if(live)setError('Não foi possível carregar o histórico privado do chat.')});return()=>{live=false}},[sessionId])
 if(!data)return <section className="card stack"><h2>Histórico do atendimento</h2><p role="status">{error||'Carregando…'}</p></section>
 const loc=data.location
 return <section className="card stack"><h2>Histórico do atendimento</h2>
 <div className="stat"><div className="l">Duração registrada pelo cronômetro</div><strong>{data.duration===null?'Não registrada / em andamento':formatConsultationDuration(data.duration)}</strong>{data.started_at&&<p className="muted">Início: {new Date(data.started_at).toLocaleString('pt-BR')}</p>}</div>
 <div className="stat"><div className="l">Localização compartilhada pelo consulente</div>{loc?<><p>{loc.address||'Endereço não informado'}{loc.house_number?', '+loc.house_number:''}{loc.postal_code?' · CEP '+loc.postal_code:''}</p><p>Coordenadas: {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)} · Precisão aproximada: {Math.round(loc.accuracy_m)} m</p><p className="muted">Registrado em {new Date(loc.captured_at).toLocaleString('pt-BR')}. Endereço informado pelo consulente.</p></>:<p>Não compartilhada.</p>}</div>
 <h3>Mensagens e anexos da consulta</h3>{!data.messages.length&&<p className="muted">Nenhuma mensagem registrada.</p>}
 {data.messages.map(m=><article key={m.id} className="stat"><small>{m.sender==='host'?'Profissional':'Consulente'} · {new Date(m.created_at).toLocaleString('pt-BR')}</small>{m.text&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{m.text}</p>}{m.file_name&&<button type="button" className="btn ghost sm" onClick={()=>void downloadChatFile(sessionId,undefined,m.id).catch(()=>setError('Não foi possível baixar o anexo.'))}>📎 Baixar {m.file_name}</button>}</article>)}
 {error&&<p role="alert">{error}</p>}
 </section>
}
