import {progressHash} from './research-progress-policy.mjs';
import {compareResearchActions} from './research-action-comparison.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const DATA_ACTION_VERSION='local-result-analysis-v2';
export function resultAnalysisInput(state,context){
 const a=state?.nextAction;if(!a||a.kind!=='analyze-data'||!['ready','proposed'].includes(a.status)||['blocked','stopped'].includes(state.status))return null;
 const questions=state.questions.filter(q=>a.questionIds.includes(q.id)&&q.status==='open');if(!questions.length)return null;
 const selected=a.sourceIds.map(id=>context.sourceOptions.find(s=>s.id===id));if(!selected.length||selected.some(s=>!s))return null;
 const results=selected.filter(s=>s.kind==='experiment-result'&&s.analysis);if(!results.length)return null;
 const resultIds=new Set(results.map(r=>r.recordId));
 const input={version:DATA_ACTION_VERSION,stageQuestion:state.stageQuestion,questions:questions.map(q=>({id:q.id,text:q.text})),sourceContextHash:context.contextHash,results:results.map(s=>({sourceId:s.id,resultId:s.recordId,label:s.label,version:s.version,experimentId:s.experimentId,recordingMode:s.recordingMode,analysis:s.analysis})),batches:(context.batchReports||[]).filter(b=>b.report.sourceRevisions?.some(r=>resultIds.has(r.resultId))),pending:context.pendingExperiments?.[0]?.total||0,hypotheses:context.sourceOptions.filter(s=>s.kind==='formal-hypothesis').map(s=>({id:s.id,version:s.version,statement:s.statement||s.label})),decision:compareResearchActions(state,context)};
 input.decisionRule=a.decisionRule;input.requiredInputs=a.requiredInputs;
 return {input,inputHash:progressHash(canonical({...input,decision:undefined}))};
}
export function analyzeResearchResults(input){
 if(input.version!==DATA_ACTION_VERSION||!input.results?.length||input.results.length>20)throw new Error('Invalid result-analysis input');
 const gaps=[],checks=input.results.map(r=>({sourceId:r.sourceId,label:`${r.label||r.resultId} · v${r.version}`,pages:[],url:'',metrics:r.analysis.checks.map(c=>({name:c.metricName,role:c.basis,value:c.normalizedValue===null?c.status:String(c.normalizedValue),unit:c.normalizedUnit,usable:c.usable})),recordingMode:r.recordingMode}));
 const affected=input.results.filter(r=>r.analysis.requiresReconciliation||r.analysis.nextAction==='ask-researcher'||r.analysis.checks.some(c=>!c.usable));
 if(affected.length)gaps.push({code:'measurement-review-required',sourceIds:affected.map(r=>r.sourceId),detail:'测量有效性、实际条件或影响核对仍有问题，不能据此确认科学解释。'});
 const batches=input.batches.map(b=>({approvalId:b.approvalId,inputHash:b.inputHash,...b.report}));
 for(const b of batches){
  if(b.statuses.pending||b.statuses.withdrawn||b.statuses.unavailable)gaps.push({code:'batch-coverage-incomplete',sourceIds:[],detail:`批次中仍有 ${b.statuses.pending} 项待反馈、${b.statuses.withdrawn} 项撤回、${b.statuses.unavailable} 项记录不可用；这些缺失不能视为阴性结果。`});
  if(b.omittedGroups)gaps.push({code:'bounded-group-coverage',sourceIds:[],detail:`本次汇总未展开 ${b.omittedGroups} 个分组，请查看批次详情。`});
  if(b.omittedComparisons)gaps.push({code:'bounded-comparison-coverage',sourceIds:[],detail:`本次汇总未展开 ${b.omittedComparisons} 个比较，请查看当前批次的完整结果。`});
  if(b.groups.some(g=>g.count<2))gaps.push({code:'limited-replication',sourceIds:[],detail:'部分组的有效数值不足两次，不能据此确认重复性。'});
  if(b.issues.length)gaps.push({code:'batch-comparability-limits',sourceIds:[],detail:'批次存在测量口径、样品身份或条件方面的限制；详见保留的批次记录。'});
 }
 const comparisons=batches.flatMap(b=>b.comparisons.map(c=>({approvalId:b.approvalId,...c})));
 if(comparisons.some(c=>!c.uncertainty))gaps.push({code:'comparison-uncertainty-unavailable',sourceIds:input.results.map(r=>r.sourceId),detail:'部分历史比较缺少重复与不确定性信息，需要根据当前批次重新整理，不能只依赖均值差。'});
 const uncertaintyReasons=[...new Set(comparisons.flatMap(c=>c.uncertainty?.reasons||[]))];
 const uncertaintyLabels={'insufficient-replicates':'部分比较的任一侧不足两条有效数值','replicate-spread-unavailable':'重复测量的波动暂无法计算','planned-replicates-incomplete':'尚未覆盖该组计划重复或完整测量口径','within-group-sample-reuse':'同组重复使用了样品身份','between-group-sample-reuse':'两组共享样品身份，不能按独立组解释','sample-identity-missing':'有样品身份缺失','reported-uncertainty-not-propagated':'已报告的测量不确定性尚未传播'};
 if(uncertaintyReasons.length)gaps.push({code:'comparison-uncertainty-limits',sourceIds:input.results.map(r=>r.sourceId),detail:uncertaintyReasons.map(r=>uncertaintyLabels[r]||r).join('；')+'。均值差不能单独证明改进。'});
 if(!comparisons.length)gaps.push({code:'no-comparable-contrast',sourceIds:input.results.map(r=>r.sourceId),detail:'当前没有满足比较条件的组间差值；不把不可比较的数据强行排序。'});
 const nextAction=affected.length?'measurement-check':input.pending?'wait':input.hypotheses.length?'propose-experiment':'ask-researcher';
 return {version:DATA_ACTION_VERSION,sourceContextHash:input.sourceContextHash,checks,gaps,batches,comparisons,omittedComparisons:batches.reduce((n,b)=>n+(b.omittedComparisons||0),0),decision:input.decision,summary:`已整理 ${input.results.length} 条当前结果及 ${batches.length} 个关联批次，保留 ${comparisons.length} 项描述性比较和 ${gaps.length} 项限制。这些差值尚不构成因果、显著性或反应成功结论。`,nextAction,requiredInputs:affected.length?'补齐有效测量与实际条件，并核对纠正的影响。':input.pending?'其余已批准试验的对应结果。':input.hypotheses.length?uncertaintyReasons.length?'先核对重复单位、样品身份和测量不确定性，再按研究模式选择下一轮观察或条件；不要只依据均值差。':'结合描述性比较审阅竞争解释，明确下一轮可区分的观察和停止条件。':'补充待检验解释及其与现有观察的关系。',authority:'local descriptive result analysis; scientific interpretation remains unreviewed',scientificConclusion:null,formalRecordsWritten:false,modelCalls:0};
}
