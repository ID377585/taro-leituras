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
