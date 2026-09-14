import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareResearchDecision,applyResearchDecision,researchDecisionRecordHash,researchDecisionQuestionHash} from '../src/services/research-decision-policy.mjs';
import {validateResearchProgress} from '../src/services/research-progress-policy.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {researchDecisionFixture} from '../../../tests/helpers/research-decision-fixture.mjs';
const quote='Catalyst activity decreased after reuse.',source={id:'S1',documentId:'D',setId:'SET',chunkId:'C',pages:[2],title:'Study',text:quote},context={brief:{fields:{question:{value:'Compare catalyst reuse'}}},formalRecords:{experimentResults:0,hypotheses:0},sourceOptions:[{id:'L',basis:'literature',kind:'literature-entry',documentId:'D',currentSetId:'SET',label:'Study'}]};
test('decisions require distinct alternatives and current quotes, and retain unknown inputs',()=>{
 const draft=researchDecisionFixture(),decision=prepareResearchDecision(draft,[source]);assert.equal(decision.selectedKind,'read-source');assert.equal(decision.formalRecordsWritten,false);assert.equal(decision.evidence[0].chunkId,'C');
 assert.equal(prepareResearchDecision({...draft,evidence:[{sourceId:'S1',quote:'Unsupported statement about a new reaction.'}]},[source]),null);
 assert.equal(prepareResearchDecision({...draft,alternatives:[draft.alternatives[0],draft.alternatives[0]]},[source]),null);
 assert.equal(prepareResearchDecision({...draft,decisionRule:'x'.repeat(1200),stopConditions:['y'.repeat(1200)]},[source]),null);
 const state=deriveResearchProgress(context),candidate={decision,sources:context.sourceOptions};let plan=applyResearchDecision(state,candidate,context,null);assert.equal(plan.nextAction.kind,'read-source');assert.equal(plan.questions.find(q=>q.id===plan.nextAction.questionIds[0]).text,draft.focusQuestion);assert.doesNotThrow(()=>validateResearchProgress(plan,context.sourceOptions));
 const sameFocus=applyResearchDecision(state,{...candidate,decision:{...decision,id:'RDEC-other',rationale:'Another presentation of the same action.'}},context,null);assert.deepEqual(sameFocus.nextAction.questionIds,plan.nextAction.questionIds);
 plan=applyResearchDecision(state,{...candidate,decision:{...decision,missingInputs:['The relevant page is missing.']}},context,null);assert.equal(plan.nextAction.status,'awaiting-input');
 assert.equal(applyResearchDecision(state,candidate,context,{state,automation:{overrides:['nextAction']}}),state);
 assert.equal(applyResearchDecision(state,candidate,context,{state,automation:{}}),state);
});
test('model proposals cannot bypass measurement problems or approve stopping/computation',()=>{
 const state=deriveResearchProgress(context),decision=prepareResearchDecision(researchDecisionFixture({kind:'analyze-data'}),[source]),candidate={decision,sources:context.sourceOptions};
 assert.equal(applyResearchDecision(state,candidate,{...context,sourceOptions:[...context.sourceOptions,{id:'R',analysis:{checks:[{usable:false}]}}]},null),state);
 for(const selectedKind of ['compute','stop']){const plan=applyResearchDecision(state,{...candidate,decision:{...decision,selectedKind}},context,null);assert.equal(plan.nextAction.status,'awaiting-input');assert.notEqual(plan.status,'stopped');}
 assert.notEqual(researchDecisionRecordHash(context),researchDecisionRecordHash({...context,sourceOptions:[...context.sourceOptions,{id:'hypothesis:H',kind:'formal-hypothesis',version:2}]}));
 const linked={...context,sourceOptions:[{id:'hypothesis:H',kind:'formal-hypothesis',version:1,evidenceRelationHash:'support-only'}]};
 assert.notEqual(researchDecisionRecordHash(linked),researchDecisionRecordHash({...linked,sourceOptions:[{...linked.sourceOptions[0],evidenceRelationHash:'support-and-opposition'}]}));
 assert.notEqual(researchDecisionQuestionHash({id:'Q',text:'Original',status:'open'}),researchDecisionQuestionHash({id:'Q',text:'Changed',status:'open'}));
});
