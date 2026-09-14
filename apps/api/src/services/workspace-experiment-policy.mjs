import crypto from 'node:crypto';
import {scanForSensitiveData} from '@auto-r/agent';
import {checkExperimentalDesign} from '@auto-r/contracts/experiment-design';
import {auditResearchModeStrategy} from './research-mode-strategy-policy.mjs';
const canonical=v=>v instanceof Date?v.toISOString():Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const experimentHash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const materialFields=c=>({project:c.project,brief:c.brief,intake:c.intake,stageGoal:c.stageGoal,reviewId:c.reviewId,hypotheses:c.hypotheses?.map(h=>[h.id,h.definitionVersion??h.version,h.statement,h.status==='retired']),hypothesisRelations:c.hypotheses?.map(h=>[h.id,h.evidenceRelationHash||null]),sourceRecords:c.sourceRecords,sourcesAvailable:c.sourcesAvailable,sourceAnnotations:c.sourceAnnotations,sourceCutoffViolated:c.sourceCutoffViolated});
export const experimentMaterialHash=c=>experimentHash(materialFields(c));
export function experimentMaterialChanges(before,after){
 const a=materialFields(before),b=materialFields(after);
 return Object.keys(b).filter(key=>experimentHash({value:a[key]})!==experimentHash({value:b[key]})).map(key=>{
  const previousBindingMissing=key==='hypothesisRelations'&&(before.hypotheses||[]).some(h=>!Object.hasOwn(h,'evidenceRelationHash'))||key==='sourceRecords'&&(before.sourceRecords||[]).some(r=>!Object.hasOwn(r,'sourceFingerprint'));
  let comparable=b[key];
  if(key==='sourceRecords'&&previousBindingMissing)comparable=(after.sourceRecords||[]).map(record=>{const old=(before.sourceRecords||[]).find(r=>r.id===record.id),copy={...record};if(old&&!Object.hasOwn(old,'sourceFingerprint'))delete copy.sourceFingerprint;return copy;});
  if(key==='hypothesisRelations'&&previousBindingMissing)comparable=(b[key]||[]).map(([id,hash])=>{const old=(before.hypotheses||[]).find(h=>h.id===id);return [id,old&&!Object.hasOwn(old,'evidenceRelationHash')?null:hash];});
  return {key,previousBindingMissing,knownContentChanged:experimentHash({value:a[key]})!==experimentHash({value:comparable})};
 });
}
const text=(s,max=1200)=>typeof s==='string'&&s.length<=max;
const strings=(v,max=12)=>Array.isArray(v)&&v.length<=max&&v.every(s=>text(s));
export function validateExperimentDraft(input){
 if(!input||typeof input!=='object'||JSON.stringify(input).length>60000||!scanForSensitiveData(input).safe)throw new Error('Invalid experiment draft');
 const fields=['objective','researchMode','hypothesisIds','strategy','strategyRationale','modeRationale','design','controls','metrics','decisionCriteria','prerequisites','stopConditions','safetyBoundaries'];
 if(Object.keys(input).some(k=>!fields.includes(k))||!text(input.objective,2000)||!['reaction-optimization','reaction-discovery','mechanism','undetermined'].includes(input.researchMode)||!['conceptual','single-factor','factorial','adaptive','replication'].includes(input.strategy)||!text(input.strategyRationale)||!text(input.modeRationale)||!strings(input.hypothesisIds,4))throw new Error('Invalid experiment scope');
 for(const field of ['controls','prerequisites','stopConditions','safetyBoundaries'])if(!strings(input[field]))throw new Error(`Invalid ${field}`);
 if(!Array.isArray(input.metrics)||input.metrics.length>6||input.metrics.some(m=>!m||!['name','basis','unit','method','calibration','goal','target'].every(k=>text(m[k]))))throw new Error('Invalid metric fields');
 if(!Array.isArray(input.decisionCriteria)||input.decisionCriteria.length>8||input.decisionCriteria.some(c=>!c||!['hypothesisId','observation','interpretation','reason'].every(k=>text(c[k]))))throw new Error('Invalid decision criteria');
 const d=input.design;
 if(d!==null){
  if(!d||!Array.isArray(d.factors)||d.factors.length>4||d.factors.some(f=>!f||!text(f.name,120)||!strings(f.levels,6))||!Array.isArray(d.runs)||d.runs.length>64||!strings(d.fixedConditions)||!text(d.randomization)||!text(d.blocking)||!Number.isInteger(d.maxRuns)||d.maxRuns<0||d.maxRuns>200||d.maxDurationHours!==null&&(!Number.isFinite(d.maxDurationHours)||d.maxDurationHours<0||d.maxDurationHours>10000))throw new Error('Invalid design fields');
  if(d.runs.some(r=>!r||!text(r.id,40)||!['baseline','test','control'].includes(r.role)||!Array.isArray(r.settings)||r.settings.length>4||r.settings.some(s=>!s||!text(s.factor,120)||!text(s.value,240))||!Number.isInteger(r.replicates)||r.replicates<0||r.replicates>20))throw new Error('Invalid experiment groups');
  if(d.adaptiveRule!==null&&(!d.adaptiveRule||!text(d.adaptiveRule.trigger)||!text(d.adaptiveRule.nextBatchRule)||!Number.isInteger(d.adaptiveRule.maxAdditionalRuns)||d.adaptiveRule.maxAdditionalRuns<0||d.adaptiveRule.maxAdditionalRuns>100))throw new Error('Invalid adaptive rule');
 }
 return structuredClone(input);
}
export function experimentDraftFromReview(review,researchMode='undetermined'){
 const e=review.source_snapshot.proposal.experiment,byDraft=new Map(review.records.hypotheses.map(h=>[h.draftId,h.recordId]));
 const input={objective:e.objective,researchMode:e.researchMode&&e.researchMode!=='undetermined'?e.researchMode:researchMode,hypothesisIds:review.records.hypotheses.map(h=>h.recordId),strategy:e.strategy,strategyRationale:e.strategyRationale,modeRationale:e.modeRationale||'',design:e.design||null,controls:e.controls||[],metrics:e.metrics||[],decisionCriteria:(e.decisionCriteria||[]).filter(c=>byDraft.has(c.hypothesisId)).map(c=>({...c,hypothesisId:byDraft.get(c.hypothesisId)})),prerequisites:e.prerequisites||[],stopConditions:e.stopConditions||[],safetyBoundaries:e.safetyBoundaries||[]};
 try{return validateExperimentDraft(input);}catch{return validateExperimentDraft({...input,design:null,metrics:[],prerequisites:[...input.prerequisites.slice(0,10),'结构化方案字段尚不完整，请重新核对试验组与测量定义。']});}
}
export function experimentReadiness(input,context){
 const checked=checkExperimentalDesign(input),findings=[...checked.findings];
 if(!context.sourcesAvailable)findings.push({code:'SOURCE_CONTEXT_CHANGED',field:'sources'});
 if(context.sourceCutoffViolated)findings.push({code:'SOURCE_AFTER_CUTOFF',field:'sources'});
 if(input.hypothesisIds.some(id=>!context.hypotheses.some(h=>h.id===id&&h.status!=='retired')))findings.push({code:'FORMAL_HYPOTHESIS_UNAVAILABLE',field:'hypothesisIds'});
 const strategyAudit=auditResearchModeStrategy(input,checked);
 return {...checked,strategyAudit,status:findings.length?'incomplete':'passed',findings};
}
