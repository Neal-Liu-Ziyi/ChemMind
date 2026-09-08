import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useSearchParams} from 'react-router-dom';
import {Activity,ChevronRight,Clock3,ExternalLink,LoaderCircle,UsersRound} from 'lucide-react';
import {researchChatApi} from './research-chat-api';
import {AgentRuntimePage} from './AgentRuntimePage';
import {LiteratureNumbers} from './ChatLiteratureSummary';
import type {Project,ResearchBrief} from './types';
import {useTranslation} from './localization';

const duration=(ms:number|null)=>ms===null?'—':ms<1000?`${Math.round(ms)} ms`:ms<60000?`${(ms/1000).toFixed(1)} s`:`${Math.floor(ms/60000)} min ${Math.floor(ms/1000)%60} s`;
export function ResearchActivityPage({project,brief}:{project:Project;brief?:ResearchBrief|null}) {
  const {t}=useTranslation();const [params,setParams]=useSearchParams();
  const [before,setBefore]=useState<string|undefined>(),[cursors,setCursors]=useState<Array<string|undefined>>([]),[advanced,setAdvanced]=useState(!!params.get('runId'));
  const list=useQuery({queryKey:['research-activities',project.id,before],queryFn:()=>researchChatApi.activities(project.id,before),refetchInterval:3000});
  const rows=list.data?.activities||[];
  const selected=params.get('jobId')||rows[0]?.id;
  const detail=useQuery({queryKey:['research-activity',project.id,selected],queryFn:()=>researchChatApi.activity(project.id,selected!),enabled:!!selected,refetchInterval:2500});
  const job=detail.data?.activity;
  const stateLabel=(state:string)=>({queued:t('Queued','排队中'),running:t('Running','进行中'),completed:t('Completed','已完成'),failed:t('Failed','失败'),cancelled:t('Stopped','已停止'),'awaiting-budget':t('Awaiting budget','等待预算选择')}[state]||state);
  const stage=(phase:string|null)=>({context:t('Assembling project context','整理项目上下文'),understanding:t('Understanding and query planning','理解问题与查询规划'),searching:t('Searching literature','检索文献'),selecting:t('Selecting papers','筛选论文'),reading:t('Acquiring and reading sources','获取与读取来源'),writing:t('Synthesizing the answer','综合分析与报告'),verifying:t('Checking citations','核对引用'),queued:t('Waiting in queue','等待处理')}[phase||'']||stateLabel(phase||''));
  const stopReason=(reason:string|null)=>({completed:t('Task completed','任务完成'),'no-further-queries':t('The model proposed no further searches','模型未提出进一步检索'),'budget-limit':t('Stopped at the research budget limit','达到本次研究预算上限'),'candidate-limit':t('Reached the candidate limit','达到候选数量上限'),'round-limit':t('Reached the research round limit','达到研究轮数上限'),'time-limit':t('Reached the time limit','达到任务时限'),'additional-research-interrupted':t('Additional research interrupted; earlier report retained','补充研究中断，保留已有报告'),'partial-report':t('Partial report retained; detailed reason not recorded','保留阶段报告，未记录详细原因'),'execution-failed':t('Execution failed','执行失败'),'user-stopped':t('Stopped by researcher','研究人员停止'),'project-deleted':t('Project moved to recycle bin','项目移入回收站'),'retries-exhausted':t('Interrupted repeatedly; retry limit reached','多次中断，达到重试上限'),'service-restarted':t('Service restarted; task returned to queue','服务重启，任务重新排队'),'user-retry':t('Researcher requested retry','研究人员重试')}[reason||'']||reason||'');
  const eventLabel=(type:string,phase:string|null)=>({queued:t('Queued','任务入队'),started:t('Execution started','开始执行'),phase:stage(phase),'model-started':t('Model request started','开始模型请求'),'model-completed':t('Model request completed','模型请求完成'),'model-failed':t('Model request failed','模型请求失败'),checkpoint:t('Intermediate report saved','阶段报告已保存'),'stop-requested':t('Stop requested','已请求停止'),completed:t('Task completed','任务结束'),failed:t('Task failed','任务失败'),cancelled:t('Task stopped','任务停止'),requeued:t('Returned to queue','重新排队')}[type]||type);
  const modelPhase=(schema:string|null)=>schema?.includes('plan')?t('Query planning','问题与查询规划'):schema?.includes('reading')?t('Paper selection','论文筛选'):schema?.includes('answer')?t('Answer synthesis','综合回答'):t('Recorded call','已记录调用');
  const counts=list.data?.counts||{};
  const reasonLabel=(reason:string|null)=>reason==='budget-increase-required'?t('Waiting for a budget decision','等待研究人员选择新的额度'):reason==='budget-increased'?t('Budget increased by researcher','研究人员已增加额度'):stopReason(reason);
  const select=(id:string)=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('jobId',id);return next;});
  const context=(pathname:string,extra:Record<string,string>={})=>({pathname,search:new URLSearchParams({programId:project.programId,projectId:project.id,...extra}).toString()});
  return <div className="route-page research-activity-page">
    <header className="route-heading"><div><span className="page-kicker">{project.programName}</span><h1>{t('Research activity','研究活动')}</h1><p>{project.name}</p></div><span className="count-label">{Object.values(counts).reduce((a,b)=>a+b,0)} {t('tasks','个任务')}</span></header>
    <div className="activity-overview">{(['running','queued','awaiting-budget','completed','cancelled','failed'] as const).map(state=><div key={state}><strong>{counts[state]||0}</strong><span>{stateLabel(state)}</span></div>)}</div>
    {list.isError&&<p role="alert">{(list.error as Error).message}</p>}
    <div className="activity-layout">
      <section className="workspace-section activity-task-list" aria-label={t('Project tasks','项目任务')}>
        <h2>{t('Tasks and conversations','任务与对话')}</h2>
        {list.isPending&&!rows.length&&<p><LoaderCircle className="chat-spin" size={16}/>{t('Loading…','读取中…')}</p>}
        {rows.map(item=><button type="button" key={item.id} className={selected===item.id?'is-selected':''} onClick={()=>select(item.id)}><strong>{item.message.slice(0,120)}</strong><span>{item.kind==='research'?t('Literature research','文献调研'):item.kind==='intake'?t('Brief setup','完善简报'):item.kind==='analysis'?t('Analysis','结果分析'):t('Research conversation','研究对话')} · {item.cancelRequested&&item.state==='running'?t('Stopping','正在停止'):stateLabel(item.state)}{item.partial&&item.state==='completed'?` · ${t('Partial report','阶段报告')}`:''}</span><small>{new Date(item.createdAt).toLocaleString()}</small></button>)}
        {!list.isPending&&!rows.length&&!list.isError&&<div className="activity-empty"><Activity size={22}/><p>{t('No research tasks yet. Start a conversation or literature research in this project.','当前项目还没有研究任务。可以从聊天提问或开始文献调研。')}</p><Link to={context('/workspace')}>{t('Open chat','打开聊天')}</Link></div>}
        {!!cursors.length&&<button type="button" className="activity-load-more" disabled={list.isFetching} onClick={()=>{setBefore(cursors.at(-1));setCursors(cursors.slice(0,-1));}}>{t('Newer tasks','较新的任务')}</button>}
        {list.data?.nextCursor&&<button type="button" className="activity-load-more" disabled={list.isFetching} onClick={()=>{setCursors([...cursors,before]);setBefore(list.data!.nextCursor!);}}>{t('Earlier tasks','更早的任务')}</button>}
      </section>
      <section className="workspace-section activity-detail" aria-label={t('Task details','任务详情')}>
        {detail.isError?<p role="alert">{(detail.error as Error).message}</p>:job&&detail.data?<>
          <div className="activity-detail-heading"><h2>{job.message.length>180?`${job.message.slice(0,180)}…`:job.message}</h2><span className={`record-status status-${job.state}`}>{stateLabel(job.state)}</span></div>
          {job.message.length>180&&<details className="activity-request"><summary>{t('Full request','完整请求')}</summary><p>{job.message}</p></details>}
          <div className="activity-links"><Link to={{...context('/workspace',{sessionId:job.sessionId}),hash:`#chat-${job.id}`}}><ExternalLink size={14}/>{t('Open conversation','查看对话')}</Link><Link to={context('/sources',{answerId:job.id})}>{t('Literature and acquisition details','文献与获取明细')}</Link></div>
          <div className="activity-metrics"><div><strong>{job.modelCallCount}</strong><span>{t('Recorded model requests','已记录模型请求')}</span></div><div><strong>{duration(job.elapsedMs)}</strong><span>{job.state==='queued'?t('Waiting time','排队时间'):job.timingEstimated?t('Created to last update, including queue','创建至最后更新，含排队'):t('Current execution time','本次执行耗时')}</span></div></div>
          <p><LiteratureNumbers counts={{candidates:job.statistics.candidates??undefined,acquired:job.statistics.acquired??undefined,pages:job.statistics.pages??undefined}}/></p>
          {job.stopReason?<p className="activity-outcome"><strong>{t('Status reason: ','状态说明：')}</strong>{reasonLabel(job.stopReason)}</p>:<p className="activity-outcome"><Clock3 size={15}/> {job.cancelRequested?t('Stopping','正在停止'):stage(job.phase)}</p>}
          {job.error&&<p className="management-notice is-error">{job.error}</p>}
          {!!detail.data.warnings.length&&<details><summary>{t('Limitations and notices','限制与说明')}</summary>{detail.data.warnings.map((w,i)=><p key={i}>{w}</p>)}</details>}
          <h3>{t('Execution stages','执行阶段')}</h3>
          {!detail.data.historyAvailable?<p className="activity-legacy-note">{t('This older task has no detailed stage timestamps. Its saved result and model-call summary are shown; stages are not reconstructed.','旧任务未保存详细阶段时间。这里展示已有结果和模型调用摘要，不补造执行过程。')}</p>:<ol className="activity-timeline">{detail.data.events.map(event=><li key={event.sequence}><time>{new Date(event.createdAt).toLocaleTimeString()}</time><div><strong>{eventLabel(event.type,event.phase)}</strong>{event.attempt>1&&<small>{t(`Attempt ${event.attempt}`,`第 ${event.attempt} 次执行`)}</small>}{event.details.round&&<small>{t(`Research round ${event.details.round}`,`第 ${event.details.round} 轮研究`)}</small>}{event.details.model&&<small>{event.details.model}</small>}{event.details.reasonCode&&<small>{stopReason(event.details.reasonCode)}</small>}{event.details.queries?.map(q=><p key={q}>{q}</p>)}{event.details.candidates!==undefined&&<small><LiteratureNumbers counts={event.details}/></small>}</div></li>)}</ol>}
          <h3>{t('Model requests','模型请求')}</h3>
          {!detail.data.modelCalls.length?<p>{t('No model request recorded yet.','尚无模型请求记录。')}</p>:<div className="activity-model-calls">{detail.data.modelCalls.map((call,index)=><article key={call.callId}><strong>{index+1}. {modelPhase(call.schema)}</strong><span>{call.model||t('Model name not recorded','未记录模型名称')} · {call.status==='completed'?t('Completed','完成'):call.status==='failed'?t('Failed','失败'):call.status==='interrupted'?t('Interrupted','中断'):call.status==='running'?t('In progress','进行中'):t('Historical record','历史记录')}</span><small>{t('Duration','耗时')} {duration(call.durationMs)} · {t('Input','输入')} {call.inputTokens??'—'} / {t('Output','输出')} {call.outputTokens??'—'} tokens</small></article>)}</div>}
          {!!detail.data.citationGroups.length&&<details className="activity-sources"><summary>{t(`Cited ${detail.data.citationSummary.papers} papers · ${detail.data.citationSummary.pageReferences} page references`,`引用 ${detail.data.citationSummary.papers} 篇文献 · ${detail.data.citationSummary.pageReferences} 处页面引用`)}</summary>{detail.data.citationGroups.map(group=><article key={group.id}><strong>{group.title}</strong><div>{group.citations.map(source=><a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.pageNumber?t(`Page ${source.pageNumber}`,`第 ${source.pageNumber} 页`):source.kind==='abstract'?t('Abstract','摘要'):t('Metadata','元数据')}</a>)}</div></article>)}</details>}
        </>:<p>{selected?t('Loading task details…','正在读取任务详情…'):t('Select a task to see its activity.','选择任务后查看实际执行情况。')}</p>}
      </section>
    </div>
    <details className="activity-advanced" open={advanced} onToggle={event=>setAdvanced(event.currentTarget.open)}><summary><UsersRound size={17}/>{t('Advanced: multi-agent runs','高级详情：原有多 Agent Run')} · {list.data?.legacyRunCount||0}<ChevronRight size={16}/></summary>{advanced&&<AgentRuntimePage project={project} brief={brief} view="team"/>}</details>
  </div>;
}
