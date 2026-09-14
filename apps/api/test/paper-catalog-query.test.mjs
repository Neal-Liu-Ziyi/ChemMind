import test from 'node:test';
import assert from 'node:assert/strict';
import {paperQuestionMode,selectCardEvidence} from '../src/services/paper-query-policy.mjs';
import {runPaperCatalogQuery} from '../src/services/paper-catalog-query.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
import {protectedProjectMemoryBinding} from '../src/repositories/research-memory-policy.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
const card={documentId:'D1',title:'Direct system paper',setId:'SET1',extractionId:'E1',excerpts:[{chunkId:'C1',text:'We studied benzoic acid with ethanol as a model reaction.',pages:[2],section:[]}]};
const job={id:'lookup',projectId:'P',message:'哪些论文直接研究苯甲酸与乙醇',language:'zh'};
test('topic operation terms match inflections without conflating stirring, separation or compound terms',()=>{
 const make=(id,text)=>({...card,documentId:id,excerpts:[{chunkId:id,pages:[2],text}]}),inputs=[make('centrifuged','The sample was centrifuged after reaction.'),make('filtered','The sample was filtered.'),make('stirred','The sample was magnetically stirred.'),make('separated','The sample was magnetically separated.')];
 assert.deepEqual(selectCardEvidence(inputs,['centrifugation'],'topic').sources.map(s=>s.documentId),['centrifuged']);
 assert.deepEqual(selectCardEvidence(inputs,['filtration'],'topic').sources.map(s=>s.documentId),['filtered']);
 assert.deepEqual(selectCardEvidence(inputs,['magnetic separation'],'topic').sources.map(s=>s.documentId),['separated']);
 assert.equal(selectCardEvidence(inputs,['not filtration'],'topic').sources.length,0);
 assert.equal(selectCardEvidence(inputs,['centrifugation','centrifuged'],'topic').sources[0].score,1);
});
test('topic selection retains bounded tied source windows with separate pages and a hard budget',()=>{
 const input={...card,excerpts:Array.from({length:5},(_,i)=>({chunkId:`C${i}`,pages:[i+1],text:`Catalyst amount affects yield in discussion ${i}.`,ordinal:i}))};
 const r=selectCardEvidence([input],['catalyst','amount','yield'],'topic');assert.equal(r.sources.length,1);assert.deepEqual(r.sources[0].evidenceUnits.map(u=>u.pages),[[1],[2],[3]]);
 for(const u of r.sources[0].evidenceUnits)assert.ok(input.excerpts.find(e=>e.chunkId===u.chunkId).text.includes(u.text));
 assert.equal(r.diagnostics.selectedSourceTokens,tokenSize(r.sources[0]));
 const limit=tokenSize({...r.sources[0],evidenceUnits:r.sources[0].evidenceUnits.slice(0,1)}),small=selectCardEvidence([input],['catalyst','amount','yield'],'topic',limit);
 assert.equal(small.sources[0].evidenceUnits.length,1);assert.ok(small.diagnostics.selectedSourceTokens<=limit);
 assert.equal(selectCardEvidence([input],['catalyst'],'topic',1).sources.length,0);
});
test('Auto catalog language follows the current message and assessment caches separate explicit language preferences',async()=>{
 const saved=new Map(),languages=[];
 const deps={getKnowledgeCards:async()=>({cards:[card],pending:[]}),readCardAssessments:async(_sets,key)=>saved.get(key)||[],saveCardAssessment:async(set,key,result)=>saved.set(key,[{chunk_set_id:set,result}]),generate:async request=>{
  languages.push(request.context.responseLanguage);
  return {output:request.outputSchema.name.includes('routing')?{kind:'topic',terms:['reaction'],entities:[]}:{matches:[{sourceId:'S1',status:'confirmed',quote:card.excerpts[0].text,explanation:request.context.responseLanguage==='en'?'This paper reports the stated reaction.':'本文报告了所述反应。'}]},usage:{input_tokens:10,output_tokens:10}};
 }};
 const execute=language=>{const current={...job,message:'Which papers discuss this reaction?',language};return runPaperCatalogQuery(current,deps,null,createChatBudgetRuntime(current),'lookup');};
 const english=await execute('auto');assert.ok(languages.every(l=>l==='en'));assert.match(english.answer,/This paper reports/);
 const count=languages.length;const chinese=await execute('zh');assert.ok(languages.length>count);assert.match(chinese.answer,/本文报告/);
 const latest=languages.length;await execute('en');assert.equal(languages.length,latest+1,'Routing runs again, while matching English assessments are reused');
});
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
test('catalog topic review binds current saved constraints while retaining a paper outside the project catalyst preference',async()=>{
 let items=[{memoryId:'M1',version:1,category:'constraint',status:'active',evidenceType:'user-confirmed',content:'只允许镍催化剂用于本项目的新实验。'}];const hashes=[];let calls=0;
 const paper={...card,excerpts:[{...card.excerpts[0],text:'Palladium catalyst deactivation was observed.'}]};
 const question={...job,message:'哪些论文讨论失活？'},deps={getProjectConstraints:async()=>({items,binding:protectedProjectMemoryBinding(items)}),getKnowledgeCards:async()=>({cards:[paper],pending:[]}),readCardAssessments:async(ids,hash)=>{hashes.push(hash);return [];},generate:async request=>{calls++;assert.equal(request.context.projectMemory[0].content,items[0].content);assert.match(request.context.projectMemoryInstructions,/must not alter quoted paper facts/);return {output:request.outputSchema.name.includes('routing')?{kind:'topic',terms:['deactivation'],entities:[]}:{matches:[{sourceId:'S1',status:'confirmed',quote:paper.excerpts[0].text,explanation:'This paper reports deactivation, independently of our experiment preference.'}]}};}};
 const first=await runPaperCatalogQuery(question,deps,null,createChatBudgetRuntime(question),'lookup');assert.equal(first.citations[0].text,paper.excerpts[0].text);assert.match(first.answer,/Palladium/);assert.equal(calls,2);
 items=[{...items[0],version:2,content:'不再限制催化剂种类，但所有结论必须有来源。'}];await runPaperCatalogQuery(question,deps,null,createChatBudgetRuntime(question),'lookup');assert.notEqual(hashes[0],hashes[1]);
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
