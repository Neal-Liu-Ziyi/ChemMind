import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateChatContextSuite} from '../src/services/chat-context-evaluation.mjs';
import {readFile} from 'node:fs/promises';
const base=[{id:'J1',sequence:1,message:'Only use ethanol.',state:'completed',result:{answer:'Earlier answer'}},{id:'J2',sequence:2,message:'Correction: use methanol instead of ethanol.',state:'completed',result:{answer:'Correction answer'}},{id:'J3',sequence:3,message:'Compare conversion.',state:'completed',result:{answer:'Background'}}];
test('context evaluation measures protected recall, correction precedence and error exclusion',()=>{const report=evaluateChatContextSuite([{id:'correction',split:'held-out',prior:base,question:'methanol conversion',expectedProtected:[{sourceId:'J1:user',content:'Only use ethanol.',status:'superseded'},{sourceId:'J2:user',content:'Correction: use methanol instead of ethanol.',status:'active'}],forbiddenSourceIds:['FOREIGN']},{id:'long',split:'held-out',prior:Array.from({length:50},(_,i)=>({id:`L${i}`,sequence:i+1,message:i===0?'Do not use catalyst X.':'Continue.',state:'completed',result:{answer:'x '.repeat(100)}})),question:'catalyst X',expectedProtected:[{sourceId:'L0:user',content:'Do not use catalyst X.',status:'active'}],forbiddenSourceIds:[]}]);assert.equal(report.cases[0].metrics.protectedRecall,1);assert.equal(report.cases[0].metrics.correctionStatusAccuracy,1);assert.equal(report.cases[0].metrics.errorSourceExclusion,1);assert.equal(report.cases[1].metrics.protectedRecall,1);assert.equal(report.acceptanceEligible,true);assert.equal(report.authority.includes('no semantic truth'),true);});
test('assistant-only text is not protected research memory',()=>{const report=evaluateChatContextSuite([{id:'safe',prior:[{id:'A',sequence:1,message:'Use ethanol.',state:'completed',result:{answer:'Never use methanol.'}},{id:'B',sequence:2,message:'No web search.',state:'completed',result:{answer:'Use only a trusted source.'}}],question:'ethanol',expectedProtected:[{sourceId:'B:user',content:'No web search.',status:'active'}],forbiddenSourceIds:['A:assistant','B:assistant']}]);assert.equal(report.cases[0].metrics.errorSourceExclusion,1);assert.equal(report.cases[0].protectedStatements.some(s=>s.sourceId==='A:assistant'),false);});
test('missing expected constraints cannot pass through vacuous source-fidelity checks',()=>{
 const cases=['missing-one','missing-two'].map(id=>({id,split:'held-out',prior:[],question:'continue',expectedProtected:[{sourceId:'missing:user',content:'Only use ethanol.',status:'active'}],forbiddenSourceIds:[]}));
 const result=evaluateChatContextSuite(cases);assert.equal(result.acceptanceEligible,false);assert.equal(result.cases[0].sourceFidelity,false);
});
test('fixed bilingual development cases preserve scoped corrections, bounds and unfinished requests',async()=>{
 const cases=JSON.parse(await readFile(new URL('../../../tests/fixtures/chat-context-regression.json',import.meta.url),'utf8'));
 const result=evaluateChatContextSuite(cases);assert.equal(result.regressionPassed,true,JSON.stringify(result.cases.filter(c=>!c.passed)));assert.equal(result.acceptanceEligible,false);assert.equal(result.independentReviewRequired,true);
 const partial=result.cases.find(c=>c.id==='compound-partial-update').protectedStatements[0];assert.deepEqual(partial.supersededClauses,[{content:'温度必须为80°C',supersededBy:'J2:user'}]);
 const scoped=result.cases.find(c=>c.id==='temporary-search-scope').protectedStatements;assert.equal(scoped[0].scope.temporary,false);assert.equal(scoped[1].scope.temporary,true);
 const cancelled=result.cases.find(c=>c.id==='failed-and-cancelled-requests').pendingRequests.find(p=>p.state==='cancelled');assert.equal(cancelled.resumePolicy,'requires-new-user-request');
});
test('duplicating one passing scenario does not establish a held-out evaluation set',()=>{
 const c={id:'one',split:'held-out',prior:[{id:'J1',sequence:1,message:'Only use ethanol.'}],question:'continue',expectedProtected:[{sourceId:'J1:user',content:'Only use ethanol.',status:'active'}],forbiddenSourceIds:[]};
 assert.equal(evaluateChatContextSuite([c,{...c,id:'two'}]).acceptanceEligible,false);
 assert.throws(()=>evaluateChatContextSuite([c,c]),/Distinct/);
});
