import {experimentHash} from './workspace-experiment-policy.mjs';
export const BATCH_ANALYSIS_VERSION='descriptive-batch-v2';
const normalize=s=>String(s||'').trim().replace(/\s+/g,' ');
export function batchInputHash(approval,experiments,results){return experimentHash({version:BATCH_ANALYSIS_VERSION,proposalHash:approval.proposal.proposalHash,identities:approval.records.experiments,experiments:experiments.map(e=>({id:e.id,status:e.status,withdrawal:e.withdrawal||null})),results:results.map(r=>({id:r.id,experimentId:r.experiment_id,version:r.current_version,provenance:r.provenance}))});}
export function analyzeExperimentBatch(approval,experiments,results){
 const byExperiment=new Map(experiments.map(e=>[e.id,e])),byResult=new Map(results.map(r=>[r.experiment_id,r]));
 const plannedByRun=new Map();for(const e of approval.records.experiments)plannedByRun.set(e.runId,(plannedByRun.get(e.runId)||0)+1);
 const statuses={planned:approval.records.total,recorded:0,pending:0,withdrawn:0,unavailable:0},rows=[],groups=new Map(),issues=[];
 for(const identity of approval.records.experiments){
  const e=byExperiment.get(identity.experimentId),result=byResult.get(identity.experimentId);
  if(!e){statuses.unavailable++;issues.push({experimentId:identity.experimentId,reason:'experiment-unavailable'});continue;}
  if(e.status==='withdrawn'){statuses.withdrawn++;continue;}
  if(!result){statuses.pending++;continue;}
  statuses.recorded++;const input=result.provenance.measurementInput,analysis=result.provenance.measurementAnalysis;
  if(!input||!analysis){issues.push({experimentId:e.id,reason:'unsupported-result-contract'});continue;}
  for(const definition of approval.proposal.experiment.metrics){
   const m=input.metrics.find(m=>m.name===definition.name),check=analysis.checks.find(c=>c.metricName===definition.name);
   if(!m||!check){issues.push({experimentId:e.id,metricName:definition.name,reason:'measurement-missing'});continue;}
   const compatibility={metricName:definition.name,basis:definition.basis,unit:check.normalizedUnit,method:normalize(m.method),calibration:normalize(m.calibration),analysisVersion:normalize(m.analysisVersion),recordingMode:input.recordingMode,conditionsMode:input.conditionsMode,actualConditions:input.conditionsMode==='as-approved'?'':normalize(input.actualConditions)};
   const signature=experimentHash(compatibility),key=`${identity.runId}:${signature}`;
   const row={experimentId:e.id,resultId:result.id,resultVersion:result.current_version,revisionId:result.provenance.revisionId,runId:identity.runId,replicate:identity.replicate,sampleId:input.sampleId,metricName:definition.name,status:check.status,value:check.normalizedValue,unit:check.normalizedUnit,detectionLimit:check.normalizedLimit,reportedUncertainty:check.normalizedUncertainty,usable:check.usable,flags:check.flags,recordingMode:input.recordingMode};rows.push(row);
   if(!groups.has(key))groups.set(key,{key,runId:identity.runId,role:e.protocol.designRun.role,compatibility,signature,rows:[]});groups.get(key).rows.push(row);
  }
 }
 const summaries=[...groups.values()].map(g=>{
  const numeric=g.rows.filter(r=>r.usable&&r.status==='measured'&&typeof r.value==='number'&&Number.isFinite(r.value)),values=numeric.map(r=>r.value),scale=Math.max(...values.map(Math.abs),0)||1,scaled=values.map(v=>v/scale),scaledMean=values.length?scaled.reduce((a,b)=>a+b,0)/values.length:null,mean=scaledMean===null?null:scaledMean*scale;
  const spread=values.length>1?Math.sqrt(scaled.reduce((n,v)=>n+(v-scaledMean)**2,0)/(values.length-1))*scale:null;
  const sd=spread===null||Number.isFinite(spread)?spread:null;
  if(spread!==null&&!Number.isFinite(spread))issues.push({reason:'numeric-range-exceeded'});
  const sampleIds=numeric.map(r=>normalize(r.sampleId)),known=sampleIds.filter(Boolean),uncertainties=numeric.map(r=>r.reportedUncertainty).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
  return {...g,count:numeric.length,mean,sampleSd:sd,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null,plannedCount:plannedByRun.get(g.runId)||0,recordedCount:g.rows.length,completeNumericCoverage:numeric.length===(plannedByRun.get(g.runId)||0),missingSampleIdentities:sampleIds.length-known.length,sampleIdentities:[...new Set(known)],reportedUncertaintyCount:uncertainties.length,reportedUncertaintyRange:uncertainties.length?{min:Math.min(...uncertainties),max:Math.max(...uncertainties)}:null,aggregationBasis:'numeric measurement records; independent experimental units not established',notDetected:g.rows.filter(r=>r.status==='not-detected').length,invalid:g.rows.filter(r=>!r.usable).length,distinctSamples:new Set(known).size,repeatedSampleIdentity:new Set(known).size<known.length,comparisonEligible:g.compatibility.conditionsMode==='as-approved'&&numeric.length>0&&numeric.length===g.rows.length};
 });
 const comparisons=[];
 for(const g of summaries.filter(g=>g.role==='test'&&g.comparisonEligible))for(const b of summaries.filter(b=>b.role==='baseline'&&b.comparisonEligible&&b.signature===g.signature)){const difference=g.mean-b.mean;if(!Number.isFinite(difference)){issues.push({reason:'numeric-range-exceeded'});continue;}comparisons.push({metricName:g.compatibility.metricName,unit:g.compatibility.unit==='%'?'percentage-points':g.compatibility.unit,runId:g.runId,baselineRunId:b.runId,difference,count:g.count,baselineCount:b.count,groupKey:g.key,baselineKey:b.key,uncertainty:comparisonUncertainty(g,b),interpretation:'descriptive difference only; not statistical significance or causality'});}
 const strata=new Map();for(const g of summaries){const k=`${g.runId}:${g.compatibility.metricName}`;strata.set(k,(strata.get(k)||0)+1);}
 if([...strata.values()].some(n=>n>1))issues.push({reason:'incompatible-measurement-definitions'});
 if(summaries.some(g=>g.repeatedSampleIdentity))issues.push({reason:'repeated-sample-identity'});
 if(summaries.some(g=>g.missingSampleIdentities))issues.push({reason:'sample-identity-missing'});
 if(summaries.some(g=>!g.compatibility.analysisVersion))issues.push({reason:'processing-version-unrecorded'});
 if(summaries.some(g=>g.compatibility.conditionsMode!=='as-approved'))issues.push({reason:'conditions-not-matched'});
 if(summaries.some(g=>g.invalid))issues.push({reason:'measurement-quality-gaps'});
 if(rows.some(r=>r.reportedUncertainty!=null))issues.push({reason:'measurement-uncertainty-not-propagated'});
 if(summaries.some(g=>g.notDetected))issues.push({reason:'non-detections-not-imputed'});
 if(statuses.withdrawn)issues.push({reason:'withdrawn-groups-limit-coverage'});
 const state=statuses.pending?'awaiting-results':statuses.recorded===0?'closed-no-data':!summaries.length?'needs-measurement-review':statuses.withdrawn||statuses.unavailable?'closed-partial':'ready-for-interpretation';
 return {version:BATCH_ANALYSIS_VERSION,approvalId:approval.id,proposalHash:approval.proposal.proposalHash,state,statuses,groups:summaries,comparisons,issues,sourceRevisions:rows.map(r=>({resultId:r.resultId,version:r.resultVersion,revisionId:r.revisionId,experimentId:r.experimentId})),authority:'descriptive statistics from current reviewed measurements; no automatic scientific conclusion',hypothesesChanged:false,modelCalls:0};
}

