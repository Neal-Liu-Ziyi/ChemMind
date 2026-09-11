import test from 'node:test';
import assert from 'node:assert/strict';
import {paperQuestionMode,selectCardEvidence} from '../src/services/paper-query-policy.mjs';
import {runPaperCatalogQuery} from '../src/services/paper-catalog-query.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
const card={documentId:'D1',title:'Direct system paper',setId:'SET1',extractionId:'E1',excerpts:[{chunkId:'C1',text:'We studied benzoic acid with ethanol as a model reaction.',pages:[2],section:[]}]};
const job={id:'lookup',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇',language:'zh'};
test('specific queries, overview and deep analysis route separately; status stays outside lookup',()=>{
 assert.equal(paperQuestionMode(job.message),'lookup');assert.equal(paperQuestionMode('总结已有文献'),'overview');assert.equal(paperQuestionMode('深入分析催化剂失活证据'),'deep');assert.equal(paperQuestionMode('哪些论文已读'),'deep');
 assert.equal(paperQuestionMode('刚才那些论文哪些用乙醇？'),'deep');assert.equal(paperQuestionMode('Which of those papers used ethanol?'),'deep');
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
test('topic lookup uses source relevance rather than same-experiment participant verification',async()=>{
 const topic={...card,excerpts:[{...card.excerpts[0],text:'Catalyst deactivation was attributed to leaching.'}]};const calls=[];
 const result=await runPaperCatalogQuery({...job,message:'哪些论文讨论催化剂失活？'},{getKnowledgeCards:async()=>({cards:[topic],pending:[]}),generate:async request=>{calls.push(request.outputSchema.name);return {output:request.outputSchema.name.includes('routing')?{kind:'topic',terms:['deactivation','leaching'],entities:[]}:{matches:[{sourceId:'S1',status:'confirmed',quote:topic.excerpts[0].text,explanation:'讨论失活及浸出。'}]},usage:{input_tokens:20,output_tokens:20}};}},null,createChatBudgetRuntime(job),'lookup');
 assert.deepEqual(calls,['paper_lookup_routing_v1','paper_card_matches_v1']);assert.equal(result.knowledgeCards.queryType,'topic');assert.equal(result.citations[0].pageNumber,2);assert.doesNotMatch(result.answer,/同一实验/);
});
test('topic review cites a neighboring unit and reuses its exact chunk and page on a new question run',async()=>{
 const rows=[{id:'C1',ordinal:0,document_id:'D1',title:'Paper',chunk_set_id:'SET1',extraction_id:'E1',kind:'paragraph',eligible:true,section_path:['Results'],retrieval_text:'Catalyst deactivation was measured.',source_objects:{locators:[{pageNumber:2}]},hybridRank:1},
 {id:'C2',ordinal:1,document_id:'D1',title:'Paper',chunk_set_id:'SET1',extraction_id:'E1',kind:'paragraph',eligible:true,section_path:['Results'],retrieval_text:'Leaching was not detected in the control.',source_objects:{locators:[{pageNumber:2}]}}];
 const topic={...card,excerpts:rows.map(r=>({chunkId:r.id,ordinal:r.ordinal,text:r.retrieval_text,pages:[2],section:r.section_path}))};
 const cache=[];let reviews=0;
 const deps={getKnowledgeCards:async()=>({cards:[topic],pending:[]}),retrieveHybridChunks:async()=>({rows:[rows[0]],contextRows:rows,retrievalTrace:{}}),readCardAssessments:async()=>cache,saveCardAssessment:async(set,hash,result)=>cache.push({chunk_set_id:set,result}),generate:async request=>{
  if(request.outputSchema.name.includes('routing'))return {output:{kind:'topic',terms:['deactivation'],entities:[]}};
  reviews++;assert.deepEqual(request.context.sources[0].evidenceUnits.map(u=>u.chunkId),['C1','C2']);
  return {output:{matches:[{sourceId:'S1',status:'confirmed',quote:rows[1].retrieval_text,explanation:'Control result'}]}};
 }};
 const question={...job,message:'哪些论文讨论催化剂失活？'};
 const first=await runPaperCatalogQuery(question,deps,null,createChatBudgetRuntime(question),'lookup');
 assert.equal(first.citations[0].chunkId,'C2');assert.equal(first.citations[0].pageNumber,2);assert.equal(first.statistics.chunks,2);
 const next=await runPaperCatalogQuery(question,deps,null,createChatBudgetRuntime(question),'lookup');
 assert.equal(reviews,1);assert.equal(next.citations[0].chunkId,'C2');assert.match(next.answer,/Leaching was not detected/);
 rows[1].retrieval_text+=' However, a later control detected leaching.';topic.excerpts[1].text=rows[1].retrieval_text;
 await runPaperCatalogQuery(question,deps,null,createChatBudgetRuntime(question),'lookup');assert.equal(reviews,2,'Changed evidence context must not reuse an earlier confirmation');
});
test('empty topic recall is incomplete and does not launch a source review',async()=>{
 let calls=0;const result=await runPaperCatalogQuery({...job,message:'哪些论文讨论失活？'},{getKnowledgeCards:async()=>({cards:[card],pending:[]}),generate:async()=>{calls++;return {output:{kind:'topic',terms:['deactivation'],entities:[]}};}},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(calls,1);assert.equal(result.partial,true);assert.equal(result.statistics.inspectedPapers,0);assert.equal(result.stopReason,'keyword-retrieval-incomplete');
});
test('topic model reranking is applied before review and a persisted selection is not reranked on resume',async()=>{
 const rows=['Alpha','Beta'].map((title,i)=>({id:`C${i}`,ordinal:0,document_id:`D${i}`,title,chunk_set_id:`SET${i}`,extraction_id:`E${i}`,kind:'paragraph',eligible:true,section_path:[],retrieval_text:`${title} describes calibration.`,source_objects:{locators:[{pageNumber:i+1}]},hybridRank:i+1}));
 const cards=rows.map(r=>({documentId:r.document_id,title:r.title,setId:r.chunk_set_id,extractionId:r.extraction_id,excerpts:[{chunkId:r.id,text:r.retrieval_text,pages:[r.hybridRank],section:[],ordinal:0}]}));
 let reranks=0,reviews=0;
 const deps={getKnowledgeCards:async()=>({cards,pending:[]}),retrieveHybridChunks:async()=>({rows,contextRows:rows,retrievalTrace:{}}),reranker:{settings:{mode:'enabled',candidateLimit:4,timeoutMs:1000},score:async(q,c)=>{reranks++;return {scores:c.map(r=>({id:r.id,score:r.id==='C1'?.9:.1})),excluded:[],inputTokens:10};}},generate:async r=>{
  if(r.outputSchema.name.includes('routing'))return {output:{kind:'topic',terms:['calibration'],entities:[]}};
  reviews++;assert.equal(r.context.sources[0].chunkId,'C1');return {output:{matches:r.context.sources.map(s=>({sourceId:s.id,status:'confirmed',quote:s.text,explanation:'Describes calibration.'}))}};
 }};
 const question={...job,message:'哪些论文介绍定量方法？'},budget=createChatBudgetRuntime(question);
 const result=await runPaperCatalogQuery(question,deps,null,budget,'lookup');assert.equal(result.citations[0].documentId,'D1');assert.equal(result.citations[0].pageNumber,2);assert.equal(result.knowledgeCards.retrievalDiagnostics.dense.reranker.applied,true);
 const resumed={...question,resumeState:JSON.parse(JSON.stringify(budget.snapshot))};
 await runPaperCatalogQuery(resumed,deps,null,createChatBudgetRuntime(resumed),'lookup');assert.equal(reranks,1);assert.equal(reviews,1);
});
test('later topic review timeout retains confirmed results and does not inflate reading counts',async()=>{
 const cards=Array.from({length:6},(_,i)=>({...card,documentId:`D${i}`,setId:`SET${i}`,excerpts:[{...card.excerpts[0],chunkId:`C${i}`,text:'Catalyst deactivation was measured.'}]}));let reviews=0;
 const result=await runPaperCatalogQuery({...job,message:'哪些论文讨论失活？'},{getKnowledgeCards:async()=>({cards,pending:[]}),generate:async request=>{if(request.outputSchema.name.includes('routing'))return {output:{kind:'topic',terms:['deactivation'],entities:[]}};if(++reviews>1)throw Object.assign(new Error('timeout'),{code:'MODEL_PROVIDER_REQUEST_FAILED'});return {output:{matches:request.context.sources.map(s=>({sourceId:s.id,status:'confirmed',quote:s.text,explanation:'讨论失活。'}))},usage:{input_tokens:10,output_tokens:10}};}},null,createChatBudgetRuntime(job),'lookup');
 assert.equal(result.partial,true);assert.equal(result.citations.length,4);assert.equal(result.statistics.inspectedPapers,4);assert.equal(result.stopReason,'catalog-review-incomplete');
});
test('an oversized topic review is split before model execution without increasing total allowance',async()=>{
 const long='Catalyst deactivation '+ 'was observed '.repeat(120)+'.';
 const cards=Array.from({length:4},(_,i)=>({...card,documentId:`D${i}`,setId:`SET${i}`,excerpts:[{...card.excerpts[0],chunkId:`C${i}`,text:long}]}));
 const smallJob={...job,message:'哪些论文讨论失活？',budget:{perCallTokens:7000,totalTokens:85000,modelCalls:8}},sizes=[];
 const result=await runPaperCatalogQuery(smallJob,{getKnowledgeCards:async()=>({cards,pending:[]}),generate:async r=>{if(r.outputSchema.name.includes('routing'))return {output:{kind:'topic',terms:['deactivation'],entities:[]}};sizes.push(r.context.sources.length);assert.ok(r.maxTotalTokens<=7000);return {output:{matches:r.context.sources.map(s=>({sourceId:s.id,status:'confirmed',quote:'Catalyst deactivation',explanation:'讨论失活。'}))},usage:{input_tokens:30,output_tokens:30}};}},null,createChatBudgetRuntime(smallJob),'lookup');
 assert.ok(sizes.length>1);assert.ok(Math.max(...sizes)<4);assert.equal(result.partial,false);assert.equal(result.citations.length,4);assert.equal(result.budgetUsage.limits.totalTokens,85000);
});
