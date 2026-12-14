import test from 'node:test'
import assert from 'node:assert/strict'
import {presence,sensorLabel} from '../src/lib/nfcPresence.ts'
const now=Date.parse('2026-12-14T00:00:00Z')
const ago=ms=>new Date(now-ms).toISOString()
test('fast heartbeat boundaries',()=>{
 for(const [ms,state] of [[0,'online'],[14999,'online'],[15000,'unstable'],[24999,'unstable'],[25000,'offline']])assert.equal(presence(ago(ms),'V0.3.6',now),state)
})
test('legacy and invalid timestamps',()=>{
 assert.equal(presence(ago(60000),'V0.3.5',now),'online')
 assert.equal(presence(ago(120000),'V0.3.5',now),'offline')
 assert.equal(presence(null,'V0.3.6',now),'offline')
})
test('sensor status distinct from connectivity',()=>{
 assert.equal(sensorLabel('online',false,ago(0),now),'Não reconhecido')
 assert.equal(sensorLabel('online',true,ago(0),now),'Reconhecido')
 assert.equal(sensorLabel('online',true,ago(25000),now),'Não informado')
 assert.equal(sensorLabel('offline',true,ago(0),now),'Sem comunicação')
})
