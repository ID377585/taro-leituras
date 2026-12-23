import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { presence, presenceLabel, sensorLabel } from '../lib/nfcPresence'
import type { CardRow } from '../types'

type Reader = {
  id:string; label:string; enabled:boolean; device_serial:string|null;
  firmware_version:string; wifi_ssid:string; wifi_rssi:number|null;
  last_seen_at:string|null; sensor_ready?:boolean|null; sensor_reported_at?:string|null; setup_mode:boolean; active_session_id:string|null;
}
type Kit = {
  id:string; kit_code:string; label:string; deck_name:string; card_total:number;
  status:string; intended_email:string|null; owner_id:string|null; wifi_ap_ssid:string;
  verified_at:string|null; shipped_at:string|null; activated_at:string|null;
  mapped_cards:number; setup_pin:string|null; reader:Reader|null;
}
type Bundle = {
  kit:Kit; activation_code_once:string; reader_token_once:string; reader_id:string;
  setup_pin:string; wifi_ap_ssid:string; ingest_url:string;
  firmware_values:Record<string,string>;
}
type Scan = {id:string;uid_hex:string;outcome:string;created_at:string;card_id:number|null}


const statusLabel:Record<string,string>={draft:'Em preparação',ready:'Verificado',shipped:'Enviado',active:'Ativo',suspended:'Suspenso',retired:'Encerrado'}

