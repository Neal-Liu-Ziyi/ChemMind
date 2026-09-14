import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyResearchProgress,validateResearchProgress,presentResearchProgress,researchProgressPlanningContext} from '../src/services/research-progress-policy.mjs';
import {localEntityPlan} from '../src/services/chemical-entity-policy.mjs';
import {selectReactionEvidence,explicitReactionMatch} from '../src/services/reaction-pair-policy.mjs';
import {deriveResearchProgress,mergeAutomaticProgress,manualProgressOverrides} from '../src/services/research-progress-automation.mjs';
const options=[{id:'literature:L1',basis:'literature'},{id:'result:R1',basis:'observed'}];
test('an existing experiment draft cannot hide invalid measurements or unreconciled results',()=>{
 const context={brief:{fields:{}},formalRecords:{experimentResults:1,hypotheses:0},sourceOptions:[{id:'result:R1',kind:'experiment-result',basis:'observed',analysis:{summary:'Measurement requires review.',nextAction:'analyze-data',checks:[{usable:false}]}}],experimentDraft:{version:2,objective:'A prepared next experiment',status:'passed',sourceIds:[]}};
 assert.equal(deriveResearchProgress(context).nextAction.kind,'measurement-check');
 context.sourceOptions[0].analysis.checks[0].usable=true;context.sourceOptions[0].analysis.requiresReconciliation=true;
 assert.equal(deriveResearchProgress(context).nextAction.kind,'analyze-data');
 context.sourceOptions[0].analysis.requiresReconciliation=false;
 assert.equal(deriveResearchProgress(context).nextAction.kind,'propose-experiment');
});
test('automatic progress proposes evidence-driven work without inventing a baseline or resolving questions',()=>{
 const context={brief:{fields:{question:{value:'Compare conversion and recovery'}}},formalRecords:{experimentResults:0,hypotheses:0},sourceOptions:[]};
 assert.equal(deriveResearchProgress(context).nextAction.kind,'ask-researcher');
 context.sourceOptions=[{id:'citation:job:S1',kind:'literature-citation',basis:'literature',label:'Paper'}];
 assert.equal(validateResearchProgress(deriveResearchProgress(context),context.sourceOptions).nextAction.kind,'read-source');
 context.sourceOptions.push({id:'result:R1',kind:'experiment-result',basis:'observed',label:'Contradictory outcome'});context.formalRecords.experimentResults=1;
 const result=validateResearchProgress(deriveResearchProgress(context),context.sourceOptions);
 assert.equal(result.nextAction.kind,'analyze-data');assert.equal(result.baseline.basis,'unknown');assert.equal(result.questions[0].status,'open');assert.deepEqual(result.nextAction.sourceIds,['result:R1']);
});
test('automation preserves legacy and manually corrected plans and maintains question dependencies',()=>{
 const manual=fixturePlan(),proposal={...manual,status:'planning',stageQuestion:'New question',nextAction:null};
 assert.deepEqual(mergeAutomaticProgress({state:manual,automation:{}},proposal).state,manual);
 const current={state:manual,automation:{overrides:[]}};
 assert.equal(mergeAutomaticProgress(current,proposal).state.stageQuestion,'New question');
 const changed={...manual,questions:[{...manual.questions[0],text:'My correction'}]};
 const overrides=manualProgressOverrides(current,changed);assert.deepEqual(overrides,['questions']);
 const merged=mergeAutomaticProgress({state:changed,automation:{overrides}},proposal).state;
 assert.equal(merged.questions[0].text,'My correction');assert.equal(merged.nextAction.id,manual.nextAction.id);assert.equal(merged.status,manual.status);
});
export function fixturePlan(){return {...emptyResearchProgress(),stageQuestion:'Separate conversion and work-up loss.',status:'awaiting-data',questions:[{id:'Q-baseline',text:'Is the measurement basis established?',status:'open',priority:'high',resolution:'',sourceIds:[]}],hypotheses:[{id:'H-conversion',statement:'Conversion may be incomplete.',status:'draft',prediction:'Compare reviewed reaction and recovery measurements.',questionIds:['Q-baseline'],sourceIds:[]},{id:'H-workup',statement:'Product may be lost during work-up.',status:'draft',prediction:'Compare product before and after work-up on one basis.',questionIds:['Q-baseline'],sourceIds:[]}],nextAction:{id:'A-data',kind:'measurement-check',status:'awaiting-input',questionIds:['Q-baseline'],rationale:'No comparable observed baseline exists.',requiredInputs:'Reviewed measurements and their definitions.',decisionRule:'Stay uncertain without comparable measurements.',sourceIds:[]}};}
test('initial research cycle stays a plan and cannot turn literature or simulation into an observed baseline',()=>{
 const plan=fixturePlan();assert.equal(validateResearchProgress(plan,options).hypotheses[0].status,'draft');
 for(const sourceIds of [[],['literature:L1']])assert.throws(()=>validateResearchProgress({...plan,baseline:{description:'80%',basis:'observed',sourceIds}},options),/observed baseline/);
 assert.equal(validateResearchProgress({...plan,baseline:{description:'Synthetic software fixture',basis:'simulated',sourceIds:[]}},options).baseline.basis,'simulated');
});
test('manual goals, measurement waits, predictions and stop decisions control automatic proposals',()=>{
 const context={brief:{fields:{question:{value:'Old project goal'}}},formalRecords:{experimentResults:0,hypotheses:0},sourceOptions:[{id:'literature:L1',basis:'literature'}]};
 const state=fixturePlan();state.stageQuestion='Corrected stage objective';
 const proposal=validateResearchProgress(deriveResearchProgress(context,{state,automation:{}}),context.sourceOptions);
 assert.equal(proposal.stageQuestion,state.stageQuestion);assert.equal(proposal.nextAction.kind,'measurement-check');assert.equal(proposal.status,'awaiting-data');assert.deepEqual(proposal.nextAction.questionIds,['Q-baseline']);
 const statusOnly=deriveResearchProgress(context,{state,automation:{overrides:['status']}});assert.equal(statusOnly.status,'awaiting-data');assert.equal(statusOnly.nextAction.status,'awaiting-input');
 const stopped=deriveResearchProgress(context,{state:{...state,status:'stopped',decisionNote:'Stop until equipment is repaired'},automation:{}});
 assert.equal(stopped.nextAction,null);assert.equal(stopped.status,'stopped');
 const inferred=deriveResearchProgress(context,{state,automation:{overrides:['questions','hypotheses','stageQuestion']}});
 assert.match(inferred.nextAction.rationale,/measurement basis/);assert.match(inferred.nextAction.decisionRule,/Compare reviewed reaction/);
 const resolved={...state,questions:[{...state.questions[0],status:'resolved',sourceIds:['literature:L1'],resolution:'Reviewed source'}],nextAction:null};
 assert.equal(deriveResearchProgress(context,{state:resolved,automation:{}}).nextAction,null);
 const lost={...state,nextAction:{...state.nextAction,status:'ready',sourceIds:['unavailable']}};
 assert.equal(deriveResearchProgress(context,{state:lost,automation:{}}).status,'blocked');
});
test('resolution requires current-project evidence and rationale; next actions target open questions',()=>{
 const p=fixturePlan();p.questions[0].status='resolved';assert.throws(()=>validateResearchProgress(p,options),/Resolving/);
 p.questions[0].resolution='Reviewed measurement';p.questions[0].sourceIds=['foreign'];assert.throws(()=>validateResearchProgress(p,options),/unavailable/);
 p.questions[0].sourceIds=['result:R1'];assert.throws(()=>validateResearchProgress(p,options),/open question/);
 p.nextAction=null;assert.equal(validateResearchProgress(p,options).questions[0].status,'resolved');
});
test('context changes and retired sources mark a persisted plan for review',()=>{
 const p=fixturePlan();p.baseline.sourceIds=['result:R1'];p.baseline.basis='observed';
 const row={version:1,state:p,context_hash:'old'};
 const changed=presentResearchProgress(row,{project:{id:'P'},contextHash:'new',sourceOptions:[]});
 assert.equal(changed.effectiveStatus,'needs-review');assert.deepEqual(changed.unavailableSourceIds,['result:R1']);assert.equal(row.state.status,'awaiting-data');
});
test('ready actions need decision criteria; arbitrary execution and extra confidence fields are rejected',()=>{
 const p=fixturePlan();p.status='ready';assert.throws(()=>validateResearchProgress(p,options),/ready/);
 p.nextAction.status='ready';p.nextAction.decisionRule='';assert.throws(()=>validateResearchProgress(p,options),/criteria/);
 p.nextAction.status='completed';assert.throws(()=>validateResearchProgress(p,options),/action status/);
 assert.throws(()=>validateResearchProgress({...fixturePlan(),confidence:0.99},options),/Invalid research/);
});
test('chat receives a planning-labelled view rather than a new scientific observation',()=>{
 const view=presentResearchProgress({version:1,state:fixturePlan(),context_hash:'same'},{project:{id:'P'},contextHash:'same',sourceOptions:[]});
 const context=researchProgressPlanningContext(view);assert.match(context.authority,/unverified/);assert.equal(context.baseline.basis,'unknown');assert.equal(context.workingHypotheses.length,2);assert.equal(context.nextAction.status,'awaiting-input');assert.equal(context.context,undefined);
});
test('chat planning preserves recorded contrary relationships and discloses bounded omissions',()=>{
 const sourceOptions=Array.from({length:20},(_,i)=>({id:`hypothesis:H${i}`,kind:'formal-hypothesis',version:2,label:'Recorded hypothesis',statement:'A hypothesis, not an established conclusion.',status:'active',evidenceRelationHash:`HASH${i}`,evidenceRelationCounts:{supporting:4,opposing:3,context:1},evidenceRelations:Array.from({length:8},(_,j)=>({linkId:`L${i}-${j}`,evidenceId:`E${j}`,title:'Recorded evidence',relationship:j%2?'supporting':'opposing',rationale:'A recorded reason.'})),omittedEvidenceRelations:0}));
 const view=presentResearchProgress({version:1,state:fixturePlan(),context_hash:'same'},{project:{id:'P'},contextHash:'same',sourceOptions});
 const context=researchProgressPlanningContext(view);
 assert.ok(context.formalHypotheses.length);assert.ok(context.omittedFormalHypotheses>0);
 assert.ok(context.formalHypotheses.every(h=>h.evidenceRelations.some(r=>r.relationship==='opposing')&&h.omittedRelations===2));
 assert.match(context.formalHypotheses[0].authority,/not newly verified/);
 assert.equal(context.formalHypotheses[0].version,2);
});
test('real-source acceptance seeds preserve reaction identity, quotes and physical pages',()=>{
 const baseline=JSON.parse(readFileSync(new URL('../../../tests/fixtures/research-foundation-baseline.json',import.meta.url),'utf8'));
 assert.equal(baseline.reviewStatus,'awaiting-researcher-review');
 for(const c of baseline.realLiteratureCases){const plan=localEntityPlan(c.question);const cards=[{documentId:c.id,title:c.title,setId:c.id,excerpts:[{chunkId:c.id,kind:'paragraph',ordinal:0,pages:[c.page],text:c.quote,members:[],contextMembers:[]}]}];const selected=selectReactionEvidence(cards,plan);const result=explicitReactionMatch(selected.sources[0],plan);assert.equal(result.status,'confirmed');assert.equal(result.evidence[0].quote,c.quote);assert.deepEqual(result.evidence[0].pages,[c.page]);}
});
