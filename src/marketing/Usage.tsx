import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
type Limits={id:string,name:string,ai:number|null,voice:number|null,storage_mb:number|null}
type Usage={name?:string,period:string,admin:boolean,ai:number,voice:number,bytes:number,remaining:number,ai_limit:number|null,voice_limit:number|null,storage_mb:number|null}
const cap=(x:string)=>x.trim()===''?null:Number(x)
function Gauge({label,used,limit}:{label:string,used:number,limit:number|null}){
  const ratio=limit?Math.min(1,used/limit):0
  return <article><strong>{label}</strong><div>{used.toLocaleString('pt-BR',{maximumFractionDigits:2})}{limit!=null?' de '+limit:' · sem limite do plano'}</div>
    {limit!==null&&<><progress aria-label={label} value={ratio} max={1}/>{(limit===0||used>=limit)?<small role="alert">Limite atingido</small>:ratio>=.8?<small>Acima de 80% da franquia</small>:null}</>}
  </article>
}
export default function Usage(){
  const [u,set]=useState<Usage>()
  const [plans,configure]=useState<Limits[]>([])
  const [note,show]=useState('')
  const [working,busy]=useState(false)
  async function load(){
    const {data,error}=await supabase.rpc('studio_meter')
    if(error||!data?.period){show('Não foi possível consultar o consumo.');return}
    set(data)
    if(data.admin){
      const r=await supabase.rpc('studio_manage_limits')
      if(!r.error&&Array.isArray(r.data))configure(r.data)
      else show('Os limites administrativos estão indisponíveis.')
    }
  }
  useEffect(()=>{void load()},[])
  return <div className="stack mk-report">
    <div className="mk-row"><h3>{u?.name||'Consumo do perfil'}</h3><button className="btn sm ghost" disabled={working} onClick={()=>void load()}>Atualizar consumo</button></div>
    {u&&<>
      <p>Desde {u.period.split('-').reverse().join('/')} · {u.remaining<0?'IA sem acesso individual ou por plano':u.remaining+' tentativas de IA restantes hoje'}.</p>
      <div className="mk-shelf">
        <Gauge label="Tentativas de IA" used={u.ai} limit={u.ai_limit}/>
        <Gauge label="Tentativas de voz sintética" used={u.voice} limit={u.voice_limit}/>
        <Gauge label="Biblioteca privada · MB" used={u.bytes/1048576} limit={u.storage_mb}/>
      </div>
      <small>IA e voz renovam no primeiro dia de cada mês em São Paulo. Tentativas contam mesmo se o processamento falhar. A biblioteca inclui a lixeira. Gravações e vídeos gerados no dispositivo não usam créditos de voz.</small>
      {u.admin&&<details className="mk-panel"><summary>Administração · franquias por assinatura</summary>
        <p>Deixe em branco para manter a regra individual de IA ou remover o teto do plano. Zero bloqueia novos usos. Uma franquia positiva de IA habilita até 10 tentativas por dia para assinantes sem regra individual. A alteração vale imediatamente para todas as assinaturas ativas do plano.</p>
        {plans.map(p=><form className="stack mk-panel" key={p.id+JSON.stringify(p)} onSubmit={async e=>{
          e.preventDefault()
          const form=new FormData(e.currentTarget)
          if(working||!confirm('Aplicar estes limites a todos os assinantes do plano '+p.name+'?'))return
          busy(true)
          try{
            const {error}=await supabase.rpc('studio_manage_limits',{target:p.id,ai_cap:cap(String(form.get('ai'))),voice_cap:cap(String(form.get('voice'))),space_cap:cap(String(form.get('storage_mb')))})
            if(error)throw error
            show('Franquias atualizadas para '+p.name+'.');await load()
          }catch{show('Não foi possível alterar as franquias.')}finally{busy(false)}
        }}>
          <h4>{p.name}</h4>
          <div className="mk-fields">{(['ai','voice','storage_mb'] as const).map((k,i)=><label className="field" key={k}>{['IA por mês','Voz por mês','Biblioteca (MB)'][i]}
            <input name={k} type="number" min={0} max={[930,10000,102400][i]} step={1} defaultValue={p[k]??''} placeholder="Sem teto do plano"/></label>)}</div>
          <button className="btn sm ghost" disabled={working}>Salvar limites · {p.name}</button>
        </form>)}
      </details>}
    </>}
    {note&&<p role="status">{note}</p>}
  </div>
}
