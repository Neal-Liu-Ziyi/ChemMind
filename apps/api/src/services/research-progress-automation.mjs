import {emptyResearchProgress,progressHash} from './research-progress-policy.mjs';
import {researchActionInput} from './research-action-policy.mjs';
import {reviewedProposalPlanningState} from './research-proposal-policy.mjs';
import {applyResearchDecision} from './research-decision-policy.mjs';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const semanticHash=value=>progressHash(canonical(value));

// Source availability drives a planning proposal, never scientific acceptance.
export function deriveResearchProgress(context,current=null){
  const sources=context.sourceOptions;
  const results=sources.filter(s=>s.kind==='experiment-result').slice(0,20);
  const literature=sources.filter(s=>s.basis==='literature').sort((a,b)=>Number(b.kind==='literature-entry')-Number(a.kind==='literature-entry')).slice(0,20);
  const observations=sources.filter(s=>s.kind==='evidence'&&s.basis==='observed').slice(0,20);
  const refs=(results.length?results:observations.length?observations:literature).map(s=>s.id);
  const question=context.brief.fields.question?.value?.trim();
  let state=emptyResearchProgress();
  state.stageQuestion=(question||'明确研究问题、测量基线与可核查的证据。').slice(0,2000);
  state.status=refs.length?'awaiting-decision':'awaiting-data';
  state.baseline.description=results.length?'已有正式结果，尚需核查测量口径、可比性和适用范围，不能仅凭记录数量确认基线。':'尚未建立经核查的本项目测量基线；文献与模拟结果不能代替实际观察。';
  state.questions=[{id:'auto-review',text:results.length?'新增结果如何影响当前研究问题和竞争解释？':literature.length?'现有原文证据能支持哪些判断，还有哪些需要补读或测量？':'推进当前研究所需的原文证据或测量数据是否齐备？',status:'open',priority:'high',resolution:'',sourceIds:refs}];
  state.hypotheses=sources.filter(s=>s.kind==='formal-hypothesis').slice(0,12).map((s,i)=>({id:`auto-hypothesis-${i}`,statement:(s.statement||s.label).slice(0,1500),status:s.status==='weakened'?'challenged':'active',prediction:'结合关联记录检验该解释；已有正式状态不等于本轮已完成验证。',questionIds:['auto-review'],sourceIds:[s.id]}));
  state.nextAction={id:'auto-action',kind:results.length?'analyze-data':literature.length?'read-source':'ask-researcher',status:refs.length?'proposed':'awaiting-input',questionIds:['auto-review'],rationale:results.length?'核查已入库结果与现有解释之间的关系，再更新研究判断。':literature.length?'已有可追溯证据；先对照原句与页码核查其对研究问题的适用性。':'当前缺少可用于推进判断的已核查材料。',requiredInputs:results.length?'结果原始数据、测量方法、对照与误差记录。':literature.length?'关联原文、页码、实验条件及当前研究约束。':'补充研究问题所需的本地文献分析或正式测量记录。',decisionRule:'仅在证据与当前问题建立可核查的关系后更新判断；材料不足时保留未知，不自动执行实验。',sourceIds:refs};
  if(!results.length&&literature.some(s=>s.kind==='literature-entry'&&s.measurementCheck)){
    state.questions[0].text='当前研究所需的指标口径、定量方法与文献结果是否可比？';
    state.nextAction={...state.nextAction,kind:'measurement-check',rationale:'已有与研究目标相关的文献条目候选。先核查分离收率、分析收率、转化率及适用条件，避免把不同口径直接比较。',requiredInputs:'已关联表格行、脚注及原页；本项目采用的测量指标、定量方法与可用原始数据。',decisionRule:'确认指标定义、单位、计算基准和底物适用性后再用于研究判断；来源未核验或口径不一致时保留缺口，不据此宣布方案有效。'};
  }
  state.decisionNote=`已自动整理 ${context.formalRecords.experimentResults} 份正式结果、${context.formalRecords.hypotheses} 个正式假设，以及当前可用的文献依据。此处是下一步建议，尚未据此确认科学结论。`;
  if(!results.length&&observations.length){state.baseline.description='已有观察记录，仍需核对测量口径、原始来源和适用范围，不能直接确认基线充分。';state.questions[0].text='现有观察如何影响当前问题和竞争解释，还有哪些数据需要核对？';state.nextAction={...state.nextAction,kind:'analyze-data',status:'proposed',rationale:'已有本项目观察依据，先核查其方法、有效性与当前假设的关系。',requiredInputs:'已关联观察的原始记录、方法、误差及适用范围。'};}
  if(context.researchProposal&&!results.length)Object.assign(state,reviewedProposalPlanningState(context.researchProposal,sources)||{});
  if(context.pendingExperiments?.length&&!results.length){
    const count=context.pendingExperiments[0].total,changed=context.pendingExperiments.some(e=>e.requiresReview);
    state.status=changed?'awaiting-decision':'awaiting-data';
    state.nextAction={...state.nextAction,kind:changed?'propose-experiment':'wait',status:'awaiting-input',rationale:changed?'已批准方案关联的假设或来源发生变化，执行前需要重新核对。':`已有 ${count} 项批准的试验记录，等待研究人员执行并提供对应结果；系统未执行实验。`,requiredInputs:'各试验组和重复的样品身份、原始测量文件及有效性说明。'};
    state.decisionNote=state.nextAction.rationale;
  }
  const measured=results.filter(r=>r.analysis);
  if(measured.length){
    const invalid=measured.some(r=>r.analysis.checks.some(c=>!c.usable)),reconcile=measured.some(r=>r.analysis.requiresReconciliation),missingConditions=measured.some(r=>r.analysis.nextAction==='ask-researcher'),pendingChanged=context.pendingExperiments?.some(e=>e.requiresReview);
    state.decisionNote=measured.map(r=>r.analysis.summary).slice(0,3).join('\n').slice(0,2800);
    state.nextAction={...state.nextAction,kind:invalid?'measurement-check':reconcile||pendingChanged?'analyze-data':missingConditions?'ask-researcher':context.pendingExperiments?.length?'wait':'analyze-data',status:invalid||!reconcile&&!pendingChanged&&(missingConditions||context.pendingExperiments?.length)?'awaiting-input':'proposed',rationale:invalid?'已有测量记录存在有效性或口径问题；先核查原始数据、校准与检出限，不能把测量失败当作反应失败。':reconcile?'结果纠正涉及较新的假设或来源，需要重新核对影响；已保留当前人工判断。':pendingChanged?'已批准方案关联的假设或来源发生变化，请结合当前结果重新核对后续试验。':missingConditions?'实际条件尚未明确，请先补充样品及条件记录。':context.pendingExperiments?.length?'已保存已审阅结果，仍有批准的试验等待对应反馈。':'当前结果已记录，请比较对照与重复，核对不确定性后决定下一轮。',requiredInputs:invalid?'原始测量、校准／空白记录、检出限及必要的重测。':reconcile?'当前假设版本、纠正后的结果与判断理由。':context.pendingExperiments?.length?'其余试验组与重复的结果，或不再执行的明确说明。':'重复与对照的比较、误差和下一轮所需观察。'};
    state.status=state.nextAction.status==='awaiting-input'?'awaiting-data':'awaiting-decision';
  }
  const batch=context.batchReports?.[0]?.report;
  if(batch){
    state.decisionNote=(state.decisionNote+`\n最近批次：${batch.statuses.recorded} 项已记录，${batch.statuses.pending} 项待反馈，${batch.statuses.withdrawn} 项已撤回；描述性比较不等于科学结论。`).slice(0,3000);
    if(batch.state==='closed-no-data'&&batch.statuses.withdrawn&&!context.pendingExperiments?.length){state.status='awaiting-decision';state.nextAction={...state.nextAction,kind:'ask-researcher',status:'awaiting-input',rationale:'该批次没有可用观察，已撤回的试验不再等待结果。请明确下一条研究路线或停止理由。',requiredInputs:'选择新的路线、补充已有数据，或保留明确停止状态。'};}
    else if(batch.state.startsWith('closed')||batch.state==='ready-for-interpretation')if(!measured.some(r=>r.analysis.requiresReconciliation||r.analysis.nextAction==='ask-researcher'||r.analysis.checks.some(c=>!c.usable))){state.status='awaiting-decision';state.nextAction={...state.nextAction,kind:'analyze-data',status:'proposed',rationale:batch.statuses.withdrawn?'当前批次已结束收集，但撤回试验限制了覆盖；请审阅现有对照和重复，不把缺失组合当作阴性结果。':'已完成描述性汇总，请核查差异、重复与竞争解释，再决定下一轮。',requiredInputs:'当前分组统计、原始结果版本、适用范围与判断理由。'};}
  }
  const unresolvedMeasurements=measured.some(r=>r.analysis.requiresReconciliation||r.analysis.nextAction==='ask-researcher'||r.analysis.checks.some(c=>!c.usable));
  if(!unresolvedMeasurements&&context.researchProposal?.proposal.hypotheses.some(h=>h.evidence.some(e=>e.kind==='project-result'))){
    const proposed=reviewedProposalPlanningState(context.researchProposal,sources);
    if(proposed){if(!context.pendingExperiments?.length)Object.assign(state,proposed);else{state.hypotheses=proposed.hypotheses;state.questions.push(...proposed.questions);}}
  }
  if(context.experimentDraft&&!context.pendingExperiments?.length&&!unresolvedMeasurements){
    const draft=context.experimentDraft,sourceIds=draft.sourceIds.filter(id=>sources.some(s=>s.id===id)).slice(0,20);
    state.nextAction={...state.nextAction,kind:'propose-experiment',status:draft.status==='passed'?'proposed':'awaiting-input',sourceIds,rationale:`已有实验草稿 v${draft.version}：${draft.objective}。${draft.status==='passed'?'请核对当前版本后决定是否批准。':'请先补齐或重新核对设计输入与依据。'}`,requiredInputs:'当前假设与依据、具体试验组、测量口径、对照及停止条件。'};state.status=draft.status==='passed'?'awaiting-decision':'awaiting-data';
  }
  if(current){
    const goal=current.automation?.overrides?.includes('stageQuestion')?current.state.stageQuestion:state.stageQuestion;
    if(current.state.stageQuestion===goal){
      const carried=current.state.questions.filter(q=>q.id.startsWith('focus-')&&!state.questions.some(s=>s.id===q.id)).slice(0,20-state.questions.length).map(q=>{const sourceIds=q.sourceIds.filter(id=>sources.some(s=>s.id===id));return {...q,sourceIds,...(q.status==='resolved'&&!sourceIds.length?{status:'open',resolution:'原解决依据已不可用，需要重新核查。'}:{})};});
      state.questions.push(...carried);
    }
    const overrides=current.automation?.overrides||progressFields;
    const manual=current.state;
    const available=new Set(sources.map(s=>s.id));
    const cleanRefs=ids=>ids.filter(id=>available.has(id));
    if(overrides.includes('stageQuestion'))state.stageQuestion=manual.stageQuestion;
    if(overrides.includes('baseline')){
      state.baseline={...manual.baseline,sourceIds:cleanRefs(manual.baseline.sourceIds)};
      if(['observed','literature'].includes(state.baseline.basis)&&!state.baseline.sourceIds.some(id=>sources.some(s=>s.id===id&&s.basis===state.baseline.basis)))state.baseline={description:'原基线的关联来源已不可用，需要重新核查。',basis:'unknown',sourceIds:[]};
    }
    if(overrides.includes('questions'))state.questions=manual.questions.map(q=>{
      const sourceIds=cleanRefs(q.sourceIds);
      return {...q,sourceIds,...(q.status==='resolved'&&!sourceIds.length?{status:'open',resolution:'原解决依据已不可用，需要重新核查。'}:{})};
    });
    const questionIds=new Set(state.questions.map(q=>q.id));
    const open=state.questions.filter(q=>q.status==='open').sort((a,b)=>(a.priority==='high'?0:1)-(b.priority==='high'?0:1));
    if(overrides.includes('hypotheses'))state.hypotheses=manual.hypotheses.map(h=>({...h,sourceIds:cleanRefs(h.sourceIds),questionIds:h.questionIds.filter(id=>questionIds.has(id))}));
    else state.hypotheses=state.hypotheses.map(h=>({...h,questionIds:open.slice(0,10).map(q=>q.id)}));
    if(overrides.includes('status')&&['stopped','blocked'].includes(manual.status)){
      state.status=manual.status;state.nextAction=null;state.decisionNote=manual.decisionNote;
    }else if(!open.length){
      state.status='awaiting-decision';state.nextAction=null;state.decisionNote='目前没有待解决的开放问题，请明确新的阶段目标或决定结束本阶段；不会重复建议已解决或暂停的问题。';
    }else{
      const explicit=overrides.includes('nextAction')?manual.nextAction:null;
      if(explicit){
        state.nextAction={...explicit,sourceIds:cleanRefs(explicit.sourceIds),questionIds:explicit.questionIds.filter(id=>open.some(q=>q.id===id))};
        if(!state.nextAction.questionIds.length){state.nextAction=null;state.status='awaiting-decision';state.decisionNote='人工指定的行动已无开放目标问题，需重新选择下一步；原行动不会自动重新启用。';}
        else if(state.nextAction.sourceIds.length!==explicit.sourceIds.length){state.nextAction.status='blocked';state.status='blocked';state.decisionNote='人工行动关联的依据已不可用，需核查后再继续。';}
        else state.status=explicit.status==='ready'?'ready':explicit.status==='awaiting-input'?'awaiting-data':explicit.status==='blocked'?'blocked':'awaiting-decision';
      }else if(overrides.includes('nextAction')&&!manual.nextAction){
        state.nextAction=null;state.status='awaiting-decision';state.decisionNote='你已清除下一步行动；系统保留该调整，等待新的行动选择。';
      }else{
        state.nextAction.questionIds=open.slice(0,10).map(q=>q.id);
        state.nextAction.rationale=`针对“${open[0].text.slice(0,600)}”：${state.nextAction.rationale}`;
        const predictions=state.hypotheses.filter(h=>h.status!=='retired'&&h.questionIds.some(id=>state.nextAction.questionIds.includes(id))&&h.prediction).map(h=>h.prediction.slice(0,450)).slice(0,3);
        if(predictions.length)state.nextAction.decisionRule=`对照当前竞争解释的区分性观察：${predictions.join('；')}。材料不足时保留未知。`;
      }
    }
    if(overrides.includes('status')&&['planning','awaiting-data','awaiting-decision'].includes(manual.status)&&state.status!=='blocked'){
      state.status=manual.status;
      if(state.nextAction&&manual.status==='awaiting-data')state.nextAction.status='awaiting-input';
      else if(state.nextAction?.status==='ready'&&manual.status!=='ready')state.nextAction.status='proposed';
    }
  }
  state=applyResearchDecision(state,context.researchDecision,context,current);
  const appliedCompletions=new Set();
  for(let step=0;step<20;step++){
    const prepared=researchActionInput(state,context),completed=prepared&&(context.actionResults||[]).find(a=>a.input_hash===prepared.inputHash);
    if(!completed||appliedCompletions.has(prepared.inputHash))break;
    appliedCompletions.add(prepared.inputHash);
    state.decisionNote=completed.result.summary;
    if(current?.automation?.overrides?.includes('nextAction'))break;
    const pending=completed.result.coverage?.questions?.incompleteQuestionIds?.filter(id=>state.questions.some(q=>q.id===id&&q.status==='open'))||[];
    const waiting=['ask-researcher','wait'].includes(completed.result.nextAction)||completed.result.nextAction==='measurement-check'&&completed.result.version!=='local-source-reading-v1';
    state.nextAction={...state.nextAction,kind:completed.result.nextAction,...(completed.result.version==='local-source-reading-v1'&&completed.result.nextAction==='read-source'&&pending.length?{questionIds:pending}:{}),...(completed.result.version==='local-source-reading-v1'&&completed.result.nextAction==='analyze-data'?{sourceIds:context.sourceOptions.filter(s=>s.kind==='experiment-result'&&s.analysis).slice(0,20).map(s=>s.id)}:{}),status:waiting?'awaiting-input':'proposed',rationale:completed.result.summary,requiredInputs:completed.result.requiredInputs};state.status=waiting?'awaiting-data':'awaiting-decision';
  }
  if(state.nextAction?.kind!=='compute'&&state.nextAction?.computation)delete state.nextAction.computation;
  return state;
}

