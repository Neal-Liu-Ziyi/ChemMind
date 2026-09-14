import {progressHash} from './research-progress-policy.mjs';
import {resultAnalysisInput,analyzeResearchResults,DATA_ACTION_VERSION} from './research-data-action.mjs';
import {compareResearchActions} from './research-action-comparison.mjs';
import {sourceReadingInput,readResearchSources,SOURCE_ACTION_VERSION} from './research-source-action.mjs';
import {computationActionInput,computeResearchAction,COMPUTATION_ACTION_VERSION} from './research-computation-action.mjs';
export const RESEARCH_ACTION_VERSION='local-measurement-check-v1';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
export function currentResearchActionInput(progress){
 if(progress.requiresReview)return null;
 if(progress.automation?.pending)return null;
 if(progress.context.project&&['stopped','blocked'].includes(progress.state?.status))return null;
 if(progress.context.project&&(progress.context.project.status!=='active'||progress.context.project.program_status!=='active'||progress.context.project.mode==='public-sandbox'))return null;
 if(progress.automation?.proposal&&progress.automation.contextHash!==progress.context.contextHash)return null;
 return researchActionInput(progress.automation?.proposal||progress.state,progress.context);
}
export function researchActionInput(state,context){const prepared=measurementActionInput(state,context)||resultAnalysisInput(state,context)||sourceReadingInput(state,context)||computationActionInput(state,context);return prepared?{...prepared,input:{...prepared.input,decision:compareResearchActions(state,context)}}:null;}
export function executeLocalResearchAction(input,options={}){return input.version===COMPUTATION_ACTION_VERSION?computeResearchAction(input,options):input.version===SOURCE_ACTION_VERSION?readResearchSources(input,options):input.version===DATA_ACTION_VERSION?analyzeResearchResults(input):checkMeasurementEvidence(input);}
export function measurementActionInput(state,context){
 const action=state?.nextAction;
 if(!action||action.kind!=='measurement-check'||!['ready','proposed'].includes(action.status)||['stopped','blocked'].includes(state.status))return null;
 const questions=state.questions.filter(q=>action.questionIds.includes(q.id)&&q.status==='open');if(!questions.length)return null;
 const sources=action.sourceIds.map(id=>context.sourceOptions.find(s=>s.id===id));
 if(!sources.length||sources.some(s=>!s)||sources.length>20)return null;
 const entries=sources.filter(s=>s.kind==='literature-entry');if(!entries.length)return null;
 const input={version:RESEARCH_ACTION_VERSION,stageQuestion:state.stageQuestion,questionIds:questions.map(q=>q.id),questions:questions.map(q=>q.text),requiredInputs:action.requiredInputs,decisionRule:action.decisionRule,sourceContextHash:context.contextHash,
  sources:entries.map(s=>({id:s.id,documentId:s.documentId,setId:s.setId,entryId:s.entryId,sourceFingerprint:s.sourceFingerprint,reviewVersion:s.reviewVersion,origin:s.origin,reviewStatus:s.reviewStatus,fields:s.fields,pages:s.pages,url:s.url,label:s.label})),observedResultIds:context.sourceOptions.filter(s=>s.kind==='experiment-result').map(s=>s.id)};
 return {input,inputHash:progressHash(canonical(input))};
}
export function checkMeasurementEvidence(input){
 if(input.version!==RESEARCH_ACTION_VERSION||!Array.isArray(input.sources)||!input.sources.length||input.sources.length>20)throw new Error('Invalid measurement-check input');
 const checks=[],gaps=[];
 for(const source of input.sources){
  const metrics=source.fields.filter(f=>['isolated-yield','analytical-yield','yield-unspecified','conversion','selectivity'].includes(f.role));
  const unresolved=metrics.filter(f=>f.role==='yield-unspecified'||f.footnoteConflict);
  checks.push({sourceId:source.id,documentId:source.documentId,label:source.label,url:source.url,pages:source.pages,metrics,origin:source.origin,reviewStatus:source.reviewStatus,status:'source-fields-checked'});
  if(!metrics.length)gaps.push({code:'measurement-fields-missing',sourceIds:[source.id],detail:'当前条目没有可检查的收率、转化率或选择性字段，需补读原文。'});
  if(unresolved.length)gaps.push({code:'measurement-basis-unresolved',sourceIds:[source.id],detail:'收率口径或脚注解释尚未明确，需要对照原表核查。'});
  if(source.origin==='unclear'||source.origin==='mixed')gaps.push({code:'experiment-origin-unresolved',sourceIds:[source.id],detail:'原文条目的实验归属尚未明确，不能直接作为目标体系的实验依据。'});
 }
 const kinds=[...new Set(checks.flatMap(c=>c.metrics.map(m=>m.role)))];
 if(kinds.length>1)gaps.push({code:'different-measurement-bases',sourceIds:input.sources.map(s=>s.id),detail:'候选包含不同指标口径，不能将转化率、选择性与不同类型收率直接排序比较。'});
 if(!input.observedResultIds.length)gaps.push({code:'project-observations-missing',sourceIds:[],detail:'当前没有本项目正式实验结果；文献数值不能替代实际观察。'});
 return {version:RESEARCH_ACTION_VERSION,stageQuestion:input.stageQuestion,sourceContextHash:input.sourceContextHash,checks,gaps,...(input.decision?{decision:input.decision}:{}),
  summary:`已核查 ${checks.length} 个文献条目的指标分类与来源状态，保留 ${gaps.length} 项需进一步确认的事项。未判断任何实验方案已有效。`,
  nextAction:input.observedResultIds.length?'analyze-data':'ask-researcher',requiredInputs:input.observedResultIds.length?'本项目正式结果的原始数据、测量方法和误差记录。':'本项目选定的测量指标、定量方法或已有实验结果；尚无数据时保持等待。',
  authority:'local-source-field-check-only',scientificConclusion:null,formalRecordsWritten:false};
}
