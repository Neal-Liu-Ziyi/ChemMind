import {useEffect, useId, useRef, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {Activity, BookOpen, Check, ChevronDown, Circle, Clock3, FileText, LoaderCircle, Search, Square, TriangleAlert} from 'lucide-react';
import {researchChatApi, type ActivityDetail, type ChatJob} from './research-chat-api';
import {LiteratureNumbers} from './ChatLiteratureSummary';
import {ResearchStateSummary} from './ResearchStateSummary';
import {useTranslation} from './localization';

type Event = ActivityDetail['events'][number];
const isActive = (state: string) => state === 'queued' || state === 'running';

export const chatActivityPhaseLabel = (phase: string | null, t: (en: string, zh: string) => string) => ({
  queued: t('Waiting to start', '等待处理'),
  context: t('Preparing project context', '整理项目上下文'),
  understanding: t('Understanding the question and preparing a response', '理解问题与组织回应'),
  searching: t('Searching literature', '检索文献'),
  selecting: t('Selecting relevant papers', '筛选相关论文'),
  reading: t('Acquiring and reading sources', '获取与阅读材料'),
  writing: t('Synthesizing the answer', '综合分析与整理回答'),
  verifying: t('Checking citations', '核对引用'),
  reviewing:t('Reviewing evidence coverage and next steps','检查证据覆盖与下一步'),
  'preparing-research':t('Reusing project research records','整理与复用项目调研记录'),
  'awaiting-budget':t('Waiting for a budget decision','等待预算选择'),
})[phase || ''] || t('Processing the request', '处理当前请求');

export function ChatActivityPanel({job, programId}: {job: ChatJob; programId: string}) {
  const {t} = useTranslation();
  const active = isActive(job.state);
  // Follow the task lifecycle until the researcher chooses an open/closed state.
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const open = expanded ?? active;
  const panelId = useId();
  const list = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const detail = useQuery({
    queryKey: ['research-activity', job.projectId, job.id],
    queryFn: () => researchChatApi.activity(job.projectId, job.id),
    enabled: open,
    refetchInterval: query => open && (active || isActive(query.state.data?.activity.state || '')) ? 2000 : false,
  });
  const data = detail.data;
  const events = data?.events || [];
  useEffect(() => {
    if (open && followLatest.current && list.current)
      list.current.scrollTop = list.current.scrollHeight;
  }, [open, events.at(-1)?.sequence]);

  const phaseLabel = (phase: string | null) => chatActivityPhaseLabel(phase, t);
  const modelLabel = (schema?: string | null) => schema?.includes('plan')
    ? job.purpose === 'intake' || job.result?.kind === 'intake'
      ? t('Organizing brief information', '整理研究简报信息')
      : t('Understanding the question and planning next steps', '理解问题与规划后续步骤')
    : schema?.includes('evidence_batch') ? t('Extracting evidence from selected chunks', '分批提取切片证据')
    : schema?.includes('reading')||schema?.includes('screening') ? t('Assessing paper relevance', '评估论文相关性')
    : schema?.includes('coverage') ? t('Reviewing coverage and planning the next step','检查证据覆盖并规划下一步')
    : schema?.includes('answer') ? t('Preparing the answer from available materials', '结合已有材料整理回答')
    : t('Model request', '模型请求');
  const eventLabel = (event: Event) => ({
    queued: t('Request queued', '请求已排队'),
    started: t('Execution started', '开始处理请求'),
    phase: event.details.reasonCode==='provider-rate-limit-wait'
      ? t('Model service is busy; waiting to retry automatically', '模型服务繁忙，正在等待自动重试')
      : event.details.reasonCode==='provider-capacity-wait'
      ? t('Waiting for an available model slot', '正在排队等待模型服务') : phaseLabel(event.phase),
    checkpoint: t('Intermediate report saved', '阶段报告已保存'),
    'stop-requested': t('Stop requested', '已请求停止'),
    completed: t('Task completed', '任务已完成'),
    failed: t('Task failed', '任务失败'),
    cancelled: t('Task stopped', '任务已停止'),
    requeued: event.details.reasonCode==='budget-renewed-automatically'?t('Allowance renewed; continuing automatically','额度已自动续充，继续研究'):t('Returned to queue', '任务重新排队'),
  })[event.type] || t('Activity recorded', '已记录活动');
  const duration = (ms: number) => ms < 1000 ? t('Less than 1 s', '不足 1 秒') : ms < 60000
    ? t(`${Math.floor(ms / 1000)} s`, `${Math.floor(ms / 1000)} 秒`)
    : t(`${Math.floor(ms / 60000)} min ${Math.floor(ms / 1000) % 60} s`, `${Math.floor(ms / 60000)} 分 ${Math.floor(ms / 1000) % 60} 秒`);
  const heading = active ? job.cancelRequested ? t('Stopping', '正在停止') : phaseLabel(job.phase)
    : job.state === 'awaiting-budget' ? t('Paused · budget increase needed','已暂停 · 等待增加额度')
    : job.state === 'failed' ? t('Task failed · view activity', '任务失败 · 查看活动')
    : job.state === 'cancelled' ? t('Task stopped · view activity', '任务已停止 · 查看活动')
    : t('Activity completed', '活动已完成');
  const StatusIcon = active ? LoaderCircle : job.state === 'awaiting-budget' ? Clock3 : job.state === 'failed' ? TriangleAlert : job.state === 'cancelled' ? Square : Check;
  const stats = active || job.state !== 'completed' ? job.progress : {...job.progress, ...job.result?.statistics};
  const showStats = [stats.candidates, stats.acquired, stats.pages].some(value => value != null && (active || value > 0)) || job.result?.kind === 'research';
  const reused=new Set((job.progress.literatureAcquisition||job.result?.literatureAcquisition||[]).filter(record=>record.status==='reused').map(record=>record.documentId||record.doi||record.title)).size;
  const currentDetail = data?.activity.state === job.state;
  const entries = events.filter(event => !['model-completed', 'model-failed'].includes(event.type));

  return <section className={`chat-activity-panel ${open ? 'is-open' : ''}`} aria-label={t('Response activity', '本轮研究活动')}>
    <button type="button" className="chat-activity-toggle" aria-label={`${heading} · ${open ? t('Collapse', '收起') : t('Expand', '展开')}`} aria-expanded={open} aria-controls={panelId} onClick={() => {
      if (!open) followLatest.current = true;
      setExpanded(!open);
    }}>
      <StatusIcon size={16} className={active ? 'chat-spin' : undefined} aria-hidden="true"/>
      <span className="chat-activity-heading" role={active ? 'status' : undefined}>{heading}</span>
      <span className="chat-activity-toggle-label">{open ? t('Collapse', '收起') : t('Expand', '展开')}</span>
      <ChevronDown size={15} className="chat-activity-chevron" aria-hidden="true"/>
    </button>
    {showStats &&
      <div className="chat-activity-counts"><LiteratureNumbers counts={stats} imported={job.sourceMode==='imported'}/>{reused>0&&job.sourceMode!=='imported'&&<span> · {t(`Reused ${reused} project full texts`,`另复用 ${reused} 篇项目全文`)}</span>}</div>}
    {open && <div id={panelId} className="chat-activity-body">
      {!!job.progress.totalBatches&&<p className="chat-answer-basis">{t(`Batches completed ${job.progress.completedBatches??0}/${job.progress.totalBatches} · Active ${job.progress.activeBatches??0} · Concurrency ceiling ${job.progress.batchConcurrency??1}`,`批次完成 ${job.progress.completedBatches??0}/${job.progress.totalBatches} · 正在处理 ${job.progress.activeBatches??0} 批 · 并发上限 ${job.progress.batchConcurrency??1}`)}</p>}
      {active&&(job.purpose==='research'||!!stats.candidates)&&<p className="chat-answer-basis">{t('Research closes when evidence coverage is sufficient, two rounds add no full-text evidence, or the round limit is reached. Automatic allowance renewal requires one confirmation per task.','证据覆盖足够、连续两轮无新增全文证据或达到步数上限时会收尾；自动续额度每个任务只需确认一次。')}</p>}
      {!!data?.modelCalls.length&&<p className="chat-answer-basis">{t('Recorded input and output usage','已记录输入及输出用量')}：{data.modelCalls.reduce((sum,call)=>sum+(call.inputTokens??0)+(call.outputTokens??0),0).toLocaleString()} tokens{data.modelCalls.some(call=>call.inputTokens==null||call.outputTokens==null)&&t(' · Some requests have no usage report yet',' · 部分请求尚未报告用量')}</p>}
      <ResearchStateSummary summary={job.progress.researchSummary||job.result?.researchSummary}/>
      <div className="chat-activity-scroll" ref={list} tabIndex={0} aria-label={t('Execution steps', '执行步骤')} onScroll={event => {
        const element = event.currentTarget;
        followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 36;
      }}>
        {detail.isPending && <p className="chat-activity-notice">{t('Loading recorded activity…', '正在读取活动记录…')}</p>}
        {detail.isError && <p className="chat-activity-notice" role="status">{t('Activity details are temporarily unavailable.', '暂时无法读取活动详情。')} <button type="button" onClick={() => void detail.refetch()}>{t('Retry', '重试')}</button></p>}
        {data && !data.historyAvailable && <p className="chat-activity-notice">{t('This older task has no detailed step history.', '这条历史任务没有保存详细步骤记录。')}</p>}
        <ol className="chat-activity-events">
          {entries.map(event => {
            const call = event.type === 'model-started' ? data?.modelCalls.find(call => call.callId === event.details.callId && call.attempt === event.attempt) : undefined;
            const running = call?.status === 'running' && active && event.attempt === data?.activity.attempt;
            const failed = call?.status === 'failed' || event.type === 'failed';
            const stopped = call?.status === 'interrupted' || call?.status === 'running' && !active;
            const Icon = running ? LoaderCircle : failed ? TriangleAlert : call?.status === 'completed' ? Check
              : event.phase === 'searching' || event.phase === 'selecting' ? Search
              : event.phase === 'reading' ? BookOpen : event.phase === 'writing' || event.type === 'checkpoint' ? FileText
              : event.type === 'completed' ? Check : event.type === 'cancelled' ? Square : Circle;
            const label = event.type === 'model-started' ? modelLabel(event.details.schema) : eventLabel(event);
            return <li key={event.sequence} className={`${running ? 'is-running' : ''} ${failed ? 'is-failed' : ''}`}>
              <Icon size={14} className={running ? 'chat-spin' : undefined} aria-hidden="true"/>
              <div>
                <div className="chat-activity-event-heading"><span>{label}</span>
                  {call && <small>{running ? t('In progress', '进行中') : failed ? t('Failed', '失败') : stopped ? t('Interrupted', '已中断') : call.status === 'completed' ? t('Completed', '已完成') : t('Recorded', '已记录')}</small>}
                  <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'})}</time>
                </div>
                {(event.details.round || event.attempt > 1 || call?.model || call?.durationMs != null) && <small className="chat-activity-event-meta">
                  {[event.attempt > 1 ? t(`Attempt ${event.attempt}`, `第 ${event.attempt} 次执行`) : '', event.details.round ? t(`Research round ${event.details.round}`, `第 ${event.details.round} 轮研究`) : '', call?.model || '', call?.durationMs != null ? duration(call.durationMs) : ''].filter(Boolean).join(' · ')}
                </small>}
                {event.phase === 'searching' && Array.isArray(event.details.queries) && !!event.details.queries.length && <ul className="chat-activity-queries">{event.details.queries.map((query, index) => <li key={index}>{query}</li>)}</ul>}
                {(event.details.candidates != null || event.details.acquired != null || event.details.pages != null) && <small className="chat-activity-event-meta"><LiteratureNumbers counts={event.details} imported={job.sourceMode==='imported'}/></small>}
              </div>
            </li>;
          })}
        </ol>
        {data && !events.length && data.historyAvailable && <p className="chat-activity-notice">{t('Waiting for the first activity record…', '等待第一条活动记录…')}</p>}
      </div>
      <div className="chat-activity-footer">
        {currentDetail && <span><Clock3 size={13}/>{data.activity.timingScope==='all-attempts'?t('Total execution time','总执行耗时'):data.activity.timingEstimated ? t('Elapsed including queue', '耗时（含排队）') : job.state === 'queued' ? t('Waiting', '已等待') : t('Elapsed', '耗时')} {duration(data.activity.elapsedMs)} · {t(`${data.activity.modelCallCount} model requests`, `${data.activity.modelCallCount} 次模型请求`)}</span>}
        <Link to={{pathname: '/team', search: new URLSearchParams({projectId: job.projectId, programId, jobId: job.id}).toString()}}><Activity size={13}/>{t('Full activity details', '完整活动详情')}</Link>
      </div>
    </div>}
  </section>;
}
