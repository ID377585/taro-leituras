type Meta={page_id:string,ig_user_id:string,page_token:string}
type Row={id:string,created_by:string,scheduled_at:string}

// A second invocation cannot claim a row that is already publishing.
export async function claim(db:any,row:Row){
  const {data,error}=await db.from('scheduled_posts').update({status:'publishing'})
    .eq('id',row.id).eq('created_by',row.created_by).eq('scheduled_at',row.scheduled_at)
    .eq('status','scheduled').select('*').maybeSingle()
  if(error)throw error
  return data
}

export async function dispatch(post:{networks:string[],results:Record<string,unknown>|null},meta:Meta|null,
  send:(net:string,m:Meta)=>Promise<string>,checkpoint:(results:Record<string,string>)=>Promise<void>){
  const results:Record<string,string>={}
  let sent=0
  const targets=[...new Set(post.networks)]
  for(const n of targets){
    if(!['facebook','instagram','tiktok'].includes(n)) continue
    if(n==='tiktok'){results[n]='lembrete';continue}
    const prior=post.results?.[n]
    if(typeof prior==='string'&&/^ok:\d+(_\d+)?$/.test(prior)){results[n]=prior;sent++;continue}
    if(!meta?.page_token||!(n==='instagram'?meta.ig_user_id:meta.page_id)){
      results[n]='erro: integração ausente ou inativa neste perfil'
      continue
    }
    try{
      const id=await send(n,meta)
      if(!id)throw Error()
      results[n]='ok:'+id
      sent++
    }catch{
      results[n]='erro: envio sem confirmação. Confira a rede antes de tentar novamente.'
    }
    await checkpoint({...post.results,...results} as Record<string,string>)
  }
  const status=sent&&sent===targets.length?'published':sent?'partial':targets.length===1&&targets[0]==='tiktok'?'draft':'failed'
  return {status,results}
}
