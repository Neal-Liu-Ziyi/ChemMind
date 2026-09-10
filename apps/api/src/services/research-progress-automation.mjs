import {emptyResearchProgress,progressHash} from './research-progress-policy.mjs';

// Source availability drives a planning proposal, never scientific acceptance.
export function deriveResearchProgress(context){
  const sources=context.sourceOptions;
  const results=sources.filter(s=>s.kind==='experiment-result').slice(0,20);
  const literature=sources.filter(s=>s.basis==='literature').slice(0,20);
  const refs=(results.length?results:literature).map(s=>s.id);
  const question=context.brief.fields.question?.value?.trim();
  const state=emptyResearchProgress();
  state.stageQuestion=(question||'明确研究问题、测量基线与可核查的证据。').slice(0,2000);
  state.status=refs.length?'awaiting-decision':'awaiting-data';
  state.baseline.description=results.length?'已有正式结果，尚需核查测量口径、可比性和适用范围，不能仅凭记录数量确认基线。':'尚未建立经核查的本项目测量基线；文献与模拟结果不能代替实际观察。';
  state.questions=[{id:'auto-review',text:results.length?'新增结果如何影响当前研究问题和竞争解释？':literature.length?'现有原文证据能支持哪些判断，还有哪些需要补读或测量？':'推进当前研究所需的原文证据或测量数据是否齐备？',status:'open',priority:'high',resolution:'',sourceIds:refs}];
  state.hypotheses=sources.filter(s=>s.kind==='formal-hypothesis').slice(0,12).map((s,i)=>({id:`auto-hypothesis-${i}`,statement:(s.statement||s.label).slice(0,1500),status:s.status==='weakened'?'challenged':'active',prediction:'结合关联记录检验该解释；已有正式状态不等于本轮已完成验证。',questionIds:['auto-review'],sourceIds:[s.id]}));
  state.nextAction={id:'auto-action',kind:results.length?'analyze-data':literature.length?'read-source':'ask-researcher',status:refs.length?'proposed':'awaiting-input',questionIds:['auto-review'],rationale:results.length?'核查已入库结果与现有解释之间的关系，再更新研究判断。':literature.length?'已有可追溯证据；先对照原句与页码核查其对研究问题的适用性。':'当前缺少可用于推进判断的已核查材料。',requiredInputs:results.length?'结果原始数据、测量方法、对照与误差记录。':literature.length?'关联原文、页码、实验条件及当前研究约束。':'补充研究问题所需的本地文献分析或正式测量记录。',decisionRule:'仅在证据与当前问题建立可核查的关系后更新判断；材料不足时保留未知，不自动执行实验。',sourceIds:refs};
  state.decisionNote=`已自动整理 ${context.formalRecords.experimentResults} 份正式结果、${context.formalRecords.hypotheses} 个正式假设，以及当前可用的文献依据。此处是下一步建议，尚未据此确认科学结论。`;
  return state;
}

export const progressFields=Object.keys(emptyResearchProgress());
export function manualProgressOverrides(current,input){
  const locked=new Set(current?.automation?.overrides|| (current?progressFields:[]));
  for(const key of progressFields)if(!current||progressHash(input[key])!==progressHash(current.state[key]))locked.add(key);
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
