import crypto from 'node:crypto';
import {scanForSensitiveData} from '@auto-r/agent';
import {researchEvidenceSource} from './research-proposal-policy.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
export const DECISION_KINDS=['read-source','measurement-check','analyze-data','compute','propose-experiment','ask-researcher','wait','stop'];
const str={type:'string',maxLength:1200},list={type:'array',items:str,maxItems:6},object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const researchDecisionSchema={anyOf:[{type:'null'},object({questionId:{type:'string',maxLength:100},focusQuestion:str,selectedKind:{type:'string',enum:DECISION_KINDS},rationale:str,expectedLearning:str,requiredInputs:list,decisionRule:str,missingInputs:list,stopConditions:list,alternatives:{type:'array',minItems:2,maxItems:8,items:object({kind:{type:'string',enum:DECISION_KINDS},rationale:str,expectedLearning:str,resourceImplications:str})},evidence:{type:'array',maxItems:8,items:object({sourceId:{type:'string',maxLength:100},quote:str})}})]};
export const RESEARCH_DECISION_INSTRUCTIONS='When asked what to do next or to advance the current research, optionally return researchDecision tied to one open researchProgress.questions[].id. Provide a concrete focusQuestion within that existing question, so a chosen read targets the missing observation instead of repeating the broad project goal. Compare at least two distinct actions including the selected one. Explain what each could clarify, resources, missing inputs and stopping conditions; never fabricate information-gain scores or claim guaranteed success. Cite exact current-turn source IDs/quotes, preserving contrary evidence and measurement limits. The decision is an advisory plan, not an experiment approval, scientific conclusion, scope expansion or authorization to run code. read-source, measurement-check and analyze-data can only use the supplied project sources; computing, new experiments and stopping a project remain proposals subject to existing controls. Missing information must stay missing. Use null for ordinary Q&A, simple paper lookup, or when no open project question is available.';
export function researchDecisionRecordHash(context){
 return hash({brief:context.brief,hypotheses:(context.sourceOptions||[]).filter(s=>s.kind==='formal-hypothesis').map(s=>[s.id,s.version,...(s.evidenceRelationHash?[s.evidenceRelationHash]:[])]).sort(),results:(context.sourceOptions||[]).filter(s=>String(s.id||'').startsWith('result:')).map(s=>[s.id,s.version]).sort(),evidence:(context.sourceOptions||[]).filter(s=>s.kind==='evidence').map(s=>s.sourceFingerprint?[s.id,s.sourceFingerprint]:s.id).sort(),pending:context.pendingExperiments||[]});
}
export const researchDecisionQuestionHash=q=>q?hash({id:q.id,text:q.text,status:q.status}):null;
export const researchDecisionSourceId=e=>`decision-source:${hash([e.documentId,e.setId,e.chunkId,e.quote,e.pages]).slice(0,24)}`;
export function prepareResearchDecision(draft,sources=[]){
 if(!draft)return null;
 const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=1200,lines=v=>Array.isArray(v)&&v.length<=6&&v.every(text);
 if(!scanForSensitiveData(draft).safe||!DECISION_KINDS.includes(draft.selectedKind)||typeof draft.questionId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(draft.questionId)||!text(draft.rationale)||!text(draft.expectedLearning)||!text(draft.decisionRule)||!lines(draft.requiredInputs)||!lines(draft.missingInputs)||!lines(draft.stopConditions)||!draft.stopConditions.length)return null;
 if(!text(draft.focusQuestion))return null;
 if([...draft.requiredInputs,...draft.missingInputs].join('；').length>2000||`${draft.decisionRule}；停止条件：${draft.stopConditions.join('；')}`.length>2000)return null;
 const alternatives=draft.alternatives;if(!Array.isArray(alternatives)||alternatives.length<2||alternatives.length>8||new Set(alternatives.map(a=>a.kind)).size!==alternatives.length||!alternatives.some(a=>a.kind===draft.selectedKind)||alternatives.some(a=>!DECISION_KINDS.includes(a.kind)||!text(a.rationale)||!text(a.expectedLearning)||!text(a.resourceImplications)))return null;
 if(!Array.isArray(draft.evidence)||draft.evidence.length>8)return null;
 const evidence=[];for(const e of draft.evidence){const s=sources.find(s=>s.id===e?.sourceId);if(!s||!text(e.quote)||e.quote.length<12||!String(s.text||'').includes(e.quote))return null;evidence.push(researchEvidenceSource(s,e.quote));}
 if(['read-source','measurement-check','analyze-data','compute'].includes(draft.selectedKind)&&!evidence.length)return null;
 const body={version:'research-decision-v1',questionId:draft.questionId,focusQuestion:draft.focusQuestion,selectedKind:draft.selectedKind,rationale:draft.rationale,expectedLearning:draft.expectedLearning,requiredInputs:draft.requiredInputs,decisionRule:draft.decisionRule,missingInputs:draft.missingInputs,stopConditions:draft.stopConditions,alternatives:alternatives.map(a=>({kind:a.kind,rationale:a.rationale,expectedLearning:a.expectedLearning,resourceImplications:a.resourceImplications})),evidence,authority:'model-proposed action; source traceability only; no scientific approval',formalRecordsWritten:false};
 return {...body,id:`RDEC-${hash(body).slice(0,24)}`};
}
export function applyResearchDecision(state,candidate,context,current){
 if(!candidate||['stopped','blocked'].includes(state.status)||current&&(!Array.isArray(current.automation?.overrides)||current.automation.overrides.some(k=>k==='nextAction'||k==='status')))return state;
 const d=candidate.decision;let q=state.questions.find(q=>q.id===d.questionId&&q.status==='open');
 if(!q&&state.questions.length<20){const prior=current?.state?.questions.find(q=>q.id===d.questionId&&q.status==='open');if(prior){q={...prior,sourceIds:prior.sourceIds.filter(id=>context.sourceOptions.some(s=>s.id===id))};state={...state,questions:[...state.questions,q]};}}
 if(!q)return state;
 const refs=candidate.sources.map(s=>s.id).filter(id=>context.sourceOptions.some(s=>s.id===id));
 const selected=refs.map(id=>context.sourceOptions.find(s=>s.id===id)),badMeasurements=context.sourceOptions.some(s=>s.analysis&&(s.analysis.requiresReconciliation||s.analysis.nextAction==='ask-researcher'||s.analysis.checks.some(c=>!c.usable)));
 if(badMeasurements&&['analyze-data','compute','propose-experiment'].includes(d.selectedKind))return state;
 const focusId=`focus-${hash([d.questionId,d.focusQuestion.trim().replace(/\s+/g,' ')]).slice(0,24)}`,existingFocus=state.questions.find(q=>q.id===focusId);
 if(existingFocus?.status!=='open'&&existingFocus)return state;
 if(!existingFocus&&state.questions.length>=20)return state;
 const focus=existingFocus||{id:focusId,text:d.focusQuestion,status:'open',priority:q.priority||'normal',resolution:'',sourceIds:refs};
 state={...state,questions:existingFocus?state.questions:[...state.questions,focus]};
 const executable=d.selectedKind==='read-source'?selected.some(s=>s.basis==='literature'&&s.currentSetId):d.selectedKind==='measurement-check'?selected.some(s=>s.kind==='literature-entry'):d.selectedKind==='analyze-data'?selected.some(s=>s.analysis):false;
 const ready=!d.missingInputs.length&&(executable||d.selectedKind==='propose-experiment');
 return {...state,status:ready?'awaiting-decision':d.selectedKind==='stop'?'awaiting-decision':'awaiting-data',nextAction:{id:d.id,kind:d.selectedKind,status:ready?'proposed':'awaiting-input',questionIds:[focus.id],sourceIds:refs,rationale:d.rationale,requiredInputs:[...d.requiredInputs,...d.missingInputs].join('；'),decisionRule:`${d.decisionRule}；停止条件：${d.stopConditions.join('；')}`},decisionNote:`模型建议：${d.expectedLearning}。尚未据此确认科学结论或批准实验。`};
}
