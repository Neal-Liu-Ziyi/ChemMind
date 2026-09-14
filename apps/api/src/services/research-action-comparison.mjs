// Operational prerequisites, not estimated scientific information gain.
import {validateComputationDefinition} from './research-computation-policy.mjs';
export function compareResearchActions(state,context){
 const sources=context.sourceOptions||[],results=sources.filter(s=>s.kind==='experiment-result'&&s.analysis),literature=sources.filter(s=>s.basis==='literature');
 const invalid=results.some(s=>s.analysis.requiresReconciliation||s.analysis.nextAction==='ask-researcher'||s.analysis.checks.some(c=>!c.usable));
 const pending=context.pendingExperiments?.length>0,hypotheses=sources.filter(s=>s.kind==='formal-hypothesis').length,stopped=['stopped','blocked'].includes(state?.status),selected=stopped?null:state?.nextAction?.kind||null;
 let computationPrepared=false;try{validateComputationDefinition(state?.nextAction?.computation);computationPrepared=state.nextAction.kind==='compute'&&state.nextAction.sourceIds.length>0&&state.nextAction.sourceIds.every(id=>sources.some(s=>s.id===id));}catch{}
 const options=[
  {kind:'measurement-check',available:invalid||literature.some(s=>s.kind==='literature-entry'),reason:invalid?'已有测量存在有效性、条件或影响核对问题，先解决这些问题才能解释差异。':'先确认文献指标与本项目测量口径是否一致。',expectedLearning:'区分测量问题与可能的反应差异。',requiredInputs:invalid?'原始数据、校准、实际条件及影响核对。':'当前文献条目及测量字段。',cost:'核查已有资料，不消耗试剂。'},
  {kind:'analyze-data',available:results.length>0&&!invalid,reason:invalid?'测量问题未解决，暂不能把差异用于后续判断。':results.length?'先比较已有结果及对照，减少在解释不足时追加试验。':'尚无当前结构化实验结果。',expectedLearning:'明确可比较的组、差值、重复与仍缺少的观察。',requiredInputs:'当前结果版本、分组、测量口径及可比性记录。',cost:'本地计算；不调用模型、不执行实验。'},
  {kind:'read-source',available:literature.length>0,reason:literature.length?'可补读与当前问题相关的来源，核查适用条件和相反证据。':'尚无当前相关来源，需先补充材料。',expectedLearning:'补齐已有解释的出处与适用边界。',requiredInputs:'明确的未决问题、当前原文及定位。',cost:'阅读资料；是否追加检索需遵循本轮来源范围。'},
  {kind:'propose-experiment',available:hypotheses>0&&!invalid,reason:invalid?'先解决测量问题，不能直接据此扩展实验。':hypotheses?'已有待检验假设，可准备能够区分解释的下一轮草稿。':'先形成待检验假设及其判断依据。',expectedLearning:'明确不同结果将如何影响竞争解释。',requiredInputs:'假设、当前依据、对照、指标及停止条件。',cost:'草稿不消耗试剂；具体试验仍需批准。'},
  {kind:'wait',available:pending,reason:pending?'已有批准试验尚缺结果，避免重复安排相同工作。':'目前没有待反馈的批准试验。',expectedLearning:'等待已安排工作的实际观察。',requiredInputs:'未完成试验的样品及结果记录。',cost:'不追加动作。'},
  {kind:'ask-researcher',available:true,reason:'关键输入或科学解释仍不充分时，明确需要补充的信息。',expectedLearning:'消除影响下一步选择的关键未知。',requiredInputs:'具体缺口、观察或研究决策。',cost:'暂停自动推进，保留当前记录。'},
  {kind:'compute',available:computationPrepared,reason:computationPrepared?'已准备计算程序和当前来源；执行时仍需核对受限容器是否可用。':'计算尚需明确程序、当前来源、预期输出和执行额度。',expectedLearning:'用指定计算方法检查可检验的预测。',requiredInputs:'方法、程序、当前来源、预期输出及运行额度。',cost:'受限本地容器计算；结果为派生数据，不执行实验。'},
  {kind:'stop',available:true,reason:'达到停止条件或投入不再合理时，可以建议结束这条路线。',expectedLearning:'明确停止理由和仍未解决的问题。',requiredInputs:'研究人员的路线决策与停止依据。',cost:'停止建议不会自动终止项目。'},
 ];
 return {...(context.researchDecision?{modelDecision:context.researchDecision.decision}:{}),version:'research-action-comparison-v1',selectedKind:selected,selectionReason:stopped?state.decisionNote:state?.nextAction?.rationale||'尚未选择下一步。',authority:'operational prerequisite comparison; no calibrated information-gain or scientific-success score',options:options.map(o=>({...o,status:stopped?'paused':o.kind===selected?'selected':o.available?'alternative':'needs-input'}))};
}
