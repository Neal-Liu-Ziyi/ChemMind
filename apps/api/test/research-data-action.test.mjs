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
test('local result handoff retains comparison spread and explicitly flags reused sample identities',()=>{
 const prepared=resultAnalysisInput(state,context),uncertainty={version:'comparison-uncertainty-v1',test:{sampleSd:4,plannedCount:3,numericCount:2},baseline:{sampleSd:2,plannedCount:3,numericCount:3},reasons:['planned-replicates-incomplete','between-group-sample-reuse'],sharedSampleIds:['S1'],statisticalInference:'not-performed',confidenceInterval:null};
 const batch={approvalId:'A',inputHash:'H',report:{statuses:{pending:1,withdrawn:0,unavailable:0},groups:[{count:2}],issues:[],comparisons:[{difference:.1,uncertainty}]}};
 const analysis=analyzeResearchResults({...prepared.input,batches:[batch]});assert.deepEqual(analysis.comparisons[0].uncertainty,uncertainty);assert.ok(analysis.gaps.some(g=>g.code==='comparison-uncertainty-limits'&&g.detail.includes('共享样品')));assert.equal(analysis.formalRecordsWritten,false);
});
