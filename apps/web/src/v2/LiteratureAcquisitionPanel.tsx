import {useState} from 'react';
import type {LiteratureReport} from './research-chat-api';
import {LiteratureNumbers,acquisitionReason} from './ChatLiteratureSummary';
import {useTranslation} from './localization';

export function LiteratureAcquisitionPanel({report,onSelect}:{report:LiteratureReport;onSelect:(id:string)=>void}) {
  const {t}=useTranslation();const [filter,setFilter]=useState('all');
  if(!report.jobs.length)return null;
  const states:Record<string,string>={pending:t('Pending','待处理'),acquiring:t('Acquiring','获取中'),acquired:t('Acquired','已获取'),reused:t('Reused','已复用'),failed:t('Failed','获取失败'),skipped:t('Skipped','已跳过')};
  return <section className="workspace-section answer-literature-panel">
    <label className="field-group"><span>{t('Literature for this answer','查看这份回答的文献')}</span><select aria-label={t('Research answer','研究回答')} value={report.job?.id||''} onChange={e=>onSelect(e.target.value)}>{report.jobs.map(j=><option key={j.id} value={j.id}>{new Date(j.createdAt).toLocaleString()} · {j.message.slice(0,90)}</option>)}</select></label>
    {report.job&&<><p><LiteratureNumbers counts={report.job.statistics}/></p><small>{t('Acquired PDFs and cited papers are different counts. The document badges below refer to this selected answer.','已获取PDF与已引用论文分别统计。下方文献标记对应当前所选回答。')}</small></>}
    <details className="acquisition-details"><summary>{t('Acquisition and selection details','文献获取与筛选明细')}{report.historyAvailable?` · ${report.acquisition.length}`:''}</summary>
      {!report.historyAvailable?<p>{t('This older task did not record per-paper acquisition failures or skip reasons. Available receipts and citations are shown without inferring missing reasons.','这次旧任务未记录逐篇获取失败或跳过原因。这里只展示已有获取凭据和引用信息，不补猜缺失原因。')}</p>:<>
        <label>{t('Filter results','筛选结果')}<select aria-label={t('Acquisition result filter','获取结果筛选')} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t('All','全部')}</option><option value="success">{t('Acquired or reused','已获取或复用')}</option><option value="failed">{t('Failed','获取失败')}</option><option value="skipped">{t('Skipped','已跳过')}</option></select></label>
        <div className="acquisition-list">{report.acquisition.filter(r=>filter==='all'||filter==='success'&&['acquired','reused'].includes(r.status)||r.status===filter).map((record,index)=><article key={record.doi||`${record.title}:${index}`}><div className="acquisition-heading"><strong>{record.title}</strong><span>{states[record.status]||record.status}</span></div><p>{acquisitionReason(record.reasonCode,t)}</p>{record.status==='acquiring'&&report.job&&!['queued','running'].includes(report.job.state)&&<small>{t('Task ended before a final acquisition outcome was recorded.','任务结束前未记录最终获取结果。')}</small>}{record.url&&/^https:\/\//.test(record.url)&&<a href={record.url} target="_blank" rel="noreferrer">{t('Open source page','查看来源页面')}</a>}{(record.events||[]).length>1&&<details><summary>{t('Attempt history','处理过程')}</summary>{(record.events||[]).map((event,i)=><p key={i}>{t(`Round ${event.round}`,`第 ${event.round} 轮`)} · {acquisitionReason(event.reasonCode,t)}</p>)}</details>}</article>)}</div>
        {report.acquisition.some(record=>record.screeningReason)&&<details><summary>{t('Screening decisions','逐篇筛选依据')}</summary>{report.acquisition.filter(record=>record.screeningReason).map((record,index)=><p key={`${record.doi||record.title}:${index}`}><strong>{record.title}</strong><br/>{record.screeningReason}</p>)}</details>}
        {report.acquisition.some(record=>record.fullTextUrl)&&<details><summary>{t('Full-text versions located','找到的全文版本')}</summary>{report.acquisition.filter(record=>record.fullTextUrl&&/^https:\/\//.test(record.fullTextUrl)).map((record,index)=><p key={`${record.doi||record.title}:${index}`}><a href={record.fullTextUrl!} target="_blank" rel="noreferrer">{record.title}</a>{record.fullTextVersion&&<small> · {record.fullTextVersion==='acceptedVersion'?t('Accepted manuscript','作者接受稿'):record.fullTextVersion==='publishedVersion'?t('Published version','出版版本'):record.fullTextVersion}</small>}</p>)}</details>}
        {!report.acquisition.length&&<p>{t('No online acquisition entries for this answer.','这份回答没有在线全文获取条目。')}</p>}
      </>}
    </details>
  </section>;
}
