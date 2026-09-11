import crypto from 'node:crypto';
import {scanForSensitiveData} from '@auto-r/agent';
import {experimentalDesignSchema,experimentalMetricsSchema} from '@auto-r/contracts/experiment-design';
const str={type:'string',maxLength:1200};
const lines={type:'array',maxItems:6,items:str};
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const hypothesis=object({id:{type:'string',pattern:'^[A-Za-z0-9_-]{1,40}$'},title:{type:'string',maxLength:180},statement:str,prediction:str,alternativeExplanation:str,missingObservations:lines,evidence:{type:'array',maxItems:6,items:object({sourceId:{type:'string',maxLength:100},quote:str,relationship:{type:'string',enum:['supporting','limiting','context']},rationale:str})}});
export const researchProposalSchema={anyOf:[{type:'null'},object({objective:str,hypotheses:{type:'array',minItems:2,maxItems:4,items:hypothesis},experiment:object({objective:str,hypothesisIds:{type:'array',minItems:2,maxItems:4,items:{type:'string',maxLength:40}},strategy:{type:'string',enum:['conceptual','single-factor','factorial','adaptive','replication']},strategyRationale:str,variables:lines,controls:lines,measurements:lines,decisionCriteria:{type:'array',minItems:2,maxItems:8,items:object({hypothesisId:{type:'string',maxLength:40},observation:str,interpretation:{type:'string',enum:['supports','challenges','inconclusive']},reason:str})},prerequisites:lines,stopConditions:lines,researchMode:{type:'string',enum:['reaction-optimization','reaction-discovery','mechanism','undetermined']},modeRationale:str,safetyBoundaries:lines,design:{anyOf:[{type:'null'},experimentalDesignSchema]},metrics:{...experimentalMetricsSchema,minItems:0}})})]};
export const RESEARCH_PROPOSAL_INSTRUCTIONS=`For a request to advance the research objective, compare competing explanations or propose a discriminating experiment, supply researchProposal with two to four distinct testable hypotheses and a linked experiment draft. Otherwise return null, including simple paper lookup or literature overview. Keep the prose answer short when a proposal carries the details. Evidence must use exact current-turn source IDs and quotes; label the claimed relationship as supporting, limiting or context and explain its limits. No evidence is required for an explicitly unsupported hypothesis, but retain missing observations. A matching quote establishes source traceability only, not scientific entailment. Never fabricate observations, conditions or structures. Distinguish predictions from findings and propose controls, measurement definitions and decision criteria that separate the hypotheses. Use conceptual when exact variables or levels are unknown. Single-factor, factorial or adaptive design requires a question-specific rationale; do not always assume one variable. Prerequisites and stop conditions must be concrete. Proposals are planning drafts, never approved experiments or observed results. Do not assign uncalibrated numerical confidence. When the question and supplied information justify a concrete plan, provide design with explicit factor levels, initial run combinations, replicates, fixed conditions, randomization/blocking and bounded resources, plus metrics with basis, unit, method and calibration. Otherwise set design=null, metrics=[] and retain the missing prerequisites; never invent experimental values just to fill the form. Full factorial means all declared non-control combinations; adaptive design needs a bounded next-batch rule and does not authorize future experimental execution. State the researchMode and a question-specific modeRationale, or undetermined when unclear.`;
const text=(v,max=1200)=>typeof v==='string'?v.trim().slice(0,max):'';
const list=v=>Array.isArray(v)?v.slice(0,6).map(x=>text(x)).filter(Boolean):[];
export function proposalSourceIds(draft){return [...new Set((Array.isArray(draft?.hypotheses)?draft.hypotheses:[]).slice(0,4).flatMap(h=>(Array.isArray(h?.evidence)?h.evidence:[]).slice(0,6).map(e=>e?.sourceId)))];}
export function researchEvidenceSource(source,quote){return {sourceId:source.id,documentId:source.documentId||null,setId:source.setId||null,chunkId:source.chunkId||null,title:source.title||source.id,quote,pages:source.pages||(source.pageNumber?[source.pageNumber]:[]),...(source.kind==='project-result'?{kind:source.kind,resultId:source.resultId,resultVersion:source.resultVersion,experimentId:source.experimentId,evidenceId:source.evidenceId,sourceHash:source.sourceHash,usable:source.usable,recordingMode:source.recordingMode}:{}),...(source.kind==='project-structure'?{kind:source.kind,reactionId:source.reactionId,componentId:source.componentId,encodingId:source.encodingId,evidenceId:source.evidenceId,evidenceBasis:source.evidenceBasis,usable:source.usable,sourceHash:source.sourceHash}:{})};}
export function prepareResearchProposal(draft,sources=[]){
 if(!draft||!Array.isArray(draft.hypotheses)||draft.hypotheses.length<2||draft.hypotheses.length>4||!scanForSensitiveData(draft).safe)return null;
 const byId=new Map(sources.map(s=>[s.id,s])),warnings=[],ids=new Set(),statements=new Set(),hypotheses=[];
 for(const h of draft.hypotheses){
  const id=text(h?.id,40),statement=text(h?.statement),prediction=text(h?.prediction);
  if(!/^[A-Za-z0-9_-]+$/.test(id)||ids.has(id)||!statement||!prediction||statements.has(statement.toLowerCase()))return null;
  ids.add(id);statements.add(statement.toLowerCase());const evidence=[];
  for(const e of (Array.isArray(h.evidence)?h.evidence:[]).slice(0,6)){
   const source=byId.get(e?.sourceId),quote=text(e?.quote);
   if(!source||quote.length<12||!String(source.text||'').includes(quote)||!['supporting','limiting','context'].includes(e.relationship)){warnings.push('部分假设依据未匹配本轮原文，已排除该依据。');continue;}
   evidence.push({...researchEvidenceSource(source,quote),relationship:['project-result','project-structure'].includes(source.kind)&&!source.usable?'context':e.relationship,rationale:text(e.rationale),verification:'exact-quote-only; relationship-unreviewed'});
  }
  hypotheses.push({id,title:text(h.title,180)||statement.slice(0,180),statement,prediction,alternativeExplanation:text(h.alternativeExplanation),missingObservations:list(h.missingObservations),evidence,status:'draft',basis:evidence.length?'source-linked-hypothesis':'unsupported-hypothesis'});
 }
 const e=draft.experiment;
 if(!e||!text(e.objective)||!text(e.strategyRationale)||!['conceptual','single-factor','factorial','adaptive','replication'].includes(e.strategy))return null;
 const hypothesisIds=[...new Set(Array.isArray(e.hypothesisIds)?e.hypothesisIds:[])];
 if(hypothesisIds.length<2||hypothesisIds.some(id=>!ids.has(id)))return null;
 const criteria=(Array.isArray(e.decisionCriteria)?e.decisionCriteria:[]).slice(0,8);
 if(criteria.some(c=>!c||!hypothesisIds.includes(c.hypothesisId)||!text(c.observation)||!text(c.reason)||!['supports','challenges','inconclusive'].includes(c.interpretation))||hypothesisIds.some(id=>!criteria.some(c=>c.hypothesisId===id)))return null;
 const controls=list(e.controls),measurements=list(e.measurements),stopConditions=list(e.stopConditions),variables=list(e.variables),prerequisites=list(e.prerequisites);
 if(!controls.length||!measurements.length||!stopConditions.length||e.strategy!=='conceptual'&&!variables.length)return null;
 const objective=text(draft.objective);if(!objective)return null;
 const body={version:'research-proposal-v1',objective,hypotheses,experiment:{objective:text(e.objective),hypothesisIds,strategy:e.strategy,strategyRationale:text(e.strategyRationale),variables,controls,measurements,decisionCriteria:criteria.map(c=>({...c,observation:text(c.observation),reason:text(c.reason)})),prerequisites,stopConditions,researchMode:['reaction-optimization','reaction-discovery','mechanism'].includes(e.researchMode)?e.researchMode:'undetermined',modeRationale:text(e.modeRationale),safetyBoundaries:list(e.safetyBoundaries),design:e.design&&typeof e.design==='object'&&!Array.isArray(e.design)&&JSON.stringify(e.design).length<=24000?structuredClone(e.design):null,metrics:Array.isArray(e.metrics)&&e.metrics.length<=6?structuredClone(e.metrics):[],status:prerequisites.length||e.strategy==='conceptual'?'awaiting-input':'draft',executionAuthority:'researcher-only'},warnings:[...new Set(warnings)],authority:'planning-draft',formalRecordsWritten:false,scientificValidation:'not-performed'};
 return {...body,id:`RPROP-${crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0,24)}`};
}

