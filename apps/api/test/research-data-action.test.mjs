import test from 'node:test';
import assert from 'node:assert/strict';
import {compareResearchActions} from '../src/services/research-action-comparison.mjs';
import {resultAnalysisInput,analyzeResearchResults} from '../src/services/research-data-action.mjs';
const result={id:'result:R:v1',recordId:'R',kind:'experiment-result',version:1,analysis:{checks:[{basis:'other',normalizedValue:null,normalizedUnit:'a.u.',status:'not-detected',usable:false}],requiresReconciliation:false}};
const state={stageQuestion:'Distinguish explanations',status:'awaiting-decision',questions:[{id:'Q',text:'How do current results differ?',status:'open'}],nextAction:{kind:'analyze-data',status:'proposed',questionIds:['Q'],sourceIds:[result.id],rationale:'Inspect current results'}};
const context={contextHash:'C1',sourceOptions:[result],batchReports:[]};
test('action comparison exposes prerequisites without fabricating information gain',()=>{
 const comparison=compareResearchActions(state,context);assert.equal(comparison.options.find(o=>o.kind==='analyze-data').available,false);assert.equal(comparison.options.find(o=>o.kind==='measurement-check').available,true);assert.match(comparison.authority,/no calibrated/);
 const stopped=compareResearchActions({...state,status:'stopped',decisionNote:'Waiting for repaired measurement.'},context);assert.equal(stopped.selectedKind,null);assert.ok(stopped.options.every(o=>o.status==='paused'));
});
test('local analysis retains ND and invalidity and cannot become a scientific conclusion',()=>{
 const prepared=resultAnalysisInput(state,context),analysis=analyzeResearchResults(prepared.input);assert.equal(analysis.checks[0].metrics[0].value,'not-detected');assert.equal(analysis.nextAction,'measurement-check');assert.equal(analysis.scientificConclusion,null);assert.equal(analysis.formalRecordsWritten,false);assert.equal(analysis.comparisons.length,0);
 assert.equal(resultAnalysisInput({...state,status:'stopped'},context),null);assert.equal(resultAnalysisInput({...state,nextAction:{...state.nextAction,status:'awaiting-input'}},context),null);assert.equal(resultAnalysisInput(state,{...context,sourceOptions:[]}),null);
 assert.notEqual(resultAnalysisInput(state,{...context,contextHash:'C2'}).inputHash,prepared.inputHash);
 assert.equal(resultAnalysisInput({...state,nextAction:{...state.nextAction,rationale:'A differently phrased presentation'}},context).inputHash,prepared.inputHash);
});
