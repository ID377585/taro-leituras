import {useEffect,useState} from 'react'
import {supabase} from '../lib/supabase'
type Row={source:string|null,content:string|null,requests:number,paid:number,gross_cents:number}
export default function Results(){
  const [rows,setRows]=useState<Row[]>([])
  const [notice,show]=useState('Consultando reservas…')
  useEffect(()=>{
    let live=true
    supabase.rpc('my_helena_results').then(({data,error})=>{
      if(!live)return
      setRows(data||[])
      show(error?'Relatório indisponível para este perfil.':data?.length?'':'Sem reservas registradas no período.')
    })
    return ()=>{live=false}
  },[])
  return <div className="stack"><h3>Reservas recebidas nos últimos 30 dias</h3>
    <small>Origem informada no link durante esta sessão. Só inclui pedidos em horários publicados. Valores brutos em reais de reservas com pagamento marcado como pago.</small>
    {notice?<p role="status">{notice}</p>:<div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}>
      <thead><tr><th>Rede</th><th>Conteúdo</th><th>Pedidos</th><th>Pagos</th><th>Bruto</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.source+'-'+r.content}><td>{r.source||'Sem atribuição'}</td><td>{r.content||'—'}</td><td>{r.requests}</td><td>{r.paid}</td><td>{(r.gross_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</td></tr>)}</tbody>
    </table></div>}
  </div>
}
