export function campaignFields(query:string){
  const params=new URLSearchParams(query)
  const source=params.get('utm_source')||''
  const content=params.get('utm_content')||''
  if(!['facebook','instagram','tiktok'].includes(source)||params.get('utm_medium')!=='organic_social'||
     !/^[a-z0-9-]{1,85}-\d{4}-\d{2}-\d{2}$/.test(content))return {}
  return {marketing_source:source,marketing_content:content}
}
export function retainCampaign(search:string){
  try{
    if(new URLSearchParams(search).has('utm_source')){
      const valid=campaignFields(search)
      if(valid.marketing_source){
        const params=new URLSearchParams({utm_source:valid.marketing_source,utm_content:valid.marketing_content,utm_medium:'organic_social'})
        sessionStorage.setItem('taro:utm',params.toString())
      }else clearCampaign()
    }
  }catch{ /* Attribution is optional. */ }
}
export function bookingFields(){
  try{return campaignFields(sessionStorage.getItem('taro:utm')||'')}catch{return {}}
}
export function clearCampaign(){
  try{sessionStorage.removeItem('taro:utm')}catch{ /* optional */ }
}
