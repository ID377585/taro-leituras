export type NfcDiagnosticData = {
  pn532_ready?: boolean|null; queue_count?: number|null; queue_fault?: boolean|null;
  queue_blocked?: boolean|null; uptime_s?: number|null; flash_encrypted?:boolean|null; nvs_encryption_configured?:boolean|null; secure_boot_enabled?:boolean|null;
}
type Reader = {enabled:boolean;last_seen_at:string|null;setup_mode:boolean;wifi_ssid:string;wifi_rssi:number|null;firmware_version:string;diagnostics?:NfcDiagnosticData|null}
export default function NfcDiagnostics({reader}:{reader:Reader|null|undefined}){
  const seen=reader?.last_seen_at?Date.parse(reader.last_seen_at):NaN
  const fresh=Number.isFinite(seen)&&Date.now()-seen>=-5000&&Date.now()-seen<120000
  const d=fresh?reader?.diagnostics:null
  const sensor=d?.pn532_ready===true?'Respondendo':d?.pn532_ready===false?'Sem resposta':'Não informado'
  const queue=d?.queue_fault?'Falha de armazenamento':d?.queue_blocked?'Bloqueada: contexto alterado':d?.queue_count!=null?String(d.queue_count)+' pendente(s)':'Não informada'
  return <div className="stack">
    <div className="grid cols-4">
      <div className="stat"><div className="l">Comunicação</div><strong>{!reader?'Sem leitor':fresh?'Servidor respondeu':'Sem contato recente'}</strong></div>
      <div className="stat"><div className="l">Sensor PN532</div><strong>{sensor}</strong></div>
      <div className="stat"><div className="l">Fila NFC</div><strong>{queue}</strong></div>
      <div className="stat"><div className="l">Leituras autorizadas</div><strong>{reader?.enabled?'Habilitadas':'Desabilitadas'}</strong></div>
    </div>
    {!fresh&&reader?.last_seen_at&&<div className="alert info">Rede e sinal exibidos são do último contato, não representam conexão atual.</div>}
    {fresh&&reader?.setup_mode&&<div className="alert info">Último contato informado em modo de configuração.</div>}
    {fresh&&(d?.flash_encrypted===false||d?.nvs_encryption_configured===false||d?.secure_boot_enabled===false)&&<div className="alert warn">Proteção física das credenciais ainda não homologada para comercialização.</div>}
    {fresh&&d?.pn532_ready===false&&<div className="alert warn">O ESP32 está online, mas o sensor não respondeu. Confira a montagem antes de usar as cartas.</div>}
    {fresh&&(d?.queue_fault||d?.queue_blocked)&&<div className="alert warn">Eventos preservados; interrompa novas leituras e procure suporte. Não apague a fila.</div>}
  </div>
}
