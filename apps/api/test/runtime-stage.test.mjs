import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRuntimeStages} from '../src/services/runtime-stage-policy.mjs';
const now=Date.parse('2026-09-13T00:00:00Z');
const document={id:'D',lifecycle_status:'active',completed_extraction_id:'E',extraction_state:'completed',set_id:'S',card_set_id:'S',card_updated_at:null};
test('an empty corpus is not labelled completed and a stale card cannot count as current',()=>{
 const empty=buildRuntimeStages([],[],{now});for(const key of ['import','parsing','chunking','knowledgeCards'])assert.equal(empty.stages[key].status,'empty');
 const stale=buildRuntimeStages([{...document,card_set_id:'OLD'}],[],{now});assert.equal(stale.stages.knowledgeCards.ready,0);assert.equal(stale.stages.knowledgeCards.status,'pending');
 const legacy=buildRuntimeStages([document],[],{now});assert.equal(legacy.stages.knowledgeCards.ready,1);assert.equal(legacy.stages.knowledgeCards.updatedAt,null);assert.equal(legacy.stages.knowledgeCards.timingComplete,false);
});
test('reparsing and expired leases preserve usable versions without reporting active execution forever',()=>{
 const running=buildRuntimeStages([{...document,extraction_state:'running',extraction_lease_until:new Date(now+1000)}],[],{now});assert.equal(running.stages.parsing.status,'running');assert.equal(running.stages.parsing.ready,1);
 const expired=buildRuntimeStages([{...document,extraction_state:'running',extraction_lease_until:new Date(now-1000)}],[{id:'A',kind:'source-action',state:'running',lease_until:new Date(now-1000),source_units:2,source_tokens:120}],{now});assert.equal(expired.stages.parsing.status,'recovering');assert.equal(expired.stages.currentReading.status,'recovering');assert.equal(expired.stages.currentReading.tasks[0].elapsedMs,null);
});
test('parallel tasks retain known subtotals while unknown source counts are never imputed as zero',()=>{
 const r=buildRuntimeStages([document],[{id:'A',state:'running',source_units:3,source_tokens:90,channels:['keyword'],started_at:new Date(now-2000)},{id:'B',state:'queued',source_units:null,source_tokens:null,channels:[]}],{now}).stages.currentReading;
 assert.equal(r.status,'running');assert.equal(r.activeTasks,2);assert.equal(r.sourceUnits,null);assert.equal(r.tokens,null);assert.equal(r.knownSourceUnits,3);assert.deepEqual(r.channels,['keyword']);assert.equal(r.tasks[0].elapsedMs,2000);
 const paused=buildRuntimeStages([],[{id:'A',state:'awaiting-budget',source_units:3,source_tokens:90}],{now}).stages.currentReading;assert.equal(paused.status,'awaiting-budget');assert.equal(paused.tokens,90);
 const done=buildRuntimeStages([],[{id:'A',state:'completed',source_units:3,source_tokens:90}],{now}).stages.currentReading;assert.equal(done.status,'not-running');assert.equal(done.activeTasks,0);
});
