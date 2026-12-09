import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {seal,openBackup,verifyManifest} from './storage-backup.mjs'
test('encrypted backup restores byte-identical objects and rejects tampering or unsafe paths',()=>{
 const key=randomBytes(32),data=Buffer.from('synthetic storage object'),file={bucket:'cards',path:'qa/sample.bin',bytes:data.length,sha256:createHash('sha256').update(data).digest('hex'),data:data.toString('base64')}
 const payload={version:1,project:'taro-leituras',scope:'public-only',buckets:['cards','post-media'],files:[file]}
 const archive=seal(payload,key)
 assert.deepEqual(openBackup(archive,key),payload)
 assert.equal(verifyManifest(openBackup(archive,key)).objects,1)
 assert.throws(()=>openBackup(archive,randomBytes(32)))
 archive[archive.length-1]^=1
 assert.throws(()=>openBackup(archive,key))
 assert.throws(()=>verifyManifest({...payload,files:[{...file,path:'../private'}]}))
 assert.throws(()=>verifyManifest({...payload,scope:'complete'}))
})
