import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeExperimentBatch,batchInputHash} from '../src/services/experiment-batch-policy.mjs';
const approval={id:'A',proposal:{proposalHash:'hash',experiment:{metrics:[{name:'Yield',basis:'isolated-yield',unit:'%'}]}},records:{total:3,experiments:[{experimentId:'E1',runId:'R1',replicate:1},{experimentId:'E2',runId:'R2',replicate:1},{experimentId:'E3',runId:'R2',replicate:2}]}};
const experiments=approval.records.experiments.map(e=>({id:e.experimentId,status:'completed',protocol:{designRun:{role:e.runId==='R1'?'baseline':'test'}}}));
const result=(id,value,extra={})=>({id:`RES-${id}`,experiment_id:id,current_version:1,provenance:{revisionId:`V-${id}`,measurementInput:{sampleId:id,recordingMode:'prospective',conditionsMode:'as-approved',actualConditions:'',metrics:[{name:'Yield',method:'assay',calibration:'curve-v1',analysisVersion:'processing-v1',...extra}]},measurementAnalysis:{checks:[{metricName:'Yield',status:'measured',normalizedValue:value,normalizedUnit:'%',normalizedLimit:null,normalizedUncertainty:null,usable:true,flags:[],...extra}]}}});
test('batch statistics separate records from causal claims and calculate descriptive replicate spread',()=>{
 const results=[result('E1',1),result('E2',3),result('E3',5)],r=analyzeExperimentBatch(approval,experiments,results),g=r.groups.find(g=>g.runId==='R2');
 assert.equal(g.mean,4);assert.ok(Math.abs(g.sampleSd-Math.SQRT2)<1e-12);assert.equal(r.groups.find(g=>g.runId==='R1').sampleSd,null);assert.equal(r.comparisons[0].difference,3);assert.equal(r.comparisons[0].unit,'percentage-points');assert.equal(r.hypothesesChanged,false);
 assert.notEqual(batchInputHash(approval,experiments,results),batchInputHash(approval,experiments,[...results.slice(0,2),{...results[2],current_version:2}]));
});
test('non-detections are not zero and incompatible methods cannot silently form one mean',()=>{
 let r=analyzeExperimentBatch(approval,experiments,[result('E1',0),result('E2',null,{status:'not-detected',normalizedLimit:0.2}),result('E3',4)]);
 const g=r.groups.find(g=>g.runId==='R2');assert.equal(g.mean,4);assert.equal(g.count,1);assert.equal(g.notDetected,1);assert.equal(r.comparisons.length,0);
 r=analyzeExperimentBatch(approval,experiments,[result('E1',1),result('E2',3),result('E3',5,{method:'different assay'})]);assert.equal(r.groups.filter(g=>g.runId==='R2').length,2);assert.ok(r.issues.some(i=>i.reason==='incompatible-measurement-definitions'));
});
test('withdrawn groups close waiting without turning missing observations into negatives',()=>{
 const r=analyzeExperimentBatch(approval,experiments.map(e=>({...e,status:'withdrawn'})),[]);assert.equal(r.state,'closed-no-data');assert.equal(r.statuses.pending,0);assert.equal(r.groups.length,0);assert.equal(r.statuses.withdrawn,3);
});