export default function KitsAdminPage(){
  const [now,setNow]=useState(Date.now)
  const [kits,setKits]=useState<Kit[]>([])
  const [cards,setCards]=useState<CardRow[]>([])
  const [selectedId,setSelectedId]=useState('')
  const [label,setLabel]=useState('')
  const [deckName,setDeckName]=useState('Rider-Waite')
  const [cardTotal,setCardTotal]=useState('78')
  const [intendedEmail,setIntendedEmail]=useState('')
  const [bundle,setBundle]=useState<Bundle|null>(null)
  const [uid,setUid]=useState('')
  const [cardId,setCardId]=useState('')
  const [scans,setScans]=useState<Scan[]>([])
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)

  const selected=useMemo(()=>kits.find(k=>k.id===selectedId)??kits[0]??null,[kits,selectedId])

  const call=async(body:Record<string,unknown>)=>{
    setBusy(true);setMessage('')
    try{
      const {data,error}=await supabase.functions.invoke('nfc-kit',{body})
      if(error)throw error
      if(data?.error)throw new Error(String(data.error))
      return data
    }catch(error){
      setMessage('Erro: '+String((error as Error).message||'operação não concluída'))
      return null
    }finally{setBusy(false)}
  }

  const load=async()=>{
    const [kitResult,cardResult]=await Promise.all([
      call({action:'list'}),
      supabase.from('cards').select('*').order('id'),
    ])
    if(kitResult?.kits){
      setKits(kitResult.kits as Kit[])
      setSelectedId(current=>(kitResult.kits as Kit[]).some(k=>k.id===current)?current:kitResult.kits[0]?.id??'')
    }
    if(!cardResult.error)setCards((cardResult.data??[]) as CardRow[])
  }

  useEffect(()=>{
    void load()
    let stopped=false,pending=false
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

  const loadScans=async(kitId:string)=>{
    const data=await call({action:'recent_scans',kit_id:kitId})
    if(data?.scans)setScans(data.scans as Scan[])
  }
  useEffect(()=>{if(selected?.id)void loadScans(selected.id);else setScans([])},[selected?.id])

  const createKit=async(e:FormEvent)=>{
    e.preventDefault()
    const total=Number(cardTotal)
    if(!label.trim()||!deckName.trim()||!Number.isInteger(total))return
    const data=await call({action:'create_kit',label:label.trim(),deck_name:deckName.trim(),card_total:total,intended_email:intendedEmail.trim()||null})
    if(!data?.kit)return
    setBundle(data as Bundle)
    setLabel('');setIntendedEmail('')
    setMessage('Kit criado. Salve agora o pacote de provisionamento: o token do leitor não será exibido novamente.')
    await load()
    setSelectedId(data.kit.id)
  }

  const bind=async()=>{
    if(!selected||!uid||!cardId)return
    const data=await call({action:'bind_card',kit_id:selected.id,uid_hex:uid,card_id:Number(cardId)})
    if(data?.binding){
      setUid('');setCardId('')
      setMessage('Carta associada ao kit. Continue até completar o baralho.')
      await load();await loadScans(selected.id)
    }
  }

  const verify=async()=>{
    if(!selected)return
    const data=await call({action:'verify_kit',kit_id:selected.id})
    if(data?.kit){setMessage('Kit verificado: todas as cartas estão cadastradas.');await load()}
  }
  const ship=async()=>{
    if(!selected)return
    const email=window.prompt('E-mail do profissional que receberá o kit:',selected.intended_email??'')?.trim()??''
    const data=await call({action:'mark_shipped',kit_id:selected.id,intended_email:email||null})
    if(data?.kit){setMessage('Kit marcado como enviado. O código de ativação fica vinculado ao e-mail informado, quando houver.');await load()}
  }
  const reissue=async()=>{
    if(!selected)return
    const data=await call({action:'reissue_activation',kit_id:selected.id,intended_email:selected.intended_email})
    if(data?.activation_code_once){
      await navigator.clipboard.writeText(data.activation_code_once).catch(()=>{})
      setMessage('Novo código de ativação gerado e copiado. O código anterior deixou de funcionar.')
    }
  }
  const transfer=async()=>{
    if(!selected||!window.confirm('Desvincular este kit do proprietário atual e gerar novo código de ativação?'))return
    const email=window.prompt('E-mail do novo proprietário (opcional):','')??''
    const data=await call({action:'transfer_reset',kit_id:selected.id,intended_email:email.trim()||null})
    if(data?.activation_code_once){
      await navigator.clipboard.writeText(data.activation_code_once).catch(()=>{})
      setMessage('Kit liberado para transferência. Novo código copiado: '+data.activation_code_once)
      await load()
    }
  }

  const firmwareBlock=bundle?Object.entries(bundle.firmware_values).map(([k,v])=>`#define ${k} "${v}"`).join('\n'):''

  return <div className="stack">
    <section className="card stack">
      <div><div className="kicker">Administração · hardware privado</div><h2>Provisionar novo kit NFC</h2>
        <p className="muted">Cadastre o kit antes de enviar. O comprador recebe o baralho já mapeado e só precisa ativar a conta e configurar o Wi-Fi.</p></div>
      <form className="grid cols-2" onSubmit={createKit}>
        <label className="field">Identificação do kit<input required value={label} onChange={e=>setLabel(e.target.value)} placeholder="Ex.: Kit Ana Souza"/></label>
        <label className="field">Baralho<input required value={deckName} onChange={e=>setDeckName(e.target.value)} placeholder="Rider-Waite"/></label>
        <label className="field">Quantidade de cartas<input type="number" min={1} max={200} required value={cardTotal} onChange={e=>setCardTotal(e.target.value)}/></label>
        <label className="field">E-mail do destinatário (opcional)<input type="email" value={intendedEmail} onChange={e=>setIntendedEmail(e.target.value)} placeholder="cliente@exemplo.com"/></label>
        <div><button className="btn gold" disabled={busy}>Criar kit e credenciais</button></div>
      </form>
      {message&&<div className={`alert ${message.startsWith('Erro')?'err':'ok'}`}>{message}</div>}
    </section>

    {bundle&&<section className="card stack">
      <div className="alert warn"><strong>Provisionamento de uso único.</strong> Guarde estas informações com o kit. O token do leitor não poderá ser consultado novamente.</div>
      <div className="grid cols-2">
        <div><div className="kicker">Kit</div><strong>{bundle.kit.kit_code}</strong><div className="muted">{bundle.kit.deck_name}</div></div>
        <div><div className="kicker">Código de ativação</div><code>{bundle.activation_code_once}</code></div>
        <div><div className="kicker">Rede de configuração</div><code>{bundle.wifi_ap_ssid}</code><div className="muted">Senha/PIN: <strong>{bundle.setup_pin}</strong></div></div>
        <div><div className="kicker">Leitor</div><code>{bundle.reader_id}</code></div>
      </div>
      <label className="field">Configuração para gravar no ESP32<textarea readOnly rows={8} value={firmwareBlock}/></label>
      <div className="public-actions">
        <button type="button" className="btn ghost" onClick={()=>void navigator.clipboard.writeText(bundle.activation_code_once)}>Copiar código de ativação</button>
        <button type="button" className="btn ghost" onClick={()=>void navigator.clipboard.writeText(firmwareBlock)}>Copiar configuração do firmware</button>
        <button type="button" className="btn ghost" onClick={()=>setBundle(null)}>Ocultar dados sensíveis</button>
      </div>
    </section>}

    <section className="card stack">
      <div className="session-row"><div className="grow"><div className="kicker">Estoque interno</div><h2>Kits cadastrados</h2></div><button className="btn ghost sm" disabled={busy} onClick={()=>void load()}>Atualizar</button></div>
      {kits.length===0&&<p className="muted">Nenhum kit cadastrado.</p>}
      <div className="kit-admin-grid">
        {kits.map(kit=><button type="button" key={kit.id} className={`kit-admin-card ${kit.id===selected?.id?'selected':''}`} onClick={()=>setSelectedId(kit.id)}>
          <div className="session-row"><strong>{kit.kit_code}</strong><span className="badge gold">{statusLabel[kit.status]??kit.status}</span></div>
          <span>{kit.label}</span><small>{kit.deck_name} · {kit.mapped_cards}/{kit.card_total} cartas</small>
          <small>{kit.owner_id?'Proprietário ativado':kit.intended_email||'Sem destinatário definido'}</small>
          <small>{ 'ESP32: '+presenceLabel[presence(kit.reader?.last_seen_at,kit.reader?.firmware_version,now)] } · PN532: {sensorLabel(presence(kit.reader?.last_seen_at,kit.reader?.firmware_version,now),kit.reader?.sensor_ready,kit.reader?.sensor_reported_at,now)}</small>
        </button>)}
      </div>
    </section>

    {selected&&<section className="card stack">
      <div className="session-row"><div className="grow"><div className="kicker">{selected.kit_code}</div><h2>Preparar e conferir baralho</h2>
        <p className="muted">{selected.deck_name} · {selected.mapped_cards}/{selected.card_total} cartas cadastradas</p></div>
        <span className="badge gold">{statusLabel[selected.status]??selected.status}</span></div>

      <div className="grid cols-3">
        <label className="field">UID da etiqueta<input value={uid} onChange={e=>setUid(e.target.value.toUpperCase().replace(/[^0-9A-F]/g,''))} placeholder="04AA1122334455"/></label>
        <label className="field">Carta<select value={cardId} onChange={e=>setCardId(e.target.value)}><option value="">Selecione</option>{cards.map(card=><option key={card.id} value={card.id}>{card.id} — {card.name}</option>)}</select></label>
        <div style={{alignSelf:'end'}}><button className="btn gold" type="button" disabled={busy||!uid||!cardId||!['draft','ready'].includes(selected.status)} onClick={()=>void bind()}>Cadastrar carta</button></div>
      </div>

      <div>
        <div className="session-row"><strong>UIDs lidos pelo aparelho</strong><button className="btn ghost sm" onClick={()=>void loadScans(selected.id)}>Atualizar leituras</button></div>
        <div className="kit-scan-list">{scans.length===0?<p className="muted">Aproxime uma carta do leitor durante a preparação para capturar o UID.</p>:scans.slice(0,12).map(scan=><button type="button" className="btn ghost sm" key={scan.id} onClick={()=>setUid(scan.uid_hex)}><code>{scan.uid_hex}</code> · {new Date(scan.created_at).toLocaleTimeString('pt-BR')}</button>)}</div>
      </div>

      <div className="public-actions">
        {selected.status==='draft'&&<button className="btn gold" disabled={busy||selected.mapped_cards!==selected.card_total} onClick={()=>void verify()}>Verificar {selected.card_total}/{selected.card_total} cartas</button>}
        {selected.status==='ready'&&<button className="btn gold" disabled={busy} onClick={()=>void ship()}>Marcar como enviado</button>}
        {!selected.owner_id&&<button className="btn ghost" disabled={busy} onClick={()=>void reissue()}>Gerar novo código de ativação</button>}
        {selected.owner_id&&<button className="btn ghost" disabled={busy} onClick={()=>void transfer()}>Transferir kit para outro profissional</button>}
      </div>
      <div className="muted" style={{fontSize:12}}>Rede local de configuração: <strong>{selected.wifi_ap_ssid}</strong>{selected.setup_pin&&<> · PIN <strong>{selected.setup_pin}</strong></>}</div>
    </section>}
  </div>
}
