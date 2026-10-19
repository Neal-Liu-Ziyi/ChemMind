import {assessMeasurementResult} from '@auto-r/contracts/measurement';
import {scanForSensitiveData} from '@auto-r/agent';
import {digest} from './substrate-exploration-policy.mjs';

export const FEEDBACK_BASIS={'conversion':'转化率','analytical-yield':'分析收率','isolated-yield':'分离收率','other':'其他响应'};
export const FEEDBACK_OUTCOME={'observation':'实测观察','not-detected':'未检出目标产物','confirmed-negative':'已确认的限定条件负结果','measurement-anomaly':'测量异常'};
export function requiredText(value,label,max=2000){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw new Error(`请填写${label}（不超过 ${max} 字）。`);
 return value.trim();
}
const optional=(value,max=2000)=>value==null?'':typeof value==='string'&&value.length<=max?value.trim():(()=>{throw new Error('反馈文本过长或格式无效。');})();
export function feedbackRows(result={}){return [...(result.screenings||[]).map(r=>({...r,kind:'screening'})),...(result.controls||[]).map((r,i)=>({...r,kind:'control',label:`K${i+1}`}))];}
export function bindFeedback(scheme,rowId){
 const row=feedbackRows(scheme.result).find(r=>r.id===rowId);
 if(!row)throw new Error('请选择此版本中的初筛组或机理对照。');
 const candidate=(scheme.result.allCandidates||scheme.result.candidates||[]).find(c=>c.id===row.candidateId);
 if(!candidate)throw new Error('此实验组的候选身份不完整。');
 return {schemeId:scheme.id,schemeVersion:scheme.version,targetKey:scheme.targetKey,rowId:row.id,rowLabel:row.label,rowKind:row.kind,
  candidateId:candidate.id,candidateName:candidate.name,smiles:candidate.canonicalSmiles,categoryIds:candidate.categoryIds||[candidate.categoryId],
  conditionHash:digest(row.parameters||{change:row.change}),conditions:row.parameters||{change:row.change},contract:scheme.result.contract,
  hypotheses:(scheme.result.hypotheses||[]).filter(h=>row.hypothesisIds.includes(h.id)).map(h=>({id:h.id,revision:h.revision,statement:h.statement}))};
}
export function normalizeFeedback(input,binding){
 if(!input||JSON.stringify(input).length>25000||!scanForSensitiveData(input).safe)throw new Error('反馈格式无效或包含凭据。');
 const sampleId=requiredText(input.sampleId,'样品或实验编号',160),summary=requiredText(input.summary,'观察记录',3000);
 const observedAt=new Date(input.observedAt);
 if(typeof input.observedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.observedAt)||!Number.isFinite(observedAt.getTime())||observedAt>Date.now())throw new Error('请填写带时区且不晚于当前时间的实验时间。');
 if(!['as-planned','deviations','unknown'].includes(input.conditionsMode))throw new Error('请明确实际条件是否与方案一致。');
 const actualConditions=optional(input.actualConditions,3000);
 if(input.conditionsMode==='deviations'&&!actualConditions)throw new Error('请说明实际条件的变化。');
 if(input.conditionsMode==='as-planned'&&(binding.rowKind==='control'||Object.values(binding.conditions).some(p=>p.basis==='unknown'||!p.value)))throw new Error('原方案条件不完整，请填写实际条件，或保留条件未知。');
 const m=input.metric;
 if(!m||!Object.hasOwn(FEEDBACK_BASIS,m.basis)||!['measured','not-detected','missing'].includes(m.status)||!['valid','suspect','invalid'].includes(m.validity))throw new Error('请核对测量口径与有效性。');
 if(m.status==='measured'?(typeof m.value!=='number'||!Number.isFinite(m.value)):m.value!==null)throw new Error('未检出或缺失不能填写为 0；实测值必须是有限数值。');
 for(const key of ['limitOfDetection','uncertainty'])if(m[key]!=null&&(typeof m[key]!=='number'||!Number.isFinite(m[key])||m[key]<(key==='uncertainty'?0:Number.MIN_VALUE)))throw new Error('请核对检出限与不确定性。');
 const metric={basis:m.basis,name:FEEDBACK_BASIS[m.basis],status:m.status,validity:m.validity,value:m.value,
  unit:requiredText(m.unit,'测量单位',80),method:requiredText(m.method,'检测方法',1200),calibration:optional(m.calibration,1200),
  limitOfDetection:m.limitOfDetection??null,uncertainty:m.uncertainty??null,comment:optional(m.comment,1200)};
 const measurement=assessMeasurementResult({metrics:[metric],impacts:[],conditionsMode:input.conditionsMode},{metrics:[{name:metric.name,basis:metric.basis,unit:metric.basis==='other'?metric.unit:'%'}],hypothesisBindings:[{id:'scheme'}]});
 if(!Object.hasOwn(FEEDBACK_OUTCOME,input.outcome))throw new Error('请明确反馈类型。');
 const interpretation=optional(input.interpretation),boundary=optional(input.boundary)||'仅限该分子、该实际条件与测量方法，不能推广到整个类别或证明机理。';
 const exceptions=optional(input.exceptions),unresolved=optional(input.unresolved),negativeReason=optional(input.negativeReason);
 const check=measurement.checks[0],productMetric=['analytical-yield','isolated-yield'].includes(metric.basis);
 if(['not-detected','confirmed-negative'].includes(input.outcome)&&(!productMetric||!(metric.status==='not-detected'||input.outcome==='confirmed-negative'&&metric.status==='measured'&&metric.value===0)))throw new Error('转化率或其他信号不能当作未检出产物；请核对产物测量口径。');
 if(input.outcome==='confirmed-negative'&&(!check.usable||input.conditionsMode==='unknown'||!negativeReason||!(metric.limitOfDetection>0)))throw new Error('确认负结果需有效的产物测量、检出限、已知条件及核查理由；否则保留未检出或测量异常。');
 const outcome=!check.usable?'measurement-anomaly':input.outcome==='observation'&&productMetric&&metric.status==='not-detected'?'not-detected':input.outcome;
 const normalized={sampleId,observedAt:observedAt.toISOString(),summary,conditionsMode:input.conditionsMode,actualConditions,metric,outcome,interpretation,boundary,exceptions,unresolved,negativeReason};
 const nextAction=outcome==='measurement-anomaly'?'先核查检测方法、校准、检出限或样品，不据此否定反应。':input.conditionsMode==='unknown'?'先核对实际反应条件，再解释该观察。':outcome==='confirmed-negative'?'重新评估此分子与该条件组合，设计区分性验证；不排除整个类别。':outcome==='not-detected'?'结合检出限和竞争产物复核；未检出不等于反应不可能。':'结合该实测观察重新评估对应假设和条件，并保留竞争解释。';
 return {input:normalized,assessment:{outcome,measurement:check,nextAction,decision:outcome==='measurement-anomaly'?'check-measurement':'reassess',automaticChemicalConclusion:false}};
}
export function feedbackFact(entry){const m=entry.input.metric;return `${entry.input.sampleId}：${FEEDBACK_BASIS[m.basis]} ${m.status==='measured'?`${m.value} ${m.unit}`:m.status==='not-detected'?'未检出（不是零值）':'缺失'}；方法 ${m.method}；${FEEDBACK_OUTCOME[entry.assessment.outcome]}。${entry.input.summary}`;}
export function feedbackLesson(entry){return {id:`lesson:${entry.rootId}`,categoryIds:entry.binding.categoryIds,candidateIds:[entry.binding.candidateId],fact:feedbackFact(entry),interpretation:entry.input.interpretation||'尚无研究人员确认的解释',boundary:entry.input.boundary,exceptions:entry.input.exceptions,unresolved:entry.input.unresolved,nextAction:entry.assessment.nextAction,decision:'reassess',evidence:[],feedbackSource:{id:entry.id,rootId:entry.rootId,revision:entry.revision,fingerprint:entry.fingerprint},authority:'researcher-reported observation; not independent validation'};}
export function applyFeedback(result,entry){
 const next=structuredClone(result),affected={candidateIds:[entry.binding.candidateId],hypothesisIds:entry.binding.hypotheses.map(h=>h.id),rowIds:[],productIds:[],report:true};
 next.feedback=[...(next.feedback||[]).filter(f=>f.rootId!==entry.rootId),entry];
 const status=records=>({status:records.some(f=>f.assessment.outcome==='measurement-anomaly')?'check-measurement':'reassess',sources:records.map(f=>({id:f.id,revision:f.revision})),reason:entry.assessment.nextAction});
 for(const key of ['candidates','allCandidates'])for(const c of next[key]||[])if(c.id===entry.binding.candidateId)c.feedbackAssessment=status(next.feedback.filter(f=>f.binding.candidateId===c.id));
 for(const h of next.hypotheses||[])if(affected.hypothesisIds.includes(h.id)){
  h.feedbackAssessment=status(next.feedback.filter(f=>f.binding.hypotheses.some(b=>b.id===h.id)));
  h.revision++;h.state='open';h.decision='reassess';h.reason=entry.assessment.nextAction;h.changeReason=`实验反馈 ${entry.input.sampleId} v${entry.revision}：${entry.reason}`;
 }
 for(const key of ['screenings','controls'])for(const row of next[key]||[])if(row.id===entry.binding.rowId||row.hypothesisIds?.some(id=>affected.hypothesisIds.includes(id))){row.feedbackAssessment=status(next.feedback.filter(f=>f.binding.rowId===row.id||f.binding.hypotheses.some(h=>row.hypothesisIds.includes(h.id))));affected.rowIds.push(row.id);}
 for(const p of next.products||[])if(p.candidateId===entry.binding.candidateId){p.feedbackAssessment=status(next.feedback.filter(f=>f.binding.candidateId===p.candidateId));affected.productIds.push(p.id);}
 next.lessons=[...(next.lessons||[]).filter(l=>l.feedbackSource?.rootId!==entry.rootId),feedbackLesson(entry)];
 next.feedbackUpdate={reason:entry.reason,feedbackId:entry.id,affected,modelCalls:0};
 next.summary=`已接收 ${entry.input.sampleId} 的第 ${entry.revision} 版反馈。${entry.assessment.nextAction} 仅更新相关依赖，无关类别保持原记录。`;
 return next;
}

