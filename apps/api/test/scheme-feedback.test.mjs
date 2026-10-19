import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFeedback,bindFeedback,applyFeedback,feedbackDraft,feedbackFact} from '../src/services/scheme-feedback-policy.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {executeSubstrateTask} from '../src/services/substrate-exploration-service.mjs';
import {feedbackInput,feedbackScheme} from './fixtures/scheme-feedback-fixtures.mjs';
import {harness,contract} from './fixtures/research-scheme-fixtures.mjs';

test('measurement basis, non-detection, confirmed negative and anomalies have distinct bounded semantics',()=>{
 const binding=bindFeedback(feedbackScheme(),'ROW1'),input=feedbackInput();
 assert.equal(normalizeFeedback(input,binding).assessment.outcome,'not-detected');
 assert.equal(normalizeFeedback({...input,outcome:'observation'},binding).assessment.outcome,'not-detected');
 const negative={...input,outcome:'confirmed-negative',negativeReason:'Standard, positive control and repeat checked.'};
 assert.equal(normalizeFeedback(negative,binding).assessment.outcome,'confirmed-negative');
 assert.throws(()=>normalizeFeedback({...negative,negativeReason:''},binding),/确认负结果/);
 assert.throws(()=>normalizeFeedback({...negative,conditionsMode:'unknown'},binding),/确认负结果/);
 assert.throws(()=>normalizeFeedback({...negative,metric:{...input.metric,basis:'conversion'}},binding),/转化率/);
 for(const patch of [{validity:'invalid'},{limitOfDetection:null},{calibration:''}]){
  const checked=normalizeFeedback({...input,metric:{...input.metric,...patch}},binding);assert.equal(checked.assessment.outcome,'measurement-anomaly');assert.match(checked.assessment.nextAction,/不据此否定/);
 }
 assert.throws(()=>normalizeFeedback({...input,metric:{...input.metric,value:0}},binding),/零|0/);
 const measured=normalizeFeedback({...input,outcome:'observation',metric:{...input.metric,basis:'conversion',status:'measured',value:0.29,unit:'fraction'}},binding);
 assert.equal(measured.input.metric.value,0.29);assert.ok(Math.abs(measured.assessment.measurement.normalizedValue-29)<1e-10);assert.equal(measured.assessment.automaticChemicalConclusion,false);
 assert.equal(normalizeFeedback({...input,outcome:'observation',metric:{...input.metric,status:'measured',value:120}},binding).assessment.outcome,'measurement-anomaly');
});
test('feedback binds exact versions and updates only dependencies while reopening affected branches',()=>{
 const scheme=feedbackScheme(),before=structuredClone(scheme.result),binding=bindFeedback(scheme,'ROW1');
 assert.equal(binding.schemeVersion,1);assert.equal(binding.hypotheses[0].revision,1);assert.throws(()=>bindFeedback(scheme,'FOREIGN'),/请选择/);
 const entry={id:'F1',rootId:'F1',revision:1,reason:'new fixture',binding,...normalizeFeedback(feedbackInput(),binding)};
 const result=applyFeedback(scheme.result,entry);
 assert.deepEqual(scheme.result,before,'Historical result never mutated');
 assert.deepEqual(result.hypotheses[1],before.hypotheses[1]);assert.deepEqual(result.screenings[1],before.screenings[1]);assert.deepEqual(result.products[1],before.products[1]);assert.deepEqual(result.coverage,before.coverage);
 assert.equal(result.hypotheses[0].state,'open');assert.equal(result.hypotheses[0].decision,'reassess');assert.equal(result.hypotheses[0].revision,2);assert.equal(result.feedbackUpdate.modelCalls,0);
 const revised=applyFeedback(result,{...entry,id:'F2',revision:2,reason:'corrected',...normalizeFeedback({...feedbackInput(),outcome:'observation',metric:{...feedbackInput().metric,status:'measured',value:35}},binding)});
 assert.equal(revised.feedback.length,1);assert.equal(revised.lessons.length,1);assert.equal(revised.feedback[0].revision,2);assert.match(feedbackFact(revised.feedback[0]),/35/);assert.equal(result.feedback[0].input.metric.value,null);
});
test('incomplete planned conditions cannot silently be asserted as actual conditions',()=>{
 const binding=bindFeedback(feedbackScheme(),'ROW1');binding.conditions.time={basis:'unknown',value:''};
 assert.throws(()=>normalizeFeedback({...feedbackInput(),conditionsMode:'as-planned'},binding),/条件不完整/);
 assert.throws(()=>normalizeFeedback({...feedbackInput(),conditionsMode:'deviations',actualConditions:''},binding),/实际条件/);
 assert.throws(()=>normalizeFeedback({...feedbackInput(),observedAt:'2020-01-01'},binding),/时区/);
});
test('chat drafts preserve quotes, do not guess ambiguous groups or invent numeric facts',()=>{
 const scheme=feedbackScheme(),message='R1 这次分析收率 35%，GC 测得，请记录结果';
 const draft=feedbackDraft({intentQuote:'记录结果',rowRef:'R1',summary:message,sampleId:'invented',method:'GC',basis:'analytical-yield',value:35,unit:'%',status:'measured'},scheme,message);
 assert.equal(draft.rowId,'ROW1');assert.equal(draft.input.sampleId,'');assert.equal(draft.input.metric.value,35);
 const unclear=feedbackDraft({intentQuote:'记录结果',rowRef:'',summary:message,method:'GC',value:99,basis:'unknown',status:'measured'},scheme,message);
 assert.equal(unclear.rowId,'');assert.equal(unclear.input.metric.value,null);assert.match(unclear.message,/选择/);
 assert.equal(feedbackDraft({intentQuote:'记录结果',summary:'model wrote a new fact'},scheme,message).schemeId,undefined);
});
test('chat feedback produces a reviewable card even in imported-paper research mode, without launching another research job',async()=>{
 const message='R1 分析收率 35%，GC 测得，记录实验结果',scheme=feedbackScheme();
 let calls=0;
 const result=await executeChatWorkflow({id:'J',projectId:'P',sequence:2,sessionId:'S',message,attachmentIds:[],purpose:'research',sourceMode:'imported',onlineAllowed:false,language:'zh'},{
  loadState:async()=>({project:{name:'Test'},reactions:[],hypotheses:[],experimentResults:[]}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:1,mode:'paused',fields:{objects:{value:'ethanol; acid'},question:{value:contract.goal}}}}),
  fileInputs:async()=>({images:[],documents:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),progress:async()=>{},researchSchemeContext:async()=>scheme,
  handleSchemeRequest:async()=>assert.fail('Feedback must not regenerate the whole plan'),generate:async({context})=>{calls++;assert.ok(context.schemeFeedbackInstructions);assert.equal(context.researchSchemeContext.feedbackRows[0].ref,'R1');return {output:{intent:'answer',intentQuote:'记录实验结果',retrievalScope:'none',schemeFeedback:{intentQuote:'记录实验结果',rowRef:'R1',summary:message,sampleId:'',method:'GC',value:35,unit:'%',basis:'analytical-yield',status:'measured'}}};}
 });
 assert.equal(calls,1);assert.equal(result.researchSchemeId,scheme.id);assert.equal(result.schemeFeedbackDraft.rowId,'ROW1');assert.equal(result.schemeFeedbackDraft.input.metric.value,35);
});
test('later model planning receives measurements and explicit transfer boundaries, and rejects revoked inputs before a model call',async()=>{
 const h=harness(),binding=bindFeedback(feedbackScheme(),'ROW1');h.input.feedback=[{id:'F1',rootId:'F1',revision:1,binding,...normalizeFeedback(feedbackInput(),binding)}];
 h.input.sharedLessons=[{fact:'a separate source observation',interpretation:'bounded analogy',boundary:'source only',evidence:[],applicability:'catalyst comparison',differences:'different reaction system',exceptions:'not a yield prediction',authority:'analogy only'}];
 let seen=false;
 await executeResearchScheme(h.task,{...h.deps,verifyFeedback:async()=>{},generate:async args=>{if(args.metadata.stage==='queries'){seen=true;assert.match(args.context.experimentalFeedback[0].fact,/未检出/);assert.equal(args.context.sharedExperience[0].differences,'different reaction system');}return h.generate(args);}});
 assert.equal(seen,true);assert.equal(h.state.result.feedback.length,1);
 const next=harness();await assert.rejects(executeResearchScheme(next.task,{...next.deps,verifyFeedback:async()=>{throw Object.assign(new Error('permission withdrawn'),{code:'PAPER_SOURCE_CHANGED'});}}),e=>e.code==='PAPER_SOURCE_CHANGED');assert.equal(next.state.calls,0);
});
test('category research preserves transfer limits and refuses changed experience checkpoints or a mid-run revocation',async()=>{
 const task={id:'T',run_id:'R',round:0,checkpoint:{},result:{},category:contract.categories[0],run:{projectId:'P',contract:{...contract,targetPerCategory:5,repairRounds:0}}};
 const lesson={id:'L',sourceSchemeId:'S',sourceVersion:1,shareId:'SHARE',feedbackSource:{id:'F',revision:1},fact:'Fixture observation',interpretation:'bounded',boundary:'source conditions only',applicability:'compare detection',differences:'different substrate',exceptions:'check calibration',nextAction:'read methods'};
 let checks=0,calls=0,savedCheckpoint;
 const deps={lessons:async()=>[lesson],verifyLessons:async()=>{if(++checks>1)throw Object.assign(new Error('share revoked'),{code:'PAPER_SOURCE_CHANGED'});},repository:{taskCandidates:async()=>[],reserveSubstrateCall:async(t,c)=>{savedCheckpoint=structuredClone(c);return true;},finishSubstrateCall:async()=>{},saveSubstrateCheckpoint:async()=>{},completeSubstrateRound:async()=>assert.fail('Revoked evidence must not publish candidates')},retrieveSources:async()=>({sources:[],errors:[],execution:{local:'completed'}}),verifySources:async()=>{},generate:async({context})=>{calls++;assert.equal(context.relatedLessons[0].differences,'different substrate');return {output:{queries:['fixture detection limits']}};}};
 await assert.rejects(executeSubstrateTask(task,deps),e=>e.code==='PAPER_SOURCE_CHANGED');assert.equal(calls,1);
 task.checkpoint=savedCheckpoint;
 await assert.rejects(executeSubstrateTask(task,{...deps,lessons:async()=>[{...lesson,shareId:'NEW-GRANT'}],generate:async()=>assert.fail('Cached reasoning is not reusable after a grant change')}),e=>e.code==='PAPER_SOURCE_CHANGED');
});
