import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProjectResultReferences} from '../src/services/project-result-references.mjs';
import {selectProjectResultEvidence,projectResultSource} from '../src/services/project-result-sources.mjs';
const record=(id,sample,version=1)=>({id,projectId:'P',experimentId:`EXP-${id}`,evidenceId:`E-${id}-${version}`,currentVersion:version,recordedAt:'2026-09-01T00:00:00Z',provenance:{recordContract:'measurement-result-v1',measurementInput:{sampleId:sample,recordingMode:'historical-replay',observedAt:'2026-09-01T00:00:00Z',conditionsMode:'as-approved',summary:'Fixture result'},measurementAnalysis:{checks:[{metricName:'signal',rawValue:version,normalizedValue:version,rawUnit:'a.u.',normalizedUnit:'a.u.',usable:true}],requiresReconciliation:false}}});
const first=record('RES-old','S9'),second=record('RES-second','S8'),other=record('RES-unrelated','S1');
const source=(id,r)=>({...projectResultSource('P',r),id});
const previous={id:'CHAT-prior',projectId:'P',sessionId:'SESSION',sequence:1,state:'completed',result:{answer:'First [S2], then a paper [S3], then [S1].',citations:[source('S1',first),source('S2',second),{id:'S3',kind:'full-text',documentId:'DOC-1',title:'Fixture paper'}]}};
const job=message=>({projectId:'P',sessionId:'SESSION',sequence:2,message});
test('prior labels resolve within the same session and ordinals follow answer order among results',()=>{
 for(const [message,ids] of [['解释刚才的 S1',['RES-old']],['Explain S1 from the previous answer',['RES-old']],['解释先前 S1',['RES-old']],['解释 [S2]',['RES-second']],['解释第一条结果',['RES-second']],['解释第二条结果',['RES-old']],['Explain the second result',['RES-old']],['解释最后一条结果',['RES-old']],['解释刚才的结果',['RES-second','RES-old']]]){
  const resolution=resolveProjectResultReferences(job(message),[previous]);assert.deepEqual(resolution.references.map(r=>r.resultId),ids,message);assert.deepEqual(resolution.unresolved,[]);
 }
 for(const alien of [{...previous,projectId:'OTHER'},{...previous,sessionId:'OTHER'},{...previous,sequence:3},{...previous,state:'failed'}])assert.equal(resolveProjectResultReferences(job('解释[S1]'),[alien]).references.length,0);
 assert.equal(resolveProjectResultReferences({...job('解释[S1]'),sessionId:undefined},[{...previous,sessionId:undefined}]).references.length,0);
 const reordered={...previous,result:{...previous.result,answer:'[S99] then [S1].'}};assert.equal(resolveProjectResultReferences(job('解释第一条结果'),[reordered]).unresolved[0].reason,'previous-result-order-unavailable');
 assert.equal(resolveProjectResultReferences(job('解释这条结果'),[previous]).unresolved[0].reason,'previous-result-not-unique');
});
test('a nearer paper citation does not bind an older result with the same label',()=>{
 const paper={...previous,id:'CHAT-paper',sequence:2,result:{answer:'Paper [S1].',citations:[{id:'S1',kind:'full-text',documentId:'DOC-1',title:'Paper'}]}};
 const resolution=resolveProjectResultReferences({...job('解释[S1]'),sequence:3},[previous,paper]);assert.equal(resolution.sourceJobId,'CHAT-paper');assert.equal(resolution.references.length,0);assert.equal(resolution.nonResultReferences[0].kind,'full-text');
});
test('sample labels and code do not turn into previous-answer citations',async()=>{
 for(const message of ['分析样品 S1','分析样品[S1]','Explain `S1`','Explain `[S1]`'])assert.equal(resolveProjectResultReferences(job(message),[previous]).active,false,message);
 for(const message of ['分析R1的第一条结果','Explain the first result of group R1'])assert.equal(resolveProjectResultReferences(job(message),[previous]).active,false,'A group-qualified result is not the first result of the previous answer');
 const resolution=resolveProjectResultReferences(job('分析样品[S1]'),[previous]);const chosen=await selectProjectResultEvidence('P',[first,other],'分析样品[S1]',{referenceResolution:resolution});assert.deepEqual(chosen.sources.map(s=>s.resultId),['RES-unrelated']);
 const unknown=await selectProjectResultEvidence('P',[first,other],'分析样品[CTRL-X]',{referenceResolution:resolveProjectResultReferences(job('分析样品[CTRL-X]'),[previous])});assert.equal(unknown.sources.length,0);assert.equal(unknown.coverage.scope.missingReferences[0].value,'CTRL-X');
});
test('current versions are explicitly distinguished from prior cited versions without supplying fabricated historical values',async()=>{
 const resolution=resolveProjectResultReferences(job('解释刚才 S1'),[previous]),changed=record('RES-old','S9',2);
 const chosen=await selectProjectResultEvidence('P',[changed,other],'解释刚才 S1',{referenceResolution:resolution});assert.deepEqual(chosen.sources.map(s=>s.resultId),['RES-old']);
 const ref=chosen.coverage.previousReferences.references[0];assert.equal(ref.referencedVersion,1);assert.equal(ref.currentVersion,2);assert.equal(ref.changed,true);assert.equal(ref.included,true);assert.equal(JSON.parse(chosen.sources[0].text).checks[0].rawValue,2);assert.equal(ref.text,undefined);
 const missing=await selectProjectResultEvidence('P',[other],'解释刚才 S1',{referenceResolution:resolution});assert.equal(missing.sources.length,0);assert.equal(missing.coverage.previousReferences.references[0].currentVersion,null);
});
test('missing and non-result references never fall back to unrelated latest measurements; mixed explicit samples remain available',async()=>{
 for(const message of ['解释[S99]','解释这条结果','解释[S3]']){const r=resolveProjectResultReferences(job(message),[previous]),chosen=await selectProjectResultEvidence('P',[first,second,other],message,{referenceResolution:r});assert.equal(chosen.sources.length,0,message);}
 const message='比较刚才 S1 与样品 S1',r=resolveProjectResultReferences(job(message),[previous]),chosen=await selectProjectResultEvidence('P',[first,other],message,{referenceResolution:r});assert.deepEqual(chosen.sources.map(s=>s.resultId).sort(),['RES-old','RES-unrelated']);
 const excluded=resolveProjectResultReferences(job('排除[S1]，分析其他结果'),[previous]);assert.equal(excluded.references[0].excluded,true);const remaining=await selectProjectResultEvidence('P',[first,other],'排除[S1]，分析其他结果',{referenceResolution:excluded});assert.deepEqual(remaining.sources.map(s=>s.resultId),['RES-unrelated']);
 assert.ok(resolveProjectResultReferences(job('排除[S1]和[S2]'),[previous]).references.every(r=>r.excluded));
 assert.equal(resolveProjectResultReferences(job('比较[S1]，不要[S1]'),[previous]).references[0].excluded,true);
 for(const message of ['解释[S1-S120]','解释[S3-S1]']){const r=resolveProjectResultReferences(job(message),[previous]);assert.equal(r.unresolved[0].reason,'unsupported-citation-range');assert.equal((await selectProjectResultEvidence('P',[first,other],message,{referenceResolution:r})).sources.length,0);}
});
