import {useState} from 'react';
import {Clock3,LoaderCircle} from 'lucide-react';
import {researchChatApi,type ChatJob} from './research-chat-api';
import {useTranslation} from './localization';

export function ChatBudgetPrompt({job,editable,onChange}:{job:ChatJob;editable:boolean;onChange:()=>Promise<void>}) {
  const {t}=useTranslation();
  const request=job.budgetRequest!;
  const freshMode=request.limits.accounting==='uncached-input-output-v1';
  const [choice,setChoice]=useState('suggested'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const larger={perCallTokens:Math.min(256000,request.suggested.perCallTokens*2),totalTokens:Math.max(request.suggested.totalTokens,Math.min(1000000,request.suggested.totalTokens*2)),modelCalls:Math.max(request.suggested.modelCalls,Math.min(40,request.suggested.modelCalls+4))};
  const selected=choice==='larger'?larger:request.suggested;
  const act=async(continueTask:boolean|'optimize'|'automatic')=>{
    if(busy)return;setBusy(true);setError('');
    try {if(continueTask==='automatic')await researchChatApi.continueAutomatically(job.projectId,job.id,request.id);else if(continueTask==='optimize')await researchChatApi.resumeOptimized(job.projectId,job.id,request.id);else if(continueTask)await researchChatApi.increaseBudget(job.projectId,job.id,{requestId:request.id,budget:selected});else await researchChatApi.finish(job.projectId,job.id,request.id);await onChange();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const amount=(n:number)=>n.toLocaleString();
  return <section className="chat-budget-prompt" aria-label={t('Research budget decision','研究预算选择')}>
    <strong><Clock3 size={17}/>{request.canOptimize?t('Research paused · optimized continuation available','研究已暂停 · 可优化后继续'):request.kind==='context'?t('Request context is too long','单次请求上下文过长'):request.kind==='calls'?t('Task call limit reached','已达到任务调用次数上限'):t('Research paused · work allowance needed','研究已暂停 · 工作量额度不足')}</strong>
    <p>{t('Completed work is saved. Continue within the available limits, or finish with a report of the findings so far.','已完成的工作已保存。可以在可用额度内继续，也可以直接整理已有结果。')}</p>
    {request.canContinue&&<p>{t('Continue once to enable automatic allowance renewal for this task only. Subsequent renewals will not ask again and will use additional model tokens. You can stop at any time.','点击继续后，仅本任务自动续额度，后续不再反复询问，并会继续消耗模型 token。你可以随时停止。')}{request.usedTokens!=null&&` ${t('Used','已累计使用')} ${amount(request.usedTokens)} tokens`}</p>}
    <details><summary>{t('Usage and continuation options','用量与继续选项')}</summary>
    {request.canOptimize&&<p>{t('Reuse the completed plan and switch to chunk-based analysis within the remaining allowance. This uses model tokens but does not increase your limits.','可复用已完成的规划，改用切片分批分析。继续会消耗剩余 token，但不增加当前额度。')}</p>}
    <p>{t('Finish this round to compile saved findings, reading excerpts and the literature list without another model call.','结束本轮后直接汇编已保存的研究判断、阅读摘录和文献清单，不再调用模型。')}</p>
    <p>{request.resumeAvailable?t('Search results, downloaded files and completed model steps are saved. Increase the budget to continue from the paused step.','检索结果、已下载文件和完成的模型步骤已保存。增加额度后从暂停处继续。'):t('Downloaded files are preserved. This older task has no saved model checkpoint; continuing will rerun the analysis using available files.','已下载文件仍保留。这条旧任务没有模型断点；继续后将利用已有文件重新分析。')}</p>
    {request.nextAction&&<p>{t('Next planned step: ','下一步计划：')}{({review:t('Assess evidence gaps and next actions','检查证据缺口和后续动作'),screen:t('Screen candidate abstracts against project needs','结合项目需求筛选候选摘要'),report:t('Produce the final report for this phase','生成本阶段的完整报告'),plan:t('Plan the next task using project context','结合项目上下文规划下一步')} as Record<string,string>)[request.nextAction]||request.nextAction}</p>}
    <p>{t('Full context per request','单次完整上下文上限')}：{amount(request.limits.perCallTokens)} tokens</p>
    <p>{freshMode?t('New-token allowance','累计新增 token 额度'):t('Legacy total-token allowance','旧任务累计 token 额度')}：{amount(request.limits.totalTokens)}{request.usedTokens!=null?` · ${t('Used','已使用')} ${amount(request.usedTokens)}`:''}</p>
    {freshMode&&<p>{t('Reported cache reads are excluded from new-token usage; cache writes and outputs count. Full context still includes all input. This is workload accounting, not a monetary estimate.','仅已报告的缓存读取不扣新增额度；缓存写入和输出仍计入。上下文仍包含全部输入。这是工作量统计，不是费用估算。')}{request.rawTokens!=null&&` ${t('Raw total','原始总量')} ${amount(request.rawTokens)} · ${t('Cache reads','缓存读取')} ${request.cachedTokens==null?t('not reported','未报告'):amount(request.cachedTokens)}`}</p>}
    {!!request.uncertainTokens&&<p>{t(`${amount(request.uncertainTokens)} reserved tokens belong to requests with unconfirmed outcomes; this allowance remains reserved to avoid overspending.`,`有 ${amount(request.uncertainTokens)} tokens 对应的请求结果尚未确认，暂保留这部分额度，避免重复派发导致超额。`)}</p>}
    {!request.canContinue&&request.canIncrease?<>
      <label>{t('Choose the new budget','选择新的额度')}<select aria-label={t('New research budget','新的研究额度')} value={choice} disabled={busy||!editable} onChange={event=>setChoice(event.target.value)}>
        <option value="suggested">{t('Recommended','建议额度')} · {amount(request.suggested.totalTokens)} tokens</option>
        <option value="larger">{t('Larger allowance','更大额度')} · {amount(larger.totalTokens)} tokens</option>
      </select></label>
      <small>{t(`Full context limit ${amount(selected.perCallTokens)} tokens per request; ${selected.modelCalls} calls per task. These limits do not estimate model prices.`,`每次完整上下文上限 ${amount(selected.perCallTokens)} tokens；任务最多 ${selected.modelCalls} 次调用。这些额度不估算模型价格。`)}</small>
    </>:!request.canContinue&&<p>{t('No valid allowance increase is available for this pause. Keep the completed results; the limiting step may need a smaller input or a different execution plan.','此次暂停没有可用的额度增加方案。可先整理已完成结果；受限步骤可能需要拆小输入或调整执行计划。')}</p>}
    </details>
    {error&&<p role="alert">{error}</p>}
    <div className="chat-budget-actions">{request.canOptimize&&<button type="button" disabled={busy||!editable} onClick={()=>void act('optimize')}>{t('Continue with optimized workflow · same limits','按新流程继续 · 不增加额度')}</button>}<button type="button" disabled={busy||!editable||!(request.canContinue||request.canIncrease)} onClick={()=>void act(request.canContinue?'automatic':true)}>{busy&&<LoaderCircle className="chat-spin" size={15}/>} {request.canContinue?t('Continue · do not ask again for this task','继续运行 · 本任务不再询问'):t('Increase budget and continue','增加额度并继续')}</button><button type="button" disabled={busy||!editable} onClick={()=>void act(false)}>{t('Finish and compile report','结束搜索并整理报告')}</button></div>
  </section>;
}
