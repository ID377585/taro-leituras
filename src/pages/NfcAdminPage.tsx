import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { presence, presenceLabel, presenceClass, sensorLabel } from '../lib/nfcPresence'
import type { SessionRow } from '../types'

type Reader={id:string;label:string;enabled:boolean;active_session_id:string|null;firmware_version:string;wifi_ssid:string;wifi_rssi:number|null;last_seen_at:string|null;sensor_ready?:boolean|null; sensor_reported_at?:string|null; setup_mode:boolean}
type Kit={id:string;kit_code:string;label:string;deck_name:string;card_total:number;status:string;wifi_ap_ssid:string;mapped_cards:number;setup_pin:string|null;reader:Reader|null}


export default function NfcAdminPage(){
  const [now,setNow]=useState(Date.now)
  const [kits,setKits]=useState<Kit[]>([])
  const [selectedId,setSelectedId]=useState('')
  const [activation,setActivation]=useState('')
  const [sessions,setSessions]=useState<SessionRow[]>([])
  const [sessionId,setSessionId]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const selected=useMemo(()=>kits.find(k=>k.id===selectedId)??kits[0]??null,[kits,selectedId])

  const state=presence(selected?.reader?.last_seen_at,selected?.reader?.firmware_version,now)
  const call=async(fn:string,body:Record<string,unknown>)=>{
    setBusy(true);setMessage('')
    try{
      const {data,error}=await supabase.functions.invoke(fn,{body})
      if(error)throw error
      if(data?.error)throw new Error(String(data.error))
      return data
    }catch(error){
      const raw=String((error as Error).message||'')
      setMessage(raw.includes('activation_email_mismatch')
        ?'Este código foi preparado para outro e-mail. Entre com a conta informada no pedido.'
        :'Não foi possível concluir: '+raw)
      return null
    }finally{setBusy(false)}
  }

  const load=async()=>{
    const [kitData,sessionResult]=await Promise.all([
      call('nfc-kit',{action:'list'}),
      supabase.from('sessions').select('*').eq('status','live').order('created_at',{ascending:false}),
    ])
    if(kitData?.kits){
      const list=kitData.kits as Kit[]
      setKits(list)
      setSelectedId(current=>list.some(k=>k.id===current)?current:list[0]?.id??'')
    }
    if(!sessionResult.error)setSessions((sessionResult.data??[]) as SessionRow[])
  }

  useEffect(()=>{
    void load()
    let stopped=false, pending=false
    const refresh=async()=>{
      if(stopped||pending||document.hidden)return
      pending=true
      try{
        const {data,error}=await supabase.functions.invoke('nfc-kit',{body:{action:'list'}})
        if(!stopped&&!error&&data?.kits)setKits(data.kits as Kit[])
      }finally{pending=false}
    }
    const timer=window.setInterval(()=>void refresh().catch(()=>{}),5000)
    const clock=window.setInterval(()=>setNow(Date.now()),1000)
    return()=>{stopped=true;window.clearInterval(timer);window.clearInterval(clock)}
  },[])
  useEffect(()=>{setSessionId(selected?.reader?.active_session_id??'')},[selected?.reader?.id,selected?.reader?.active_session_id])

  const activate=async()=>{
    const code=activation.trim()
    if(!code)return
    const data=await call('nfc-kit',{action:'activate',activation_code:code})
    if(data?.kit){
      setActivation('')
      setMessage('Kit ativado na sua conta. Agora configure o Wi-Fi do aparelho.')
      await load()
      setSelectedId(data.kit.kit_id)
    }
  }
  const setSession=async()=>{
    if(!selected?.reader)return
    const data=await call('nfc-admin',{action:'set_session',reader_id:selected.reader.id,session_id:sessionId||null})
    if(data)setMessage('Sessão do kit atualizada.')
  }

  return <div className="stack">
    <section className="card stack">
      <div><div className="kicker">Modo profissional</div><h2>Meus kits de leitura</h2>
        <p className="muted">O baralho chega pré-cadastrado. No primeiro acesso, ative o código que acompanha o kit e configure a rede Wi-Fi pelo celular.</p></div>
      <div className="form-row">
        <label className="field grow">Código de ativação
          <input value={activation} onChange={e=>setActivation(e.target.value.toUpperCase())} placeholder="TARO-XXXX-XXXX-XXXX" autoComplete="off"/>
        </label>
        <button className="btn gold" disabled={busy||!activation.trim()} onClick={()=>void activate()}>Ativar meu kit</button>
      </div>
      {message&&<div className={`alert ${message.startsWith('Não')||message.startsWith('Este')?'err':'ok'}`}>{message}</div>}
    </section>

    {kits.length===0?<section className="card stack"><h3>Nenhum kit ativado nesta conta</h3><p className="muted">Use o código entregue junto com o equipamento. O mesmo código só funciona uma vez e pode ser vinculado ao e-mail definido no envio.</p></section>:<>
      <section className="card stack">
        <label className="field">Kit ativo na tela
          <select value={selected?.id??''} onChange={e=>setSelectedId(e.target.value)}>
            {kits.map(kit=><option key={kit.id} value={kit.id}>{kit.kit_code} — {kit.deck_name}</option>)}
          </select>
        </label>
      </section>

      {selected&&<section className="card stack">
        <div className="session-row">
          <div className="grow"><div className="kicker">{selected.kit_code}</div><h2>{selected.deck_name}</h2><p className="muted">{selected.mapped_cards}/{selected.card_total} cartas pré-cadastradas</p></div>
          <span className={`badge ${presenceClass[state]}`}>{state==='unstable'?presenceLabel[state]:'KIT '+presenceLabel[state]}</span>
        </div>

        <div className="grid cols-4">
          <div className="stat"><div className="l">Última rede informada</div><strong>{selected.reader?.wifi_ssid||'Não conectado'}</strong></div>
          <div className="stat"><div className="l">Último sinal</div><strong>{selected.reader?.wifi_rssi!=null?selected.reader.wifi_rssi+' dBm':'—'}</strong></div>
          <div className="stat"><div className="l">Firmware</div><strong>{selected.reader?.firmware_version||'—'}</strong></div>
          <div className="stat"><div className="l">Último contato</div><strong>{selected.reader?.last_seen_at?new Date(selected.reader.last_seen_at).toLocaleString('pt-BR'):'Nunca'}</strong></div>
        </div>
        <div className="alert info">ESP32 / servidor: {presenceLabel[state]}. Sensor PN532: {sensorLabel(state,selected.reader?.sensor_ready,selected.reader?.sensor_reported_at,now)}. Kit online não confirma leitura NFC.</div>
      </section>}

      {selected&&<section className="card stack">
        <div><div className="kicker">Primeira conexão ou troca de local</div><h2>Configurar Wi-Fi pelo celular</h2></div>
        <ol className="wifi-setup-steps">
          <li><strong>Ligue o kit.</strong> Se ele não encontrar uma rede já salva, o modo de configuração abre automaticamente.</li>
          <li>Para trocar de rede manualmente, <strong>segure o botão BOOT do ESP32 por 4 segundos</strong>.</li>
          <li>No celular, abra Wi-Fi e conecte na rede <code>{selected.wifi_ap_ssid}</code>.</li>
          <li>Senha da rede do kit: <code>{selected.setup_pin??'PIN do cartão entregue com o kit'}</code>.</li>
          <li>A tela de configuração deve abrir sozinha. Se não abrir, acesse <code>http://192.168.4.1</code>.</li>
          <li>Escolha o Wi-Fi do local ou o hotspot do celular, informe a senha e toque em <strong>Salvar e conectar</strong>.</li>
        </ol>
        <div className="alert info">O aparelho memoriza até 5 redes e tenta reconectar automaticamente. Redes públicas que exigem aceitar termos ou fazer login em uma página externa podem não funcionar diretamente no ESP32; nesses locais, use um Wi-Fi comum ou o hotspot do celular.</div>
        <div className="public-actions"><button className="btn ghost" onClick={()=>window.open('http://192.168.4.1','_blank')}>Abrir configuração local</button><button className="btn ghost" onClick={()=>void load()}>Atualizar status</button></div>
      </section>}

      {selected?.reader&&<section className="card stack">
        <div><div className="kicker">Uso durante a consulta</div><h2>Vincular o kit à leitura aberta</h2></div>
        <label className="field">Sessão em andamento
          <select value={sessionId} onChange={e=>setSessionId(e.target.value)}>
            <option value="">Nenhuma sessão ativa</option>
            {sessions.map(session=><option key={session.id} value={session.id}>{session.client_name} — {session.room_code}</option>)}
          </select>
        </label>
        <div><button className="btn gold" disabled={busy} onClick={()=>void setSession()}>Usar este kit na sessão</button></div>
        {sessions.length===0&&<p className="muted">Abra uma leitura para que ela apareça aqui. Depois disso, aproximar uma carta do leitor envia a carta diretamente para a sessão.</p>}
      </section>}
    </>}
  </div>
}
