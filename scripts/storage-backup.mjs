import {createClient} from '@supabase/supabase-js'
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto'
import {readFile,writeFile,mkdir,stat,rename} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import {homedir} from 'node:os'
const root=join(homedir(),'Library','Application Support','TaroLeituras')
const url='https://ziuhdmelctbausanmrjl.supabase.co'
const magic=Buffer.from('TARO-STORAGE-V1\n')
const hash=b=>createHash('sha256').update(b).digest('hex')
const maxTotal=100*1024*1024
const safe=s=>typeof s==='string'&&s.length>0&&s.length<=1024&&!s.includes('\\')&&!s.includes('\0')&&s.split('/').every(x=>x!==''&&x!=='.'&&x!=='..')
const buckets=['cards','post-media','session-chat-private','session-photos']
const keyFile=join(root,'backup-key.bin')
async function key(create=false){
 await mkdir(root,{recursive:true,mode:0o700})
 if(create)try{await writeFile(keyFile,randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
 const info=await stat(keyFile)
 if((info.mode&0o077)!==0||!info.isFile())throw Error('Permissoes inadequadas na chave local')
 const k=await readFile(keyFile);if(k.length!==32)throw Error('Chave invalida')
 return k
}
export function seal(data,k){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',k,iv);cipher.setAAD(magic)
 const body=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(data))),cipher.final()])
 return Buffer.concat([magic,iv,cipher.getAuthTag(),body])
}
export function openBackup(bytes,k){
 if(bytes.length<magic.length+28||!bytes.subarray(0,magic.length).equals(magic))throw Error('Formato invalido')
 const offset=magic.length,decipher=createDecipheriv('aes-256-gcm',k,bytes.subarray(offset,offset+12));decipher.setAAD(magic);decipher.setAuthTag(bytes.subarray(offset+12,offset+28))
 return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(offset+28)),decipher.final()]))
}
export function verifyManifest(data){
 if(data.version!==1||data.project!=='taro-leituras'||!Array.isArray(data.files)||!Array.isArray(data.buckets))throw Error('Manifesto invalido')
 if(!data.buckets.length||new Set(data.buckets).size!==data.buckets.length||data.buckets.some(x=>!buckets.includes(x)))throw Error('Buckets invalidos')
 if(data.scope==='complete'&&data.buckets.length!==buckets.length)throw Error('Backup completo incompleto')
 const seen=new Set();let total=0
 for(const file of data.files){
  if(!data.buckets.includes(file.bucket)||!safe(file.path))throw Error('Caminho invalido')
  const id=file.bucket+'/'+file.path;if(seen.has(id))throw Error('Objeto duplicado');seen.add(id)
  const b=Buffer.from(file.data,'base64');if(b.length!==file.bytes||hash(b)!==file.sha256)throw Error('Integridade invalida')
  total+=b.length;if(total>maxTotal)throw Error('Limite de tamanho excedido')
 }
 return {objects:data.files.length,bytes:total,scope:data.scope,buckets:data.buckets.length}
}
async function snapshot(client,bucket){
 const paths=[]
 async function list(prefix=''){
  for(let offset=0;;offset+=100){
   const {data,error}=await client.storage.from(bucket).list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}})
   if(error||!data)throw Error('Falha de listagem: '+bucket)
   for(const row of data){
    const path=prefix?prefix+'/'+row.name:row.name
    if(!safe(path))throw Error('Caminho invalido')
    if(row.id===null){await list(path);continue}
    paths.push({path,size:row.metadata?.size,updated:row.updated_at})
    if(paths.length>10000)throw Error('Limite de objetos excedido')
   }
   if(data.length<100)break
  }
 }
 await list();return paths.sort((a,b)=>a.path.localeCompare(b.path))
}
async function backup(scope){
 const full=scope==='complete',token=full?process.env.TARO_STORAGE_BACKUP_KEY:process.env.TARO_PUBLIC_KEY
 if(!token)throw Error('Credencial nao configurada para o escopo solicitado')
 const selected=full?buckets:buckets.slice(0,2)
 const client=createClient(url,token,{auth:{persistSession:false,autoRefreshToken:false}})
 const files=[];let total=0
 for(const bucket of selected){
  const paths=await snapshot(client,bucket)
  for(const row of paths){
   if(Number(row.size)>maxTotal-total)throw Error('Limite de tamanho excedido')
   const {data,error}=await client.storage.from(bucket).download(row.path)
   if(error||!data)throw Error('Falha de download: '+bucket)
   const b=Buffer.from(await data.arrayBuffer());total+=b.length
   if(total>maxTotal||Number.isFinite(Number(row.size))&&b.length!==Number(row.size))throw Error('Tamanho divergente')
   files.push({bucket,path:row.path,bytes:b.length,sha256:hash(b),contentType:data.type,data:b.toString('base64')})
  }
  if(JSON.stringify(paths)!==JSON.stringify(await snapshot(client,bucket)))throw Error('Storage mudou durante o backup; repita')
 }
 const payload={version:1,project:'taro-leituras',scope,buckets:selected,createdAt:new Date().toISOString(),files}
 const summary=verifyManifest(payload),k=await key(true),dir=join(root,'backups')
 await mkdir(dir,{recursive:true,mode:0o700})
 const target=join(dir,'storage-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+scope+'.taro-backup')
 await writeFile(target+'.partial',seal(payload,k),{mode:0o600,flag:'wx'})
 verifyManifest(openBackup(await readFile(target+'.partial'),k));await rename(target+'.partial',target)
 console.log(JSON.stringify({...summary,verified:true,archive:target}))
}
async function restoreLocal(archive,destination){
 const payload=openBackup(await readFile(resolve(archive)),await key())
 const summary=verifyManifest(payload)
 const dest=resolve(destination)
 // Never restore into an existing directory or a production bucket.
 await mkdir(dest,{mode:0o700})
 for(const file of payload.files){
  const path=join(dest,file.bucket,file.path)
  await mkdir(dirname(path),{recursive:true,mode:0o700})
  await writeFile(path,Buffer.from(file.data,'base64'),{flag:'wx',mode:0o600})
  if(hash(await readFile(path))!==file.sha256)throw Error('Restauracao divergente')
 }
 console.log(JSON.stringify({...summary,restored:true,verified:true}))
}
async function main(){
 const [command,arg,destination]=process.argv.slice(2)
 if(command==='restore-local'&&arg&&destination)return restoreLocal(arg,destination)
 if(command==='backup-public')return backup('public-only')
 if(command==='backup-complete')return backup('complete')
 if(command==='verify'&&arg){
  const data=openBackup(await readFile(resolve(arg)),await key());console.log(JSON.stringify({...verifyManifest(data),verified:true}));return
 }
 throw Error('Uso: backup-public | backup-complete | verify ARQUIVO | restore-local ARQUIVO DIRETORIO_NOVO')
}
if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname)main().catch(e=>{console.error(e.message);process.exitCode=1})
