import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const GRAPH = 'https://graph.facebook.com/v21.0'

type Post = {
  created_by: string
  scheduled_at: string
  id: string
  caption: string
  media_path: string
  media_type: 'image' | 'video' | 'none'
  networks: string[]
  results: Record<string, unknown>
}

async function publishFacebook(post: Post, mediaUrl: string, pageId: string, token: string) {
  let url = ''
  const body = new URLSearchParams()
  body.set('access_token', token)
  if (post.media_type === 'image' && mediaUrl) {
    url = `${GRAPH}/${pageId}/photos`
    body.set('url', mediaUrl)
    body.set('caption', post.caption)
  } else if (post.media_type === 'video' && mediaUrl) {
    url = `${GRAPH}/${pageId}/videos`
    body.set('file_url', mediaUrl)
    body.set('description', post.caption)
  } else {
    url = `${GRAPH}/${pageId}/feed`
    body.set('message', post.caption)
  }
  const res = await fetch(url, { method: 'POST', body })
  const data = await res.json()
  if (!res.ok) throw new Error(data?.error?.message ?? `FB ${res.status}`)
  if (!data.id && !data.post_id) throw Error('Sem confirmação')
  return data.id ?? data.post_id
}

async function publishInstagram(post: Post, mediaUrl: string, igUserId: string, token: string) {
  if (!mediaUrl) throw new Error('Instagram exige imagem ou vídeo')
  const createBody = new URLSearchParams()
  createBody.set('access_token', token)
  createBody.set('caption', post.caption)
  if (post.media_type === 'video') {
    createBody.set('media_type', 'REELS')
    createBody.set('video_url', mediaUrl)
  } else {
    createBody.set('image_url', mediaUrl)
  }
  const createRes = await fetch(`${GRAPH}/${igUserId}/media`, { method: 'POST', body: createBody })
  const created = await createRes.json()
  if (!createRes.ok) throw new Error(created?.error?.message ?? `IG create ${createRes.status}`)
  const creationId = created.id
  if (!creationId) throw Error('Sem confirmação')

  // vídeo precisa processar antes de publicar
  if (post.media_type === 'video') {
    let finished = false
    for (let i = 0; i < 20; i += 1) {
      const st = await fetch(`${GRAPH}/${creationId}?fields=status_code&access_token=${token}`)
      const stData = await st.json()
      if (stData.status_code === 'FINISHED') { finished=true; break }
      if (stData.status_code === 'ERROR') throw new Error('IG: erro ao processar o vídeo')
      await new Promise(r => setTimeout(r, 6000))
    }
    if (!finished) throw Error('Vídeo ainda em processamento')
  }

  const pubBody = new URLSearchParams()
  pubBody.set('access_token', token)
  pubBody.set('creation_id', creationId)
  const pubRes = await fetch(`${GRAPH}/${igUserId}/media_publish`, { method: 'POST', body: pubBody })
  const pub = await pubRes.json()
  if (!pubRes.ok) throw new Error(pub?.error?.message ?? `IG publish ${pubRes.status}`)
  if (!pub.id) throw Error('Sem confirmação')
  return pub.id
}


import {claim, dispatch} from './queue.ts'

Deno.serve(async (req: Request) => {
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  const json=(body:unknown,status=200)=>Response.json(body,{status,headers:cors})
  if(req.method!=='POST')return json({error:'Método inválido'},405)
  try {
    const url=Deno.env.get('SUPABASE_URL')!
    const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const now=new Date().toISOString()
    const {data:due,error}=await admin.from('scheduled_posts').select('id,scheduled_at,created_by')
      .eq('status','scheduled').lte('scheduled_at',now).order('scheduled_at').limit(5)
    if(error)throw error
    let processed=0
    for(const row of due??[]){
      const post=await claim(admin,row) as Post|null
      if(!post)continue
      const media=post.media_path?url+'/storage/v1/object/public/post-media/'+post.media_path:''
      const [account,settings]=await Promise.all([
        admin.from('profiles').select('id').eq('id',post.created_by).eq('active',true).in('role',['tarologist','admin']).maybeSingle(),
        admin.from('integration_settings').select('value').eq('key','meta:'+post.created_by).maybeSingle()
      ])
      const config=account.data && settings.data?.value
      const outcome=await dispatch(post,config,async (network,meta)=>{
        if(network==='facebook')return publishFacebook(post,media,meta.page_id,meta.page_token)
        return publishInstagram(post,media,meta.ig_user_id,meta.page_token)
      },async results=>{
        const {error}=await admin.from('scheduled_posts').update({results}).eq('id',post.id).eq('status','publishing').select('id').single()
        if(error)throw error
      })
      const saved=await admin.from('scheduled_posts').update(outcome).eq('id',post.id).eq('status','publishing').select('id').single()
      if(saved.error)throw saved.error
      processed++
    }
    return json({processed})
  }catch{return json({error:'Falha na fila. Confira o estado dos envios antes de repetir.'},500)}
})
