export type Account={brand:string,mc_user:string,fb:string,ig:string,tt:string}
export function matchBrand(result:any,a:Account){
  const rows=Array.isArray(result)?result:result?.data
  const row=rows?.find((r:any)=>String(r.id)===a.brand)
  const n=row?.networksData??row
  if(!row||String(n.facebookData)!==a.fb||n.instagramData!==a.ig||n.tiktokData!==a.tt||
    (row.timezone&&row.timezone!=='America/Sao_Paulo'))throw Error('identity')
}
export function matchPage(page:any,a:Account){
  const ig=page.instagram_business_account
  if(String(page.id)!==a.fb||ig?.username!==a.ig||!/^\d+$/.test(ig.id))throw Error('identity')
  return String(ig.id)
}
export function tiktok(day:string,title:string,caption:string,url:string){
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||!title.trim()||title.length>90||!caption.trim()||caption.length>2000||
     /https?:|www\.|cura garantida|resultado garantido|seu amor voltar[áa]/i.test(title+' '+caption))throw Error('invalid')
  const dateTime=day+'T12:00:00'
  const ms=Date.parse(dateTime+'-03:00')
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day||ms<Date.now()+600000||ms>Date.now()+30*86400000)throw Error('date')
  return {publicationDate:{dateTime,timezone:'America/Sao_Paulo'},text:caption,media:[url],providers:[{network:'tiktok'}],
    autoPublish:true,draft:false,saveExternalMediaFiles:true,tiktokData:{title}}
}
export function confirmed(rows:any[],id:string,day:string){
  return /^\d+$/.test(id)&&rows.some(e=>e.id===id&&e.network==='tiktok'&&Date.parse(e.when)===Date.parse(day+'T12:00:00-03:00'))
}

type Delivery={id:string,network:string,when:string,state:'pending'|'published'|'failed'|'unknown'}
// A missing item may have been deleted or moved. It never proves delivery.
export function reconcile(previous:Delivery[],rows:any[],now:number):Delivery[]{
  const items=new Map<string,Delivery>()
  for(const old of previous){
    if(Date.parse(old.when)<now-7*86400000)continue
    const state=old.state==='published'||old.state==='failed'?old.state:'unknown'
    items.set(old.id+':'+old.network,{id:old.id,network:old.network,when:old.when,state})
  }
  for(const row of rows){
    if(row.draft||!/^\d+$/.test(String(row.id))||!row.publicationDate)continue
    let when=String(row.publicationDate.dateTime)
    if(!/(Z|[+-]\d\d:\d\d)$/.test(when)){
      if(row.publicationDate.timezone!=='America/Sao_Paulo')throw Error('timezone')
      when+='-03:00'
    }
    if(!Number.isFinite(Date.parse(when)))throw Error('date')
    for(const provider of row.providers||[]){
      const network=provider.network
      if(!['instagram','facebook','tiktok'].includes(network))continue
      const key=row.id+':'+network
      const state=provider.status==='PUBLISHED'?'published':
        ['ERROR','FAILED'].includes(provider.status)?'failed':
        provider.status==='PENDING'&&Date.parse(when)>now-900000?'pending':'unknown'
      items.set(key,{id:String(row.id),network,when,state})
    }
  }
  return [...items.values()].sort((a,b)=>Date.parse(a.when)-Date.parse(b.when))
}

export function registration(input:Record<string,unknown>){
  const field=(key:string)=>typeof input[key]==='string'?String(input[key]).trim():''
  const fb=field('fb'),ig=field('ig').replace(/^@/,'').toLowerCase()
  if(!/^\d{1,30}$/.test(fb)||!ins.test(ig)||!field('secret')||input.approved!==true)throw Error('identity')
  if(input.action==='meta')return {fb,ig,brand:'',mc_user:'',tt:''}
  const brand=field('brand'),mc_user=field('mc_user'),tt=field('tt').replace(/^@/,'').toLowerCase()
  if(input.action!=='connect'||!/^\d{1,20}$/.test(brand)||!/^\d{1,20}$/.test(mc_user)||!ins.test(tt))throw Error('identity')
  return {fb,ig,brand,mc_user,tt}
}
const ins=/^[a-z0-9_.]{1,30}$/
