// Disposable local QA only. Use public anon key of the local Supabase stack.
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:56431'
const env=readFileSync('/tmp/taro-nfc-history.private.env','utf8')
const key=env.match(/^ANON_KEY="?([^"\r\n]+)"?$/m)?.[1]
assert(key,'Local public anon key required')
const db='supabase_db_taro-nfc-history-local'
const sql=(q)=>execFileSync('docker',['exec',db,'psql','-U','postgres','-At','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim()
async function makeUser(role){
  const client=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}})
  const email='qa-'+randomUUID()+'@example.com'
  const password=randomUUID()+'Aa!9'
  const signup=await client.auth.signUp({email,password})
  if(signup.error)throw new Error('Local signup: '+signup.error.message)
  assert(/^[0-9a-f-]{36}$/.test(signup.data.user.id))
  sql("update public.profiles set role='"+role+"' where id='"+signup.data.user.id+"'")
  const login=await client.auth.signInWithPassword({email,password})
  if(login.error)throw new Error('Local login: '+login.error.message)
  return {client,email}
}
const admin=await makeUser('admin')
const owner=await makeUser('tarologist')
const other=await makeUser('tarologist')
async function kit(user,body,expected=200){
  const {data,error}=await user.client.functions.invoke('nfc-kit',{body})
  const status=error?.context?.status??(body.action==='create_kit'?201:200)
  console.log(body.action,status,status===expected?'PASS':'FAIL')
  assert.equal(status,expected)
  return data
}
await kit(other,{action:'create_kit',label:'QA',deck_name:'QA',card_total:1},403)
const made=await kit(admin,{action:'create_kit',label:'QA local kit',deck_name:'QA',card_total:1,intended_email:owner.email},201)
const id=made.kit.id
await kit(admin,{action:'verify_kit',kit_id:id},409)
let card=sql('select id from public.cards limit 1')
if(!card){sql("insert into public.cards(id,slug,name,arcana) values(0,'qa-fixture','QA','maior')");card='0'}
await kit(admin,{action:'bind_card',kit_id:id,uid_hex:'B1B2B3B4',card_id:Number(card)})
await kit(admin,{action:'verify_kit',kit_id:id})
await kit(admin,{action:'mark_shipped',kit_id:id})
await kit(other,{action:'activate',activation_code:made.activation_code_once},403)
await kit(owner,{action:'activate',activation_code:made.activation_code_once})
await kit(owner,{action:'activate',activation_code:made.activation_code_once},409)
assert((await kit(owner,{action:'list'})).kits.some(k=>k.id===id))
assert(!(await kit(other,{action:'list'})).kits.some(k=>k.id===id))
console.log('PASS authenticated kit lifecycle and isolation')
const bucket=other.client.storage.from('nfc-firmware-private')
const known='30000000-0000-4000-8000-000000000001/431.bin'
const attempted='30000000-0000-4000-8000-000000000001/unauthorized-qa.bin'
assert((await bucket.download(known)).error,'direct firmware read must fail')
assert((await bucket.upload(attempted,new Uint8Array([1,2,3]))).error,'direct firmware write must fail')
await bucket.remove([known])
assert.equal(sql("select count(*) from storage.objects where bucket_id='nfc-firmware-private' and name='"+known+"'"),'1')
console.log('PASS Storage API: authenticated direct read, upload and deletion blocked')