// This adapter fills the existing research-progress contract, not a formal ledger.
export function proposalPlanningState(proposal,sourceRefs){
 const prefix=proposal.id.slice(6,18),questionId=`proposal-${prefix}`,available=new Map(sourceRefs.map(s=>[s.sourceId,s.id]));
 const refs=h=>h.evidence.map(e=>available.get(e.sourceId)).filter(Boolean);
 const hypotheses=proposal.hypotheses.map(h=>({id:`${prefix}-${h.id}`,statement:h.statement,status:'draft',prediction:h.prediction,questionIds:[questionId],sourceIds:[...new Set(refs(h))]}));
 const sourceIds=[...new Set(hypotheses.flatMap(h=>h.sourceIds))];
 return {questions:[{id:questionId,text:proposal.objective,status:'open',priority:'high',resolution:'',sourceIds}],hypotheses,nextAction:{id:`action-${prefix}`,kind:'propose-experiment',status:proposal.experiment.status==='awaiting-input'?'awaiting-input':'proposed',questionIds:[questionId],rationale:proposal.experiment.strategyRationale,requiredInputs:proposal.experiment.prerequisites.join('；')||'核对候选方案的控制条件、测量方法与可区分解释的观察。',decisionRule:proposal.experiment.decisionCriteria.map(c=>`${c.observation} → ${c.interpretation}: ${c.reason}`).join('；').slice(0,2000),sourceIds},status:proposal.experiment.status==='awaiting-input'?'awaiting-data':'awaiting-decision',decisionNote:'已形成竞争解释与区分性实验草稿；来源摘录已匹配，但证据关系、方案适用性和科学结论尚未确认。'};
}

