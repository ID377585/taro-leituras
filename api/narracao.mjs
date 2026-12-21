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
    const wav=speak(req.body?.text)
    res.setHeader('Content-Type','audio/wav')
    return res.status(200).end(wav)
  }catch(e){
    return res.status(e.message==='duration'?422:e.message==='invalid'?400:503).end()
  }
}
