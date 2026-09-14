import test from 'node:test';
import assert from 'node:assert/strict';
import {descriptiveNumericStatistics} from '../src/services/descriptive-statistics.mjs';
test('replicate spread is stable after large translations of exact observations',()=>{
 for(const offset of [0,1e6,1e12,1e16,-1e16]){
  const pair=descriptiveNumericStatistics([offset,offset+2]);assert.ok(Math.abs(pair.sampleSd-Math.SQRT2)<1e-14,`${offset}: ${pair.sampleSd}`);
  const triple=descriptiveNumericStatistics([offset,offset+2,offset+4]);assert.equal(triple.mean,offset+2);assert.equal(triple.sampleSd,2);assert.equal(triple.spreadOverflow,false);
  assert.deepEqual(descriptiveNumericStatistics([offset+4,offset+2,offset]),triple);
 }
});
test('empty and singleton samples stay distinct from measured zero and finite extreme spreads',()=>{
 assert.deepEqual(descriptiveNumericStatistics([]),{mean:null,sampleSd:null,spreadOverflow:false});assert.deepEqual(descriptiveNumericStatistics([0]),{mean:0,sampleSd:null,spreadOverflow:false});assert.deepEqual(descriptiveNumericStatistics([0,0]),{mean:0,sampleSd:0,spreadOverflow:false});
 const extreme=descriptiveNumericStatistics([-Number.MAX_VALUE,Number.MAX_VALUE]);assert.equal(extreme.mean,0);assert.equal(extreme.sampleSd,null);assert.equal(extreme.spreadOverflow,true);
 const small=descriptiveNumericStatistics([1e-300,3e-300]);assert.ok(Math.abs(small.sampleSd/(Math.SQRT2*1e-300)-1)<1e-14);
 assert.equal(descriptiveNumericStatistics([1e16,1,-1e16]).mean,1/3);assert.equal(descriptiveNumericStatistics([Number.MIN_VALUE,Number.MIN_VALUE]).mean,Number.MIN_VALUE);assert.equal(descriptiveNumericStatistics([Number.MIN_VALUE,Number.MIN_VALUE,0]).mean,Number.MIN_VALUE);
});
