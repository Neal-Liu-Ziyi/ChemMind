import {useState} from 'react';
import {Clock3,LoaderCircle} from 'lucide-react';
import {researchChatApi,type ChatJob} from './research-chat-api';
import {useTranslation} from './localization';

export function ChatBudgetPrompt({job,editable,onChange}:{job:ChatJob;editable:boolean;onChange:()=>Promise<void>}) {
  const {t}=useTranslation();
  const request=job.budgetRequest!;
  const [choice,setChoice]=useState('suggested'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const selected=choice==='larger'?{perCallTokens:Math.min(256000,request.suggested.perCallTokens*2),totalTokens:Math.min(1000000,request.suggested.totalTokens*2),modelCalls:Math.min(40,request.suggested.modelCalls+4)}:request.suggested;
  const act=async(continueTask:boolean|'optimize')=>{
    if(busy)return;setBusy(true);setError('');
    try {if(continueTask==='optimize')await researchChatApi.resumeOptimized(job.projectId,job.id,request.id);else if(continueTask)await researchChatApi.increaseBudget(job.projectId,job.id,{requestId:request.id,budget:selected});else await researchChatApi.finish(job.projectId,job.id,request.id);await onChange();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const amount=(n:number)=>n.toLocaleString();
  return <section className="chat-budget-prompt" aria-label={t('Research budget decision','研究预算选择')}>
    <strong><Clock3 size={17}/>{request.canOptimize?t('Research paused · optimized continuation available','研究已暂停 · 可优化后继续'):t('Research paused · more budget needed','研究已暂停 · 需要增加额度')}</strong>
    {request.canOptimize&&<p>{t('Reuse the completed plan and switch to chunk-based analysis within the remaining allowance. This uses model tokens but does not increase your limits.','可复用已完成的规划，改用切片分批分析。继续会消耗剩余 token，但不增加当前额度。')}</p>}
    <p>{t('You can end this round now and receive the retained findings, reading excerpts and literature list. We use the remaining allowance for synthesis when possible; if it is insufficient, we compile saved records without another model call.','你也可以现在结束本轮，获得已有研究判断、阅读摘录和文献清单。有剩余额度时用于整理；额度不足时直接汇编保存记录，不再调用模型。')}</p>
    <p>{request.resumeAvailable?t('Search results, downloaded files and completed model steps are saved. Increase the budget to continue from the paused step.','检索结果、已下载文件和完成的模型步骤已保存。增加额度后从暂停处继续。'):t('Downloaded files are preserved. This older task has no saved model checkpoint; continuing will rerun the analysis using available files.','已下载文件仍保留。这条旧任务没有模型断点；继续后将利用已有文件重新分析。')}</p>
    {request.nextAction&&<p>{t('Next planned step: ','下一步计划：')}{({review:t('Assess evidence gaps and next actions','检查证据缺口和后续动作'),screen:t('Screen candidate abstracts against project needs','结合项目需求筛选候选摘要'),report:t('Produce the final report for this phase','生成本阶段的完整报告'),plan:t('Plan the next task using project context','结合项目上下文规划下一步')} as Record<string,string>)[request.nextAction]||request.nextAction}</p>}
    <p>{t('Current limits','当前额度')}：{t('per request','单次')} {amount(request.limits.perCallTokens)} / {t('total','任务累计')} {amount(request.limits.totalTokens)} tokens{request.usedTokens!=null?` · ${t('Used','已使用')} ${amount(request.usedTokens)}`:''}</p>
    {request.canIncrease?<>
      <label>{t('Choose the new budget','选择新的额度')}<select aria-label={t('New research budget','新的研究额度')} value={choice} disabled={busy||!editable} onChange={event=>setChoice(event.target.value)}>
        <option value="suggested">{t('Recommended','建议额度')} · {amount(request.suggested.totalTokens)} tokens</option>
        <option value="larger">{t('Larger allowance','更大额度')} · {amount(Math.min(1000000,request.suggested.totalTokens*2))} tokens</option>
      </select></label>
      <small>{t(`Includes at most ${amount(selected.perCallTokens)} tokens per model request and ${selected.modelCalls} model requests in total. Increasing the limit may incur additional model charges.`,`单次模型请求上限 ${amount(selected.perCallTokens)} tokens，任务累计最多 ${selected.modelCalls} 次模型请求。增加额度后继续执行可能产生额外模型费用。`)}</small>
    </>:<p>{t('The required allowance exceeds the supported limit. Keep the available results and continue with a narrower question.','所需额度已超过支持的上限。可以保留已有结果，再用更小范围的问题继续。')}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="chat-budget-actions">{request.canOptimize&&<button type="button" disabled={busy||!editable} onClick={()=>void act('optimize')}>{t('Continue with optimized workflow · same limits','按新流程继续 · 不增加额度')}</button>}<button type="button" disabled={busy||!editable||!request.canIncrease} onClick={()=>void act(true)}>{busy&&<LoaderCircle className="chat-spin" size={15}/>} {t('Increase budget and continue','增加额度并继续')}</button><button type="button" disabled={busy||!editable} onClick={()=>void act(false)}>{t('Finish and compile report','结束搜索并整理报告')}</button></div>
  </section>;
}
