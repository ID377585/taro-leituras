type Post = {
  id:number|string
  draft:boolean
  publicationDate:{dateTime:string,timezone:string}
  text:string
  providers:{network:string,status:string}[]
}
export function normalizeSchedule(payload:{data:Post[]}){
  if(!Array.isArray(payload?.data))throw Error('Formato inesperado')
  return payload.data.filter(p=>!p.draft).flatMap(p=>{
    const providers=p.providers.filter(n=>n.status==='PENDING'&&['facebook','instagram','tiktok'].includes(n.network))
    if(!providers.length)return []
    let when=p.publicationDate.dateTime
    if(!/(?:Z|[+-]\d\d:\d\d)$/.test(when)){
      if(p.publicationDate.timezone!=='America/Sao_Paulo')throw Error('Fuso não suportado')
      when+='-03:00'
    }
    if(!Number.isFinite(Date.parse(when))||!/^\d+$/.test(String(p.id)))throw Error('Registro inválido')
    return providers.map(n=>({network:n.network,id:String(p.id),title:String(p.text||'Publicação').slice(0,95),when}))
  })
}
export function cleanCopy(payload:{status:string,output:{type:string,content:{type:string,text:string}[]}[]}){
  if(payload.status!=='completed')throw Error('Incompleto')
  const body=payload.output.filter(o=>o.type==='message').flatMap(o=>o.content).filter(c=>c.type==='output_text').map(c=>c.text).join('').trim()
  if(!body||body.length>1800||/https?:|www\.|garantid[oa]|seu amor voltar[áa]|resultado certo|100%/i.test(body))throw Error('Revisar')
  return body
}
export function makePrompt(input:Record<string,unknown>){
  const {theme,network,goal,slug}=input
  if(!['area_love','area_career','area_spiritual'].includes(String(theme))||
    !['facebook','instagram','tiktok'].includes(String(network))||
    !['Atrair','Conversar','Ensinar','Agendar'].includes(String(goal))||
    typeof slug!=='string'||!/^[a-z0-9-]{2,55}$/.test(slug))throw Error('Pauta inválida')
  return JSON.stringify({theme:String(theme),network:String(network),goal:String(goal),slug})
}
