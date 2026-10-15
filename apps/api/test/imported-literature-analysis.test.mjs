import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {chooseAnalysisChunks,tokenSize} from '../src/services/literature-analysis-policy.mjs';
import {researchProposalFixture} from '../../../tests/helpers/research-proposal-fixture.mjs';
import {researchDecisionFixture} from '../../../tests/helpers/research-decision-fixture.mjs';
import {protectedProjectMemoryBinding} from '../src/repositories/research-memory-policy.mjs';
const job={id:'CHAT-chunks',projectId:'P1',sequence:3,purpose:'research',sourceMode:'imported',language:'en',onlineAllowed:false,attachmentIds:[],message:'Compare catalyst recycling evidence.'};
test('Auto deep analysis passes the resolved English preference to every model stage',async()=>{
 const base=setup(),languages=[];
 await executeChatWorkflow({...job,language:'auto'},setup({generate:async request=>{languages.push(request.context.stablePrefix.language);return base.generate(request);}}));
 assert.ok(languages.length>=3);assert.ok(languages.every(language=>language==='en'));
});
const docs=[{id:'D1',title:'Catalyst study',linkedToProject:true,lifecycleStatus:'active'}];
const chunks=[{id:'C1',extraction_id:'E1',document_id:'D1',title:'Catalyst study',ordinal:0,rank:1,retrieval_text:'Catalyst activity decreased after the third cycle.',issues:[],members:[{exactText:'Catalyst activity decreased after the third cycle.',locators:[{pageNumber:3}]}],source_objects:{locators:[{pageNumber:3}],assets:[]}}];
function setup(overrides={}){return {getChatState:async()=>({documents:docs,intake:{fields:{question:{text:'Catalyst reuse'}}},jobs:[{result:{answer:'old history '.repeat(100000)}}]}),progress:async()=>{},retrieveChunks:async()=>chunks,generate:async({context,outputSchema})=>{
  assert.ok(tokenSize(context)<6000);assert.equal(JSON.stringify(context).includes('old history'),false);
  const schema=outputSchema.name;
  const output=schema.includes('plan')?{dimensions:['recycling'],queries:['catalyst recycling']}:schema.includes('evidence_batch')?{facts:context.sources.map(s=>({sourceId:s.id,dimension:'recycling',claim:'Activity declined on reuse.',quote:s.text,stance:'contrary',conditions:'third cycle'})),paperReviews:context.sources.map(s=>({documentId:s.documentId,sourceId:s.id,quote:s.text,relevance:'analogous',reason:'A related catalyst reuse observation.',nextSections:[]})),limitations:[]}:schema.includes('coverage')?{gaps:[],queries:[],sufficient:true}:{answer:'Activity declined [S1].',citationIds:['S1'],researchNotes:'Reuse needs checking.'};
  return {output,usage:{input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:200}},model:'fixture'};
},...overrides};}
test('deep analysis preserves explicit structure queries independently of generated keyword strategies',async()=>{
 const base=setup(),requests=[];
 await executeChatWorkflow({...job,message:'Analyse the local evidence for SMILES: CCO'},setup({retrieveChunks:async(p,r)=>{requests.push(r);assert.match(r.queryText,/SMILES: CCO/);assert.ok(r.queries.includes('catalyst recycling'));return chunks;},generate:base.generate}));
 assert.ok(requests.length>0);assert.equal(requests[0].agentic,true);
});
test('local literature research returns a source-linked proposal instead of another full report for a research-progression request',async()=>{
 const base=setup(),draft=researchProposalFixture();draft.hypotheses[0].evidence[0].quote=chunks[0].retrieval_text;
 const result=await executeChatWorkflow({...job,message:'Compare competing explanations and propose the next experiment.'},setup({getResearchProgress:async()=>({context:{brief:{version:1,fields:{}}}}),generate:async input=>input.outputSchema.name.includes('answer_review')?{output:{gaps:[],nextReads:[],researchNotes:'Synthetic draft',researchProposal:draft},usage:{input_tokens:1000,output_tokens:800}}:base.generate(input)}));
 assert.equal(result.researchProposal.hypotheses.length,2);assert.equal(result.researchProposal.hypotheses[0].evidence[0].quote,chunks[0].retrieval_text);assert.ok(result.researchProposal.briefHash);assert.match(result.answer,/candidate below/);assert.doesNotMatch(result.answer,/Catalyst study/);assert.ok(result.analysisNotebook.facts.length);assert.equal(result.searchExecution.onlineAttempts,0);
});
test('imported analysis uses light planning, bounded chunks and exact evidence, not historical bulk pages',async()=>{
 const events=[];const result=await executeChatWorkflow(job,setup({modelActivity:async(type,details)=>events.push({type,...details})}));
 assert.equal(result.statistics.pages,1);assert.equal(result.statistics.acquired,0);assert.equal(result.citations[0].pageNumber,3);
 assert.equal(result.analysisNotebook.facts[0].chunkId,'C1');assert.equal(result.modelCalls.length,3);assert.equal(result.budgetUsage.tokens,3300);
 assert.deepEqual(events.filter(e=>e.type==='model-completed').map(e=>e.cachedTokens),[200,200,200]);
 assert.equal(result.searchExecution.onlineCompleted,0);
});
test('deep paper analysis includes complete saved constraints at every model step without rewriting contrary evidence',async()=>{
 const content='项目说明。'.repeat(120)+'禁止将文献结果当作本项目实测；仅在本项目建议中使用乙醇。',items=[{memoryId:'MANUAL',version:2,category:'constraint',evidenceType:'user-confirmed',status:'active',content}],base=setup();let seen=0;
 const result=await executeChatWorkflow(job,setup({getProjectConstraints:async()=>({items,binding:protectedProjectMemoryBinding(items)}),generate:async input=>{seen++;assert.equal(input.context.stablePrefix.projectMemory[0].content,content);assert.match(input.context.stablePrefix.projectMemoryInstructions,/contrary/);return base.generate(input);}}));
 assert.equal(seen,3);assert.equal(result.citations[0].text,chunks[0].retrieval_text);assert.equal(result.analysisNotebook.facts[0].stance,'contrary');
});
test('imported final assessment binds a model action to the existing open question without another model call',async()=>{
 const base=setup(),progress={context:{brief:{version:1,fields:{}},sourceOptions:[]},state:{stageQuestion:'Compare catalyst reuse',questions:[{id:'Q',text:'What limits catalyst reuse?',status:'open'}]}};
 const result=await executeChatWorkflow(job,setup({getResearchProgress:async()=>progress,generate:async request=>{if(!request.outputSchema.name.includes('answer_review'))return base.generate(request);assert.equal(request.context.researchProgress.questions[0].id,'Q');return {output:{gaps:[],nextReads:[],researchNotes:'',researchProposal:null,researchDecision:researchDecisionFixture({questionId:'Q',quote:chunks[0].retrieval_text})},usage:{input_tokens:100,output_tokens:100}};}}));
 assert.equal(result.researchDecision.questionId,'Q');assert.equal(result.researchDecision.planGoal,progress.state.stageQuestion);assert.ok(result.researchDecision.recordContextHash);assert.ok(result.researchDecision.questionHash);assert.equal(result.researchDecision.evidence[0].quote,chunks[0].retrieval_text);assert.equal(result.modelCalls.length,3);
});
test('imported follow-ups carry recent referents and corrections without importing historical citation authority',async()=>{
 const base=setup();let plans=0;
 const follow={...job,message:'刚才那几篇，改查乙醇，不是甲醇；仍然只读本地论文。'};
 const result=await executeChatWorkflow(follow,setup({getChatState:async()=>({documents:docs,intake:{fields:{}},jobs:[{id:'prior',sequence:1,state:'completed',message:'比较苯甲酸与甲醇的反应。',result:{answer:'Catalyst study [S99]',citations:[{id:'S99',documentId:'D1',title:'Catalyst study'},{id:'S98',documentId:'foreign',title:'Other project'}]}}]}),generate:async input=>{const context=input.context.stablePrefix.followUpContext;assert.match(context.recentMessages[0].text,/甲醇/);assert.doesNotMatch(JSON.stringify(context),/\[S99\]|Other project/);assert.deepEqual(context.previouslyCitedPapers.map(c=>c.documentId),['D1']);assert.match(context.authority,/Current user corrections/);assert.equal(input.context.question,follow.message);if(input.outputSchema.name.includes('plan')){plans++;return {output:{dimensions:['recycling'],queries:['benzoic acid ethanol'],paperScope:{mode:'selected',documentIds:['D1'],excludeDocumentIds:[],scopeQuote:follow.message}},usage:{input_tokens:100,output_tokens:20}};}return base.generate(input);},retrieveChunks:async(projectId,request)=>{assert.equal(projectId,job.projectId);assert.deepEqual(request.documentIds,['D1']);assert.ok(request.queries.some(q=>q.includes('ethanol')));assert.ok(!request.queries.some(q=>q.includes('methanol')));return chunks;},searchLocal:async()=>assert.fail('No legacy discovery'),scholarAdapter:{search:async()=>assert.fail('No online search')}}));
 assert.equal(plans,1);assert.equal(result.searchExecution.onlineCompleted,0);assert.equal(result.citations[0].documentId,'D1');
});
test('pause reuses completed batches and retrieval, preserving token accounting',async()=>{
 let fail=true,retrievals=0,batches=0;const base=setup();
 const deps=setup({retrieveChunks:async()=>{retrievals++;return chunks;},generate:async input=>{if(input.outputSchema.name.includes('evidence_batch'))batches++;if(input.outputSchema.name.includes('answer_review')&&fail){fail=false;throw Object.assign(new Error('test pause'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens:15000,maxOutputTokens:900}});}return base.generate(input);}});
 let stopped;try{await executeChatWorkflow(job,deps);}catch(error){stopped=error;}
 assert.equal(stopped.code,'CHAT_BUDGET_REQUIRED');assert.equal(stopped.budgetRequest.usedCalls,2);
 const result=await executeChatWorkflow({...job,resumeState:stopped.resumeState},deps);
 assert.equal(retrievals,1);assert.equal(batches,1);assert.equal(result.budgetUsage.tokens,3300);assert.equal(result.statistics.pages,1);
});
test('unsupported quotes cannot become scientific evidence or final citations',async()=>{
 const base=setup();const result=await executeChatWorkflow(job,setup({generate:async input=>input.outputSchema.name.includes('evidence_batch')?{output:{facts:[{sourceId:'S1',dimension:'recycling',quote:'invented original quotation',claim:'perfect recycling',stance:'supporting'}],limitations:[]},usage:{input_tokens:50,output_tokens:50}}:base.generate(input)}));
 assert.equal(result.analysisNotebook.rejectedClaims,1);assert.equal(result.citations.length,0);assert.match(result.answer,/No source-backed/);
});
test('chunk selection bounds tokens and includes other documents before taking more of one',()=>{
 const rows=Array.from({length:20},(_,i)=>({...chunks[0],id:`C${i}`,document_id:i<19?'D1':'D2',ordinal:i,rank:i<19?10:1}));
 const result=chooseAnalysisChunks(rows,{maxTokens:1000,maxChunks:4});assert.deepEqual(result.slice(0,2).map(r=>r.document_id),['D1','D2']);assert.equal(result.length,4);
});
test('legacy imported planning usage is retained and not purchased again',async()=>{
 let plans=0;const base=setup();
 const resumeState={observations:{},calls:{1:{schema:'research_chat_plan_v2',result:{output:{researchDimensions:['recycling'],queries:['recycling']},usage:{input_tokens:48866,output_tokens:984}}}}};
 const result=await executeChatWorkflow({...job,resumeState},setup({generate:async input=>{if(input.outputSchema.name.includes('plan'))plans++;return base.generate(input);}}));
 assert.equal(plans,0);assert.ok(result.budgetUsage.tokens>=49850);assert.equal(result.citations[0].chunkId,'C1');
});
test('ordinary chat semantically routes existing-paper analysis into chunks without paying for another plan',async()=>{
 const base=setup();let planCalls=0,chunkReads=0;
 const result=await executeChatWorkflow({...job,purpose:'auto',sourceMode:undefined,message:'Review the papers already in this project.'},{...base,
  loadState:async()=>({project:{name:'Fixture'}}),getChatState:async()=>({documents:docs,jobs:[],files:[],legacyMessages:[],intake:{fields:{question:{value:'Catalyst reuse'}},mode:'paused'}}),
  retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),
  retrieveChunks:async()=>{chunkReads++;return {rows:chunks,documents:[{documentId:'D1',usable:1,reason:'keyword-match'}],retrievalTrace:{channel:'chunk-dense',used:true,indexed:1,eligible:1}};},generate:async input=>{
    if(input.outputSchema.name==='research_chat_plan_v2'){planCalls++;return {output:{intent:'analysis',intentQuote:'Review the papers already in this project.',materialScope:'papers',retrievalScope:'project',researchAction:'extend',researchDimensions:['recycling'],queries:['recycling'],fileIds:[],missingInformation:[],answer:'',researchNotes:''},usage:{input_tokens:800,output_tokens:100}};}
    assert.notEqual(input.outputSchema.name,'imported_plan_v1');return base.generate(input);
  }});
 assert.equal(planCalls,1);assert.equal(chunkReads,1);assert.equal(result.citations[0].chunkId,'C1');assert.equal(result.budgetUsage.tokens,3100);
 assert.ok(result.searchExecution.providers.includes('chunk-dense'));assert.equal(result.chunkRetrieval[0].used,true);assert.doesNotMatch(result.warnings.join(' '),/vector retrieval are not claimed/);
});
test('ordinary-chat handoff resumes directly without reclassifying or recharging the routing plan',async()=>{
 let routes=0,fail=true;const base=setup();
 const current={...job,purpose:'auto',sourceMode:undefined,message:'Analyse the project papers.'};
 const deps={...base,loadState:async()=>({project:{name:'Fixture'}}),getChatState:async()=>({documents:docs,jobs:[],files:[],legacyMessages:[],intake:{fields:{},mode:'paused'}}),fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),generate:async input=>{
  if(input.outputSchema.name==='research_chat_plan_v2'){routes++;return {output:{intent:'analysis',intentQuote:current.message,materialScope:'papers',retrievalScope:'project',researchDimensions:['recycling'],queries:['recycling'],fileIds:[]},usage:{input_tokens:800,output_tokens:100}};}
  if(fail&&input.outputSchema.name.includes('answer_review')){fail=false;throw Object.assign(new Error('pause'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED'});}return base.generate(input);
 }};
 let stopped;try{await executeChatWorkflow(current,deps);}catch(error){stopped=error;}
 assert.ok(stopped.resumeState.analysisRoute);
 const result=await executeChatWorkflow({...current,resumeState:stopped.resumeState},deps);assert.equal(routes,1);assert.equal(result.budgetUsage.tokens,3100);
});
test('an empty retained plan gets local query repair before any retrieval',async()=>{
 const base=setup();let repairs=0;
 const resumeState={observations:{},calls:{1:{schema:'research_chat_plan_v2',result:{output:{researchDimensions:['recycling'],queries:[]},usage:{input_tokens:800,output_tokens:100}}}}};
 const result=await executeChatWorkflow({...job,resumeState},setup({retrieveChunks:async(_project,input)=>{assert.deepEqual(input.queries,['catalyst recycling']);return chunks;},generate:async input=>{if(input.outputSchema.name.includes('plan'))repairs++;return base.generate(input);}}));
 assert.equal(repairs,1);assert.ok(result.searchExecution.queries.length);assert.equal(result.analysisNotebook.paperStates[0].status,'reviewed');
});
test('query repair cannot silently fall through to document order',async()=>{
 let reads=0;await assert.rejects(executeChatWorkflow(job,setup({retrieveChunks:async()=>{reads++;return chunks;},generate:async()=>({output:{dimensions:['recycling'],queries:[]},usage:{input_tokens:10,output_tokens:10}})})),{code:'LOCAL_QUERY_REQUIRED'});assert.equal(reads,0);
});
test('metadata-only first results trigger a body follow-up and retain per-paper explanations',async()=>{
 let retrievals=0;const sent=[];const base=setup();
 const result=await executeChatWorkflow(job,setup({retrieveChunks:async(_project,input)=>{retrievals++;if(retrievals===1)return [{...chunks[0],id:'header',retrieval_text:'Contents lists available at ScienceDirect'}];assert.equal(input.preferSections,true);assert.ok(input.queries.length);return chunks;},generate:async input=>{if(input.outputSchema.name.includes('evidence_batch'))sent.push(...input.context.sources.map(s=>s.text));return base.generate(input);}}));
 assert.equal(retrievals,2);assert.deepEqual(sent,[chunks[0].retrieval_text]);assert.equal(result.analysisNotebook.paperStates[0].status,'reviewed');assert.equal(result.analysisNotebook.paperStates[0].filteredChunks,1);
});
test('unrelated is an explicit quoted assessment, not the absence of scientific facts',async()=>{
 const base=setup();const result=await executeChatWorkflow(job,setup({generate:async input=>input.outputSchema.name.includes('evidence_batch')?{output:{facts:[],paperReviews:[{documentId:'D1',sourceId:'S1',quote:chunks[0].retrieval_text,relevance:'unrelated',reason:'This excerpt addresses a different question.',nextSections:[]}],limitations:[]},usage:{input_tokens:100,output_tokens:100}}:base.generate(input)}));
 assert.equal(result.analysisNotebook.paperStates[0].review.relevance,'unrelated');assert.match(result.answer,/different question/);assert.equal(result.citations[0].documentId,'D1');
});

test('final assessment timeout returns retained evidence and accounts for uncertain usage without retrying',async()=>{
 const base=setup();let attempts=0;const snapshots=[];
 const result=await executeChatWorkflow(job,setup({checkpointExecution:async s=>snapshots.push(s),generate:async input=>{
  assert.equal(input.outputSchema.name.includes('coverage'),false);
  if(input.outputSchema.name.includes('answer_review')){attempts++;throw Object.assign(new Error('The operation was aborted due to timeout'),{code:'MODEL_PROVIDER_REQUEST_FAILED',details:{modelExecutionStarted:true}});}
  return base.generate(input);
 }}));
 assert.equal(attempts,1);assert.equal(result.partial,true);assert.match(result.answer,/Final gap assessment was unavailable/);
 assert.match(result.answer,/Activity declined on reuse/);assert.equal(result.citations[0].pageNumber,3);
 assert.ok(result.budgetUsage.uncertainTokens>0);assert.ok(Object.keys(snapshots.at(-1).calls).some(k=>k.includes('quality-batch')));
});

test('final assessment delegates its deadline to the provider layer and still respects cancellation',async()=>{
 const base=setup();const controller=new AbortController();
 await assert.rejects(executeChatWorkflow(job,setup({generate:async input=>{
  if(input.outputSchema.name.includes('answer_review')){assert.equal(input.signal,controller.signal);controller.abort(new Error('User stopped'));throw Object.assign(new Error('stopped'),{code:'MODEL_REQUEST_ABORTED'});}
  return base.generate(input);
 }}),controller.signal),/stopped/i);
});

test('the summary deadline aborts a stalled provider and returns the completed paper analysis',async()=>{
 const base=setup();let aborted=false;
 const result=await executeChatWorkflow(job,setup({summaryTimeoutMs:10,generate:async input=>{
  if(input.outputSchema.name.includes('answer_review')){
   try{await delay(1000,undefined,{signal:input.signal});assert.fail('deadline must interrupt the provider');}
   catch(error){aborted=input.signal.aborted;throw error;}
  }
  return base.generate(input);
 }}));
 assert.equal(aborted,true);assert.match(result.answer,/Activity declined on reuse/);assert.equal(result.partial,true);
});
test('ordinary planning checkpoints the original and single repair before rejecting a still-unbound historical citation',async()=>{
 const snapshots=[];
 const current={...job,purpose:'auto',sourceMode:undefined,message:'Explain the previous finding.'};
 await assert.rejects(executeChatWorkflow(current,{
  progress:async()=>{},checkpointExecution:async s=>snapshots.push(s),
  loadState:async()=>({project:{name:'Fixture'}}),getChatState:async()=>({documents:[],jobs:[],files:[],legacyMessages:[],intake:{fields:{},mode:'paused'}}),
  retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),
  generate:async()=>({output:{intent:'answer',intentQuote:current.message,materialScope:'none',retrievalScope:'none',researchAction:'summarize',queries:[],fileIds:[],answer:'The old finding [S13].'},usage:{input_tokens:100,output_tokens:20}})
 }),error=>error.code==='CHAT_CITATION_BINDING_REQUIRED'&&error.details.missingSourceIds.includes('S13'));
 assert.equal(snapshots.length,2);assert.equal(snapshots[0].calls[1].result.output.answer,'The old finding [S13].');assert.equal(snapshots[1].calls[2].result.output.answer,'The old finding [S13].');assert.equal(Object.keys(snapshots[1].calls).length,2);
});