export function reviewedProposalPlanningState(candidate,sources){
 const {proposal,review}=candidate;
 if(!review)return proposalPlanningState(proposal,candidate.sources);
 const formalByDraft=new Map(review.records.hypotheses.map(h=>[h.draftId,sources.find(s=>s.id===`hypothesis:${h.recordId}`)]));
 const accepted=review.reviewed_content.hypotheses.filter(h=>formalByDraft.get(h.id));
 if(!accepted.length)return null;
 const next=proposalPlanningState({...proposal,hypotheses:accepted,experiment:{...proposal.experiment,status:'awaiting-input',prerequisites:['根据已记录假设的当前版本，重新核对实验草稿的对照、测量与区分性观察。']}},candidate.sources);
 for(const h of next.hypotheses){const draftId=h.id.slice(proposal.id.slice(6,18).length+1),formal=formalByDraft.get(draftId);h.statement=formal.statement||h.statement;h.status=formal.status==='weakened'?'challenged':'active';h.sourceIds=[formal.id,...h.sourceIds];if(formal.version>1)h.prediction='正式假设已有新版本；需要按最新表述重新核对区分性预测。';}
 const sourceIds=[...new Set([...accepted.map(h=>formalByDraft.get(h.id).id),...next.hypotheses.flatMap(h=>h.sourceIds)])].slice(0,20);next.questions[0].sourceIds=sourceIds;next.nextAction.sourceIds=sourceIds;
 next.decisionNote='已将审阅内容记录为正式待检验假设并关联依据；实验草稿需要据此核对，尚未批准或执行实验。';
 return next;
}

export const proposalEvidenceKey=e=>crypto.createHash('sha256').update(JSON.stringify([e.documentId,e.setId,e.chunkId,e.sourceId,e.quote,e.pages,...(e.kind==='project-result'?[e.resultId,e.resultVersion,e.evidenceId,e.sourceHash]:[])])).digest('hex').slice(0,24);
export function researchProposalReviewDraft(proposal){
 return proposal.hypotheses.map(h=>({id:h.id,title:h.title,statement:h.statement,prediction:h.prediction,alternativeExplanation:h.alternativeExplanation,missingObservations:h.missingObservations,evidence:h.evidence.map(e=>({...e,id:proposalEvidenceKey(e),relationship:e.relationship==='supporting'?'supporting':'context'}))}));
}
export function validateResearchProposalReview(input,proposal){
 if(input?.researcherConfirmed!==true)throw new Error('请先确认所选假设及证据关系。');
 if(!Array.isArray(input.hypotheses)||input.hypotheses.length<1||input.hypotheses.length>4||JSON.stringify(input).length>60000||!scanForSensitiveData(input).safe)throw new Error('Invalid proposal review');
 const required=(v,name,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw new Error(`Invalid ${name}`);return v.trim();};
 const reason=required(input.reason,'review reason',1200),ids=new Set();
 const hypotheses=input.hypotheses.map(h=>{
  const original=proposal.hypotheses.find(o=>o.id===h?.id);if(!original||ids.has(h.id))throw new Error('Review hypothesis does not match the candidate');ids.add(h.id);
  if(!Array.isArray(h.missingObservations)||h.missingObservations.length>6||h.missingObservations.some(s=>typeof s!=='string'||s.length>300))throw new Error('Invalid missing observations');
  if(!Array.isArray(h.evidence)||h.evidence.length>6)throw new Error('Invalid evidence relationships');
  const seen=new Set();const evidence=h.evidence.map(e=>{
   const source=original.evidence.find(s=>proposalEvidenceKey(s)===e?.id);
   if(!source||seen.has(e.id)||!['supporting','opposing','context'].includes(e.relationship))throw new Error('Reviewed evidence does not match the candidate');seen.add(e.id);
   if(e.quote!==undefined&&e.quote!==source.quote)throw new Error('原文不可在假设审阅中修改；请先核对来源。');
   if(['project-result','project-structure'].includes(source.kind)&&!source.usable&&e.relationship!=='context')throw new Error('测量尚不可用于判断；请先解决有效性、条件或影响核对问题。');
   return {...source,id:e.id,relationship:e.relationship,rationale:required(e.rationale,'evidence rationale',1200)};
  });
  return {id:h.id,title:required(h.title,'hypothesis title',180),statement:required(h.statement,'hypothesis statement',1500),prediction:required(h.prediction,'prediction',1200),alternativeExplanation:required(h.alternativeExplanation,'alternative explanation',1200),missingObservations:h.missingObservations.map(s=>s.trim()).filter(Boolean),evidence,confidence:null};
 });
 return {reason,hypotheses,authority:'researcher-reviewed-hypotheses; not validated scientific conclusions',experimentApproved:false};
}
