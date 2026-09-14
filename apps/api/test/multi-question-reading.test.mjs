import test from 'node:test';
import assert from 'node:assert/strict';
import {retrieveWorkspaceAgenticChunks} from '../src/services/workspace-agentic-retrieval.mjs';
import {sourceQuestionQueries,sourceReadingInput,readResearchSources} from '../src/services/research-source-action.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {planAgenticRetrieval,assessAgenticRetrievalRound} from '@auto-r/agent';
const row=i=>({id:`C${i}`,document_id:'D',chunk_set_id:'SET',extraction_id:'E',title:'Source fixture',eligible:true,kind:'paragraph',ordinal:i,retrieval_text:`Reported source excerpt ${i} for a bounded retrieval fixture.`,source_objects:{locators:[{pageNumber:1}]},retrievalRanks:{keyword:1}});
const rows=[row(1),row(2),row(3)];
const focuses=[{id:'Q1',queryText:'First question without matching evidence'},{id:'Q2',queryText:'Second question about calibration'},{id:'Q3',queryText:'Third question with SMILES: CCO'}];
const request={queryText:focuses[0].queryText,questionQueries:focuses,documentIds:['D'],maxResults:80};
const dependencies=hybrid=>({currentRows:async()=>rows,graphEnabled:false,hybrid,verifyStructureBindings:async()=>{}});
const answer=selected=>({rows:selected,retrievalTrace:{fusion:{channels:{keyword:{status:'completed',returned:selected.length},dense:{status:'completed',returned:0},structure:{status:'not-applicable',returned:0}}}}});
test('every requested question gets a bounded retrieval step even after an empty earlier query',async()=>{
 const calls=[];const result=await retrieveWorkspaceAgenticChunks('P',request,dependencies(async(p,r)=>{calls.push(r);return answer(r.queryText===focuses[0].queryText?[]:[rows[r.queryText===focuses[1].queryText?1:2]]);}));
 assert.deepEqual(calls.map(c=>c.queryText),focuses.map(q=>q.queryText));assert.ok(calls.every(c=>c.documentIds[0]==='D'));assert.ok(calls[2].channels.includes('structure'));
 assert.deepEqual(result.rows.map(r=>r.id),['C2','C3']);const trace=result.retrievalTrace.agentic;
 assert.equal(trace.plan.planVersion,'agentic-question-retrieval-plan-v1');assert.ok(trace.questionAttempts.every(q=>q.completed));assert.equal(trace.semanticCoverage,'not-assessed');assert.ok(trace.tokens<=6000);assert.ok(trace.toolCalls<=trace.plan.stopConditions.maxToolCalls);
});
test('question checkpoints reuse completed steps and reject a changed later question before retrieval',async()=>{
 let saved;const calls=[];const deps=dependencies(async(p,r)=>{calls.push(r.queryText);return answer([rows[focuses.findIndex(q=>q.queryText===r.queryText)]]);});
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{...request,onAgenticCheckpoint:async s=>{saved=s;if(s.rounds.length===1&&!s.inFlight)throw new Error('Interrupted');}},deps),/Interrupted/);
 const result=await retrieveWorkspaceAgenticChunks('P',{...request,agenticState:saved},deps);assert.deepEqual(calls,focuses.map(q=>q.queryText));assert.equal(result.retrievalTrace.agentic.resumedRounds,1);
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{...request,questionQueries:focuses.map(q=>q.id==='Q2'?{...q,queryText:'Changed question'}:q),agenticState:saved},dependencies(()=>assert.fail('Do not run a changed scope'))),{code:'PAPER_SOURCE_CHANGED'});
 saved.rounds[0].assessment.cumulativeBudget.elapsedSeconds=35;
 const limited=await retrieveWorkspaceAgenticChunks('P',{...request,agenticState:saved},dependencies(()=>assert.fail('Do not reset the shared time allowance')));
 assert.equal(limited.retrievalTrace.agentic.stopReason,'duration-limit');assert.deepEqual(limited.retrievalTrace.agentic.questionAttempts.filter(q=>!q.completed).map(q=>q.id),['Q2','Q3']);
 const input={version:'local-source-reading-v1',projectId:'P',stageQuestion:'Study the sources',questions:focuses.map(q=>({id:q.id,text:q.queryText})),sources:[{sourceId:'L',documentId:'D',setId:'SET',quote:rows[0].retrieval_text}],sourceContextHash:'CTX'};
 const read=await readResearchSources(input,{retrieve:async()=>limited,verify:async()=>{}});assert.deepEqual(read.coverage.questions.incompleteQuestionIds,['Q2','Q3']);assert.equal(read.nextAction,'read-source');
});
test('query construction preserves question priority, full question text and chemical case while sharing exact duplicates',()=>{
 const context={project:{id:'P'},contextHash:'CTX',sourceOptions:[{id:'L',basis:'literature',documentId:'D',currentSetId:'SET'}]},state={stageQuestion:'A'.repeat(2000),questions:[{id:'Q1',text:'C',status:'open'},{id:'Q2',text:'c',status:'open'},{id:'Q3',text:'C',status:'open'}],nextAction:{kind:'read-source',status:'proposed',questionIds:['Q2','Q1','Q3'],sourceIds:['L']}};
 const input=sourceReadingInput(state,context).input;assert.deepEqual(input.questions.map(q=>q.id),['Q2','Q1','Q3']);const queries=sourceQuestionQueries(input);
 assert.equal(queries.length,2);assert.deepEqual(queries[1].questionIds,['Q1','Q3']);assert.ok(queries.every(q=>q.queryText.length<=2000&&q.stageContextTruncated));assert.ok(queries[0].queryText.startsWith('c\n'));assert.ok(queries[1].queryText.startsWith('C\n'));
 const long='Q'.repeat(1200);assert.ok(sourceQuestionQueries({...input,questions:[{id:'Long',text:long} ]})[0].queryText.startsWith(long));
 const unicode=sourceQuestionQueries({...input,stageQuestion:'A'.repeat(798)+'🧪',questions:[{id:'Unicode',text:long}]})[0].queryText;assert.equal(Buffer.from(unicode).toString('utf8'),unicode,'A shortened background must remain valid Unicode for persisted checkpoints');
});
test('shared selection allowance leaves room for later questions',async()=>{
 const pool=Array.from({length:40},(_,i)=>({...row(i),retrieval_text:`Source ${i}: `+'retained words '.repeat(80)}));const queries=focuses.slice(0,2);const calls=[];
 const result=await retrieveWorkspaceAgenticChunks('P',{...request,questionQueries:queries},{...dependencies(async(p,r)=>{calls.push(r.queryText);return answer(r.queryText===queries[0].queryText?pool:r.queryText===queries[1].queryText?[pool.at(-1)]:[]);}),currentRows:async()=>pool});
 assert.ok(result.rows.some(r=>r.id===pool.at(-1).id));assert.ok(result.retrievalTrace.agentic.tokens<=6000);assert.ok(result.retrievalTrace.agentic.questionAttempts[1].completed);
});
test('ten independent questions are attempted within one allowance and an oversized question set is rejected',async()=>{
 const questions=Array.from({length:10},(_,i)=>({id:`Q${i}`,queryText:`Independent retrieval question ${i}`})),calls=[];
 const result=await retrieveWorkspaceAgenticChunks('P',{...request,queryText:questions[0].queryText,questionQueries:questions},dependencies(async(p,r)=>{calls.push(r.queryText);return answer(r.queryText===questions.at(-1).queryText?[rows[0]]:[]);}));
 assert.deepEqual(calls,questions.map(q=>q.queryText));assert.equal(result.retrievalTrace.agentic.questionAttempts.filter(q=>q.completed).length,10);assert.equal(result.retrievalTrace.agentic.plan.stopConditions.maxDurationSeconds,35);assert.equal(result.retrievalTrace.agentic.plan.stopConditions.maxTokens,6000);assert.ok(result.retrievalTrace.agentic.toolCalls<=50);
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{...request,questionQueries:[...questions,{id:'Q11',queryText:'Excess'}]},dependencies(()=>assert.fail('Invalid scope must not retrieve'))),/Invalid question/);
});
test('a retained excerpt remains searchable for another question without charging its text twice',async()=>{
 const calls=[];const result=await retrieveWorkspaceAgenticChunks('P',{...request,questionQueries:focuses.slice(0,2)},dependencies(async(p,r)=>{calls.push(r);return answer(r.excludeIds.includes('C1')?[]:[rows[0]]);}));
 assert.ok(!calls[1].excludeIds.includes('C1'));assert.equal(result.rows.length,1);assert.ok(result.retrievalTrace.agentic.questionAttempts.every(q=>q.completed));assert.deepEqual(result.retrievalTrace.agentic.questionAttempts.map(q=>q.selectedChunks),[1,0]);
});
test('partial reading advances only remaining questions and completed follow-ups are not queued again',()=>{
 const context={project:{id:'P'},contextHash:'CTX',brief:{fields:{question:{value:'Review evidence'}}},formalRecords:{experimentResults:0,hypotheses:0},sourceOptions:[{id:'L',kind:'literature-citation',basis:'literature',documentId:'D',currentSetId:'SET'}]};
 const original=deriveResearchProgress(context),current={state:{...original,questions:focuses.map(q=>({id:q.id,text:q.queryText,status:'open',priority:'normal',resolution:'',sourceIds:['L']}))},automation:{overrides:['questions']}};
 const first=sourceReadingInput(deriveResearchProgress(context,current),context),done={version:'local-source-reading-v1',summary:'One query completed.',requiredInputs:'Continue scoped reading.',nextAction:'read-source',coverage:{questions:{completedQuestionIds:['Q1'],incompleteQuestionIds:['Q2','Q3']}}};
 const c1={...context,actionResults:[{id:'A1',input_hash:first.inputHash,result:done}]},next=deriveResearchProgress(c1,current);assert.deepEqual(next.nextAction.questionIds,['Q2','Q3']);
 const followup=sourceReadingInput(next,c1),c2={...c1,actionResults:[{id:'A2',input_hash:followup.inputHash,result:{...done,summary:'All requested query steps completed; interpretation pending.',nextAction:'ask-researcher',coverage:{questions:{completedQuestionIds:['Q2','Q3'],incompleteQuestionIds:[]}}}},...c1.actionResults]},complete=deriveResearchProgress(c2,current);
 assert.equal(complete.nextAction.kind,'ask-researcher');assert.match(complete.decisionNote,/All requested/);assert.ok(complete.questions.every(q=>q.status==='open'));assert.deepEqual(deriveResearchProgress(c2,current),complete);
});
test('a positive judgment for one question cannot complete a multi-question quality gate',()=>{
 const plan=planAgenticRetrieval({queryText:'First question',questionQueries:focuses.slice(0,2),allowedChannels:['lexical'],maxRounds:3,maxToolCalls:6}),fusionVerification={status:'passed',classification:'correct',sourceCoverage:1,missingChannels:[],expectedChannels:['lexical'],observedChannels:['lexical'],findings:[]};
 const assess=(round,coverage,previous=[])=>assessAgenticRetrievalRound({plan,roundNumber:round,queryHash:`query-${round}`,previousQuestionAssessments:previous,observations:[{sourceRefs:[`S${round}`],coverage,safetyPassed:true,permissionPassed:true}],fusionVerification,toolCalls:round,tokens:100*round,elapsedSeconds:round});
 const first=assess(1,0);assert.equal(assess(2,1,[first]).action,'continue');assert.equal(assess(2,1,[first]).gates.evidenceCoverageReached,false);
 const supportedFirst=assess(1,1);assert.equal(supportedFirst.action,'continue');assert.equal(assess(2,1,[supportedFirst]).action,'complete');
 assert.equal(assess(1,1,[assess(2,1,[supportedFirst])]).action,'continue','A later question assessment cannot be replayed as earlier coverage');
});
