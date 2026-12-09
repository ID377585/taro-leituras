import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlanPrice} from '../src/lib/planPrice.ts'
test('decimal price input preserves cents and rejects ambiguous values',()=>{
 for(const [value,cents] of [['120',12000],['120.01',12001],['120,01',12001],['120,1',12010],['1200,00',120000],['1,00',100],['999999,99',99999999]]) assert.equal(parsePlanPrice(value),cents,value)
 for(const value of ['','120,','120.','1.200,00','1e2','0.99','-1','120,001','1000000','NaN']) assert.equal(parsePlanPrice(value),null,value)
})