const str={type:'string'},nullableNumber={type:['number','null']};
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
// The planner only stages a draft. It has no authority to confirm observations,
// approve sharing, or write model-extracted values as experimental facts.
export const schemeFeedbackSchema={anyOf:[{type:'null'},object({intentQuote:str,rowRef:str,summary:str,sampleId:str,method:str,basis:{type:'string',enum:[...Object.keys(FEEDBACK_BASIS),'unknown']},value:nullableNumber,unit:str,status:{type:'string',enum:['measured','not-detected','missing']}})]};
export const FEEDBACK_INSTRUCTIONS='schemeFeedback: only when the researcher explicitly supplies actual results for a saved scheme and asks to record/analyze them. This stages an editable draft for confirmation, never records experimental facts automatically. Use exact R/K labels from researchSchemeContext.feedbackRows; if ambiguous leave rowRef empty and ask only which scheme row. Copy summary verbatim from the user, never infer a measurement from literature or hypothetical examples. Use unknown basis and null value when unclear. Do not set researchScheme or substrateExploration for result feedback. Never propose sharing in response to ordinary feedback.';
export function feedbackDraft(request,scheme,message){
 if(!scheme||scheme.status!=='completed')return {message:'需要先选择一份已完成的研究方案，才能关联实验反馈。'};
 if(!request.intentQuote?.trim()||!message.includes(request.intentQuote)||!request.summary?.trim()||!message.includes(request.summary))return {message:'请直接说明实际观察结果，模型不能补写实验事实。'};
 const rows=feedbackRows(scheme.result),row=rows.find(r=>r.label===request.rowRef)||(rows.length===1&&!request.rowRef?rows[0]:null);
 const quoted=value=>typeof value==='string'&&value&&message.includes(value)?value:'';
 return {schemeId:scheme.id,schemeVersion:scheme.version,rowId:row?.id||'',input:{summary:request.summary,sampleId:quoted(request.sampleId),metric:{basis:request.basis==='unknown'?'other':request.basis,value:typeof request.value==='number'&&message.includes(String(request.value))?request.value:null,unit:quoted(request.unit),method:quoted(request.method),status:request.status}},message:row?'已把这条观察整理到方案卡；核对检测口径和实际条件后确认，即可只更新相关判断。':'请在下方反馈卡选择这条观察对应的 R 初筛组或 K 机理对照，其余已知信息已带入。'};
}
