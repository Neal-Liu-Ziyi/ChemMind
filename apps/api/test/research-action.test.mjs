import test from 'node:test';
import assert from 'node:assert/strict';
import {measurementActionInput,checkMeasurementEvidence,currentResearchActionInput} from '../src/services/research-action-policy.mjs';
import {researchProgressPlanningContext} from '../src/services/research-progress-policy.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {executeNextResearchAction} from '../src/services/research-action-service.mjs';
const source={id:'literature-entry:S',kind:'literature-entry',basis:'literature',origin:'unclear',reviewVersion:0,fields:[{role:'yield-unspecified',value:'95',footnoteConflict:false}],pages:[2],label:'Source',url:'/source'};
const context={contextHash:'CTX',sourceOptions:[source],brief:{fields:{question:{value:'Which yield is comparable?'}}},formalRecords:{experimentResults:0,hypotheses:0}};
const state={stageQuestion:'Compare measurement definitions',status:'awaiting-decision',questions:[{id:'Q',text:'Which measurement?',status:'open'}],nextAction:{kind:'measurement-check',status:'proposed',questionIds:['Q'],sourceIds:[source.id],requiredInputs:'Source table',decisionRule:'Check before comparing'}};
test('local action checks actual source fields and saves explicit gaps without scientific acceptance',()=>{
 const prepared=measurementActionInput(state,context),result=checkMeasurementEvidence(prepared.input);assert.equal(result.checks.length,1);assert.ok(result.gaps.some(g=>g.code==='measurement-basis-unresolved'));assert.ok(result.gaps.some(g=>g.code==='project-observations-missing'));assert.equal(result.scientificConclusion,null);assert.equal(result.formalRecordsWritten,false);assert.equal(result.nextAction,'ask-researcher');
 assert.equal(measurementActionInput({...state,status:'stopped'},context),null);assert.equal(measurementActionInput({...state,nextAction:{...state.nextAction,status:'awaiting-input'}},context),null);assert.equal(measurementActionInput(state,{...context,sourceOptions:[]}),null);
});
test('a completed check changes the next proposal to waiting instead of endlessly checking the same inputs',()=>{
 const c={...context,sourceOptions:[{...source,measurementCheck:true}]},plan=deriveResearchProgress(c),prepared=measurementActionInput(plan,c),result=checkMeasurementEvidence(prepared.input);
 const next=deriveResearchProgress({...c,actionResults:[{id:'ACT',input_hash:prepared.inputHash,result}]});assert.equal(next.nextAction.kind,'ask-researcher');assert.equal(next.status,'awaiting-data');assert.equal(next.baseline.basis,'unknown');
});
test('worker rechecks current inputs before and after execution and does not publish stale results',async()=>{
 const prepared=measurementActionInput(state,context),job={id:'A',project_id:'P',input_hash:prepared.inputHash};let reads=0,result;
 await executeNextResearchAction({claim:async()=>job,progress:async()=>({state,context:++reads===1?context:{...context,sourceOptions:[]}}),finish:async(j,status,value)=>{result={status,value};}});assert.equal(result.status,'stale');assert.equal(result.value,null);
 let executions=0;await executeNextResearchAction({claim:async()=>job,progress:async()=>({state,context:{...context,sourceOptions:[]}}),execute:()=>{executions++;},finish:async()=>{}});assert.equal(executions,0);
});
test('only fresh plans execute and current completed checks enter chat with limited authority',()=>{
 const result=checkMeasurementEvidence(measurementActionInput(state,context).input),plan=deriveResearchProgress(context);
 const progress={version:1,state:plan,context:{...context,actionResults:[{id:'ACT',result}]},automation:{proposal:state,contextHash:'OLD'}};
 assert.equal(currentResearchActionInput(progress),null);
 assert.equal(currentResearchActionInput({...progress,requiresReview:true,automation:{proposal:state,contextHash:context.contextHash}}),null,'A fresh automatic proposal must not bypass an unreviewed saved manual plan');
 assert.ok(currentResearchActionInput({...progress,requiresReview:false,automation:{proposal:state,contextHash:context.contextHash}}));
 const chat=researchProgressPlanningContext(progress);assert.equal(chat.completedSourceChecks.length,1);assert.match(chat.completedSourceChecks[0].authority,/not a scientific conclusion/);
 assert.equal(researchProgressPlanningContext({...progress,context:{...progress.context,contextHash:'NEW'}}).completedSourceChecks.length,0);
 const noFields=checkMeasurementEvidence({...measurementActionInput(state,context).input,sources:[{...source,fields:[]}]});assert.ok(noFields.gaps.some(g=>g.code==='measurement-fields-missing'));
});
