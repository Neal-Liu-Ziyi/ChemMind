import {progressHash} from './research-progress-policy.mjs';
import {researchDecisionRecordHash} from './research-decision-policy.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const cycleHash=v=>progressHash(canonical(v));
export function validateCycleLimits(input){
 if(input!=null&&(typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['maxRounds','totalTokens','modelCalls','maxMinutes'].includes(k))))throw new Error('Invalid continuous research limits');
 const limits={maxRounds:input?.maxRounds??3,totalTokens:input?.totalTokens??60000,modelCalls:input?.modelCalls??8,maxMinutes:input?.maxMinutes??15};
 for(const [k,min,max] of [['maxRounds',1,6],['totalTokens',8000,200000],['modelCalls',1,24],['maxMinutes',1,30]])if(!Number.isInteger(limits[k])||limits[k]<min||limits[k]>max)throw new Error('Invalid continuous research limits');
 return limits;
}
export function researchCycleControlHash(progress){
 const overrides=progress.automation?.overrides||Object.keys(progress.state),manual=Object.fromEntries(overrides.map(k=>[k,progress.state[k]]));
 return cycleHash({stageQuestion:progress.state.stageQuestion,records:researchDecisionRecordHash(progress.context),manual});
}
export function cycleJobUsage(job){
 if(job.attempts===0)return {tokens:0,calls:0,basis:'not-started'};
 const usage=job.result?.budgetUsage,calls=job.result?.modelCalls;
 if(job.state==='completed'&&Number.isFinite(usage?.chargedTokens??usage?.tokens)&&Array.isArray(calls))return {tokens:Math.ceil(usage.chargedTokens??usage.tokens),calls:calls.length,basis:'reported'};
 return {tokens:job.budget.totalTokens,calls:job.budget.modelCalls,basis:'conservative-reservation'};
}
export function cyclePrompt(progress,ordinal){return `继续推进本项目当前研究问题（第 ${ordinal} 轮）。只使用本项目已有文献、已保存补读结果和正式实验记录，不联网、不下载新资料。先核对上一轮行动结果，必要时返回 researchDecision：选择一个现有开放问题，提出具体 focusQuestion，比较至少两种下一步行动并引用当前原句。不要重复已经完成的相同问题和来源读取。缺少有效数据时请求必要信息；需要研究人员决策、实验审批或实际执行时明确等待。不得自行修改正式科学记录、扩大范围或提高额度。当前阶段问题：${progress.state.stageQuestion}`;}
