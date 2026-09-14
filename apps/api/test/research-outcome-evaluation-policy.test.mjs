import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateResearchOutcome,captureResearchOutcome} from '../src/services/research-outcome-evaluation-policy.mjs';
const before={stageQuestion:'Compare conversion and work-up loss.',status:'awaiting-data',questions:[{id:'Q',status:'open'}],nextAction:{kind:'read-source'},decisionNote:'Need evidence',evidenceCount:2,hypothesisCount:2,evidence:[{id:'E1'},{id:'E2'}],hypotheses:[{id:'H1'},{id:'H2'}],results:[],actions:[]};
test('outcome evaluation retains before/after evidence chain without inventing success scores',()=>{const after={...before,status:'awaiting-decision',questions:[{id:'Q',status:'resolved'}],nextAction:{kind:'analyze-data',requiredInputs:'Current results',decisionRule:'Compare matched records'},decisionNote:'Received contrary evidence',evidenceCount:3,hypothesisCount:3,evidence:[...before.evidence,{id:'E3'}],results:[{id:'R1'}],actions:[{id:'A1',state:'completed'}]};const r=evaluateResearchOutcome(before,after);assert.equal(r.question.resolvedAfter,1);assert.equal(r.learning.newResultCount,1);assert.equal(r.learning.newEvidenceCount,1);assert.equal(r.execution.completedActionCount,1);assert.equal(r.metrics.decisionUsefulness,null);assert.equal(r.researcherBaseline.provided,false);assert.equal(r.authority.includes('not a scientific conclusion'),true);assert.match(r.evaluationHash,/^sha256:/);});
test('stale and waiting actions remain visible as boundaries',()=>{const r=evaluateResearchOutcome(before,{...before,status:'blocked',actions:[{id:'A1',state:'stale',resultCurrent:false}],nextAction:null});assert.equal(r.execution.staleActionCount,1);assert.equal(r.execution.stoppedOrWaiting,true);assert.equal(r.next.action,null);});
test('same-count evidence replacement is new evidence, while result correction is a revision',()=>{
 const old={...before,results:[{id:'R1',version:1}]},next={...before,evidence:[{id:'E2'},{id:'E3'}],results:[{id:'R1',version:2}]};
 const r=evaluateResearchOutcome(old,next);assert.equal(r.learning.newEvidenceCount,1);assert.equal(r.learning.newResultCount,0);assert.equal(r.learning.revisedResultCount,1);
});
test('bounded source lists and missing legacy snapshots cannot imply complete change counts',()=>{
 const c={contextHash:'C',formalRecords:{evidence:101,hypotheses:2,experimentResults:0},sourceOptions:[{kind:'evidence',recordId:'E1'}],actionResults:[]};
 const s=captureResearchOutcome(before,c);assert.equal(s.coverage.evidenceComplete,false);
 assert.equal(evaluateResearchOutcome(s,s).learning.newEvidenceCount,null);
 before.questions[0].status='resolved';assert.equal(s.questions[0].status,'open');before.questions[0].status='open';
});
