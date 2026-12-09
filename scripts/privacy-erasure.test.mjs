import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
test('reading erasure validates owner-specific object paths and only deletes through Storage API',async()=>{
 const source=readFileSync('supabase/functions/privacy-erase-reading/index.ts','utf8')
 const fn=source.slice(source.indexOf('export const validFile'),source.indexOf('Deno.serve'))
 const js=ts.transpileModule(fn,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
 const {validFile}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
 assert.equal(validFile('session-chat-private','room/file.bin','room','owner'),true)
 assert.equal(validFile('session-photos','owner/room/photo.webp','room','owner'),true)
 for(const [bucket,path] of [['session-chat-private','another/file.bin'],['session-photos','other/room/photo.webp'],['session-chat-private','room/../file.bin'],['cards','room/file.bin']])assert.equal(validFile(bucket,path,'room','owner'),false)
 assert.ok(source.indexOf('privacy_prepare_reading_erasure')<source.indexOf('.remove(paths'))
 assert.ok(source.indexOf('.remove(paths')<source.indexOf('privacy_finish_reading_erasure'))
 const page=readFileSync('src/pages/HistoryPage.tsx','utf8')
 assert.match(page,/invoke\('privacy-erase-reading'/)
 assert.doesNotMatch(page,/from\('sessions'\)\.delete/)
})
