import test from 'node:test';
import assert from 'node:assert/strict';
import {paperQuestionMode,selectCardEvidence} from '../src/services/paper-query-policy.mjs';
import {runPaperCatalogQuery} from '../src/services/paper-catalog-query.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
const card={documentId:'D1',title:'Direct system paper',setId:'SET1',extractionId:'E1',excerpts:[{chunkId:'C1',text:'We studied benzoic acid with ethanol as a model reaction.',pages:[2],section:[]}]};
const job={id:'lookup',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇',language:'zh'};
test('specific queries, overview and deep analysis route separately; status stays outside lookup',()=>{
 assert.equal(paperQuestionMode(job.message),'lookup');assert.equal(paperQuestionMode('总结已有文献'),'overview');assert.equal(paperQuestionMode('深入分析催化剂失活证据'),'deep');assert.equal(paperQuestionMode('哪些论文已读'),'deep');
});
test('selected quote windows remain exact substrings and single-entity distractors are excluded',()=>{
 const text='Introduction.\n\nWe studied benzoic acid with ethanol.\n\nResults followed.';
 const result=selectCardEvidence([{...card,excerpts:[{...card.excerpts[0],text}]},{...card,documentId:'D2',excerpts:[{...card.excerpts[0],text:'Oleic acid with ethanol was studied.'}]}],['benzoic acid','ethanol']);
 assert.equal(result.sources.length,1);assert.ok(text.includes(result.sources[0].text));
});
test('lookup answers the question without re-running library batches and reuses cached confirmations',async()=>{
 const saved=[];let calls=0;
 const deps={getKnowledgeCards:async()=>({cards:[card],pending:[]}),readCardAssessments:async()=>saved,saveCardAssessment:async(set,resultHash,result)=>saved.push({chunk_set_id:set,result}),generate:async request=>{calls++;return {output:{matches:[{sourceId:'S1',status:'confirmed',origin:'this-study',relationStatus:'same-experiment',participants:[{entityId:'benzoic-acid',unitId:'C1',mention:'benzoic acid',role:'acid'},{entityId:'ethanol',unitId:'C1',mention:'ethanol',role:'alcohol'}],evidence:[{unitId:'C1',quote:card.excerpts[0].text}],explanation:'本文直接研究该反应物组合。'}]},usage:{input_tokens:100,output_tokens:100}};}};
 const first=await runPaperCatalogQuery(job,deps,null,createChatBudgetRuntime(job),'lookup');assert.match(first.answer,/Direct system paper/);assert.doesNotMatch(first.answer,/逐篇相关性|催化剂循环/);assert.equal(first.citations[0].pageNumber,2);assert.equal(calls,1);
 await runPaperCatalogQuery({...job,id:'again'},deps,null,createChatBudgetRuntime(job),'lookup');assert.equal(calls,1);
});
test('invented quotes cannot confirm a match or enter the confirmation cache',async()=>{
 const result=await runPaperCatalogQuery(job,{getKnowledgeCards:async()=>({cards:[card],pending:[]}),saveCardAssessment:async()=>assert.fail('bad quote cached'),generate:async r=>({output:r.outputSchema.name.includes('plan')?{terms:['benzoic acid','ethanol']}:{matches:[{sourceId:'S1',status:'confirmed',quote:'This quote is invented.',explanation:'match'}]},usage:{input_tokens:10,output_tokens:10}})},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(result.citations.length,0);assert.match(result.answer,/尚待核查/);assert.equal(result.partial,true);
});