export function researchProgressInputHash(context,current){
  const overrides=current?.automation?.overrides||(current?progressFields:[]);
  return semanticHash({policy:11,researchDecision:context.researchDecision?.decision.id||null,contextHash:context.contextHash,experimentDraft:context.experimentDraft||null,batches:(context.batchReports||[]).map(b=>[b.approvalId,b.inputHash]),proposal:context.researchProposal?.proposal.id||null,actions:(context.actionResults||[]).map(a=>[a.id,a.input_hash]),manual:Object.fromEntries(overrides.map(key=>[key,current.state[key]]))});
}

export const progressFields=Object.keys(emptyResearchProgress());
export function manualProgressOverrides(current,input){
  const locked=new Set(current?.automation?.overrides|| (current?progressFields:[]));
  for(const key of progressFields)if(!current||semanticHash(input[key])!==semanticHash(current.state[key]))locked.add(key);
  return [...locked];
}
export function mergeAutomaticProgress(current,proposal){
  if(!current)return {state:proposal,overrides:[]};
  const overrides=current.automation?.overrides||progressFields;
  const state={...proposal};
  for(const field of overrides)state[field]=structuredClone(current.state[field]);
  // Questions and their dependent actions/hypotheses must remain one valid graph.
  if(overrides.some(k=>['questions','hypotheses','nextAction','status'].includes(k)))
    for(const key of ['questions','hypotheses','nextAction','status'])state[key]=structuredClone(current.state[key]);
  return {state,overrides};
}
