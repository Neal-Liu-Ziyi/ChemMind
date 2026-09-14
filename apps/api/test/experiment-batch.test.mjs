import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeExperimentBatch,batchInputHash} from '../src/services/experiment-batch-policy.mjs';
const approval={id:'A',proposal:{proposalHash:'hash',experiment:{metrics:[{name:'Yield',basis:'isolated-yield',unit:'%'}]}},records:{total:3,experiments:[{experimentId:'E1',runId:'R1',replicate:1},{experimentId:'E2',runId:'R2',replicate:1},{experimentId:'E3',runId:'R2',replicate:2}]}};
const experiments=approval.records.experiments.map(e=>({id:e.experimentId,status:'completed',protocol:{designRun:{role:e.runId==='R1'?'baseline':'test'}}}));
const result=(id,value,extra={})=>({id:`RES-${id}`,experiment_id:id,current_version:1,provenance:{revisionId:`V-${id}`,measurementInput:{sampleId:id,recordingMode:'prospective',conditionsMode:'as-approved',actualConditions:'',metrics:[{name:'Yield',method:'assay',calibration:'curve-v1',analysisVersion:'processing-v1',...extra}]},measurementAnalysis:{checks:[{metricName:'Yield',status:'measured',normalizedValue:value,normalizedUnit:'%',normalizedLimit:null,normalizedUncertainty:null,usable:true,flags:[],...extra}]}}});
test('batch statistics separate records from causal claims and calculate descriptive replicate spread',()=>{
 const results=[result('E1',1),result('E2',3),result('E3',5)],r=analyzeExperimentBatch(approval,experiments,results),g=r.groups.find(g=>g.runId==='R2');
 assert.equal(g.mean,4);assert.ok(Math.abs(g.sampleSd-Math.SQRT2)<1e-12);assert.equal(r.groups.find(g=>g.runId==='R1').sampleSd,null);assert.equal(r.comparisons[0].difference,3);assert.equal(r.comparisons[0].unit,'percentage-points');assert.equal(r.hypothesesChanged,false);
 assert.equal(r.comparisons[0].uncertainty.test.sampleSd,g.sampleSd);assert.deepEqual(r.comparisons[0].uncertainty.reasons,['insufficient-replicates']);assert.equal(r.comparisons[0].uncertainty.confidenceInterval,null);assert.equal(g.completeNumericCoverage,true);
 assert.notEqual(batchInputHash(approval,experiments,results),batchInputHash(approval,experiments,[...results.slice(0,2),{...results[2],current_version:2}]));
});
test('batch reports retain small replicate differences on a large signal without changing source values',()=>{
 const values=[result('E1',1e16),result('E2',1e16),result('E3',1e16+2)];for(const r of values){r.provenance.measurementInput.metrics[0].name='Signal';r.provenance.measurementAnalysis.checks[0].metricName='Signal';r.provenance.measurementAnalysis.checks[0].normalizedUnit='counts';}
 const signalApproval={...approval,proposal:{...approval.proposal,experiment:{metrics:[{name:'Signal',basis:'other',unit:'counts'}]}}},report=analyzeExperimentBatch(signalApproval,experiments,values),group=report.groups.find(g=>g.runId==='R2');
 assert.equal(report.version,'descriptive-batch-v3');assert.ok(Math.abs(group.sampleSd-Math.SQRT2)<1e-14);assert.deepEqual(group.rows.map(r=>r.value),[1e16,1e16+2]);assert.equal(report.comparisons[0].uncertainty.test.sampleSd,group.sampleSd);assert.equal(report.comparisons[0].uncertainty.statisticalInference,'not-performed');
});
test('non-detections are not zero and incompatible methods cannot silently form one mean',()=>{
 let r=analyzeExperimentBatch(approval,experiments,[result('E1',0),result('E2',null,{status:'not-detected',normalizedLimit:0.2}),result('E3',4)]);
 const g=r.groups.find(g=>g.runId==='R2');assert.equal(g.mean,4);assert.equal(g.count,1);assert.equal(g.notDetected,1);assert.equal(r.comparisons.length,0);
 r=analyzeExperimentBatch(approval,experiments,[result('E1',1),result('E2',3),result('E3',5,{method:'different assay'})]);assert.equal(r.groups.filter(g=>g.runId==='R2').length,2);assert.ok(r.issues.some(i=>i.reason==='incompatible-measurement-definitions'));
});
test('withdrawn groups close waiting without turning missing observations into negatives',()=>{
 const r=analyzeExperimentBatch(approval,experiments.map(e=>({...e,status:'withdrawn'})),[]);assert.equal(r.state,'closed-no-data');assert.equal(r.statuses.pending,0);assert.equal(r.groups.length,0);assert.equal(r.statuses.withdrawn,3);
});
test('comparison context exposes planned coverage, reused identities and reported uncertainty without inferring independence',()=>{
 const baseline=result('E1',1),a=result('E2',3,{normalizedUncertainty:.5}),b=result('E3',5);a.provenance.measurementInput.sampleId=' shared ';b.provenance.measurementInput.sampleId='shared';baseline.provenance.measurementInput.sampleId='shared';
 const report=analyzeExperimentBatch(approval,experiments,[baseline,a,b]),u=report.comparisons[0].uncertainty;
 assert.deepEqual(u.sharedSampleIds,['shared']);assert.ok(u.reasons.includes('within-group-sample-reuse'));assert.ok(u.reasons.includes('between-group-sample-reuse'));assert.ok(u.reasons.includes('reported-uncertainty-not-propagated'));assert.equal(u.test.distinctSamples,1);assert.deepEqual(u.test.reportedUncertaintyRange,{min:.5,max:.5});assert.equal(u.statisticalInference,'not-performed');
 const partial=analyzeExperimentBatch(approval,experiments,[baseline,a]).comparisons[0].uncertainty;assert.equal(partial.test.plannedCount,2);assert.equal(partial.test.numericCount,1);assert.equal(partial.test.completeNumericCoverage,false);assert.ok(partial.reasons.includes('planned-replicates-incomplete'));
 const missing=result('E3',5);missing.provenance.measurementInput.sampleId='';assert.ok(analyzeExperimentBatch(approval,experiments,[baseline,a,missing]).comparisons[0].uncertainty.reasons.includes('sample-identity-missing'));
});
