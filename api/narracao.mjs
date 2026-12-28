// The synthesizer runs on the server. No recording or paid speech service is used.
import {createRequire} from 'node:module'
import {createClient} from '@supabase/supabase-js'
const load=createRequire(import.meta.url)
let synth
export function speak(text){
  if(typeof text!=='string'||!text.trim()||text.length>320||/https?:|www\.|@|[<>\x00-\x08]|\d{8,}/i.test(text))throw Error('invalid')
  if(!synth){
    const engine=load('mespeak')
    engine.loadConfig(load('mespeak/src/mespeak_config.json'))
    engine.loadVoice(load('mespeak/voices/pt.json'))
    synth=engine
  }
  const wav=Buffer.from(synth.speak(text.normalize('NFC'),{speed:163,pitch:42,amplitude:95,rawdata:'buffer'}))
  if(wav.length<1000||wav.toString('ascii',0,4)!=='RIFF')throw Error('audio')
  if(wav.length>29*44100+44)throw Error('duration')
  return wav
}
export function allowedVoice(userId,settings){
  try{
    const voices=JSON.parse(settings||'{}')
    const id=voices?.[userId]
    return typeof id==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(id)?id:null
  }catch{return null}
}
export function longSpeech(text){
  const pieces=[]
  while(text.length>230){
    const at=text.lastIndexOf(' ',230)
    if(at<1)throw Error('invalid')
    pieces.push(text.slice(0,at));text=text.slice(at+1)
  }
  pieces.push(text)
  const parts=pieces.filter(x=>x.trim()).map(speak)
  if(!parts.length)throw Error('invalid')
  const wav=Buffer.concat([parts[0],...parts.slice(1).map(x=>x.subarray(44))])
  if(wav.length>90*44100+44)throw Error('duration')
  wav.writeUInt32LE(wav.length-8,4);wav.writeUInt32LE(wav.length-44,40)
  return wav
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST')return res.status(405).end()
  const token=req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  if(!token)return res.status(401).end()
  try{
    const db=createClient(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_ANON_KEY,{
      auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:'Bearer '+token}}})
    const {data:{user}}=await db.auth.getUser(token)
    if(!user)return res.status(401).end()
    const {data}=await db.from('profiles').select('id').eq('id',user.id).eq('active',true).in('role',['admin','tarologist']).maybeSingle()
    if(!data)return res.status(403).end()
    const voice=allowedVoice(user.id,process.env.STUDIO_VOICES)
    const connected=!!(voice&&process.env.ELEVENLABS_API_KEY)
    if(req.body?.operation==='status')return res.status(200).json({connected})
    const text=req.body?.text
    const custom=req.body?.operation==='personal'
    if(custom&&!connected)return res.status(409).end()
    if(typeof text!=='string'||!text.trim()||text.length>950||/https?:|www\.|@|[<>\x00-\x08]|\d{8,}/i.test(text))return res.status(400).end()
    const {data:meter,error}=await db.rpc('studio_meter',{resource:'voice'})
    if(error)return res.status(503).end()
    if(!meter?.allowed)return res.status(429).end()
    if(custom){
      const audio=await fetch('https://api.elevenlabs.io/v1/text-to-speech/'+voice+'?output_format=mp3_44100_128',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(22000),
        headers:{'xi-api-key':process.env.ELEVENLABS_API_KEY,'Content-Type':'application/json',Accept:'audio/mpeg'},
        body:JSON.stringify({text,model_id:'eleven_multilingual_v2',language_code:'pt'})
      })
      if(!audio.ok||!audio.headers.get('content-type')?.startsWith('audio/'))return res.status(502).end()
      res.setHeader('Content-Type','audio/mpeg')
      return res.status(200).end(Buffer.from(await audio.arrayBuffer()))
    }
    const wav=longSpeech(text)
    res.setHeader('Content-Type','audio/wav')
    return res.status(200).end(wav)
  }catch(e){
    return res.status(e.message==='duration'?422:e.message==='invalid'?400:503).end()
  }
}