function comparisonUncertainty(test,baseline){
 const summarize=g=>({mean:g.mean,sampleSd:g.sampleSd,min:g.min,max:g.max,numericCount:g.count,distinctSamples:g.distinctSamples,plannedCount:g.plannedCount,completeNumericCoverage:g.completeNumericCoverage,repeatedSampleIdentity:g.repeatedSampleIdentity,missingSampleIdentities:g.missingSampleIdentities,reportedUncertaintyCount:g.reportedUncertaintyCount,reportedUncertaintyRange:g.reportedUncertaintyRange});
 const sharedSampleIds=test.sampleIdentities.filter(id=>baseline.sampleIdentities.includes(id)),reasons=[];
 if(test.count<2||baseline.count<2)reasons.push('insufficient-replicates');
 if(test.count>=2&&test.sampleSd===null||baseline.count>=2&&baseline.sampleSd===null)reasons.push('replicate-spread-unavailable');
 if(!test.completeNumericCoverage||!baseline.completeNumericCoverage)reasons.push('planned-replicates-incomplete');
 if(test.repeatedSampleIdentity||baseline.repeatedSampleIdentity)reasons.push('within-group-sample-reuse');
 if(sharedSampleIds.length)reasons.push('between-group-sample-reuse');
 if(test.missingSampleIdentities||baseline.missingSampleIdentities)reasons.push('sample-identity-missing');
 if(test.reportedUncertaintyCount||baseline.reportedUncertaintyCount)reasons.push('reported-uncertainty-not-propagated');
 return {version:'comparison-uncertainty-v1',unit:test.compatibility.unit,test:summarize(test),baseline:summarize(baseline),sharedSampleIds,reasons,independence:'not-established-from-sample-identifiers',statisticalInference:'not-performed',confidenceInterval:null,decisionScope:'Descriptive variation and coverage only. Do not rank scientific improvement from the mean difference alone.'};
}
