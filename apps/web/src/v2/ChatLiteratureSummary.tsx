import {useState} from 'react';
import {AnswerLiteratureDialog} from './AnswerLiteratureDialog';
import {citationLabel} from './CitationMarkdown';
import type {ChatJob,ChatCitation,LiteratureReport,SearchExecution} from './research-chat-api';
import {useTranslation} from './localization';

export function LiteratureNumbers({counts,imported=false}:{counts:{candidates?:number;acquired?:number;pages?:number;mode?:string;inspectedPapers?:number;chunks?:number};imported?:boolean}) {
  const {t}=useTranslation();
  if(imported||counts.mode==='imported')return <span className="literature-numbers" title={t('These are existing project papers. Counts describe selected excerpts, not whole-paper reading.','统计项目已有文献与本轮分析片段，不代表全文通读。')}>{t(`Project papers ${counts.candidates??'—'}`,`项目文献 ${counts.candidates??'—'} 篇`)}{counts.inspectedPapers!=null&&t(` · Inspected ${counts.inspectedPapers} papers`, ` · 已分析 ${counts.inspectedPapers} 篇的片段`)}{counts.chunks!=null&&t(` · ${counts.chunks} chunks`,` · ${counts.chunks} 个切片`)}{t(` · Excerpts cover ${counts.pages??'—'} pages`,` · 涉及 ${counts.pages??'—'} 页`)}</span>;
  return <span className="literature-numbers" title={t('Counts refer to candidates, acquired PDFs and extracted pages; page text may be excerpted.','分别统计候选条目、已获取PDF和已提取页面；页面正文可能经过截取。')}>{t(`Found ${counts.candidates??'—'} candidates · Acquired ${counts.acquired??'—'} full texts · Read ${counts.pages??'—'} pages`,`发现 ${counts.candidates??'—'} 个候选 · 已获取 ${counts.acquired??'—'} 篇全文 · 已读取 ${counts.pages??'—'} 页`)}</span>;
}
export function SearchExecutionSummary({execution}:{execution:SearchExecution}) {
  const {t}=useTranslation();
  const label=execution.onlineCompleted?t('Online literature search completed','已执行在线文献检索')
    : ['failed','unavailable'].includes(execution.status)?t('Online literature search unsuccessful','在线文献检索未成功')
    : execution.localCompleted?t('Project literature searched · no online search','已检索项目文献 · 未进行在线检索')
    : execution.pagesRead?t('Read project materials · no online search','已读取项目材料 · 未进行在线检索')
    : t('No literature search performed in this reply','本轮未执行文献检索');
  return <small className="chat-answer-basis">{label}</small>;
}
export function ChatCitations({job,projectId,programId,onPreview}:{job:ChatJob;projectId:string;programId:string;onPreview:(c:ChatCitation)=>void}) {
  const [answerId,setAnswerId]=useState<string|null>(null);
  const {t}=useTranslation();const result=job.result!;
  const summary=result.citationSummary;
  const title=summary?.structureReferences?t(`${summary.structureReferences} structure records · ${summary.resultReferences||0} project results · ${summary.papers} papers`,`${summary.structureReferences} 条结构记录 · ${summary.resultReferences||0} 条项目结果 · ${summary.papers} 篇文献`):summary?.resultReferences&&!summary.papers?t(`Cited ${summary.resultReferences} project results`,`引用 ${summary.resultReferences} 条项目结果`):summary?t(`Cited ${summary.papers} papers · ${summary.pageReferences} page references`,`引用 ${summary.papers} 篇文献 · ${summary.pageReferences} 处页面引用`)+(summary.otherReferences?t(` · ${summary.otherReferences} abstract/metadata references`,` · ${summary.otherReferences} 处摘要/元数据引用`):'')+(summary.resultReferences?t(` · ${summary.resultReferences} project results`,` · ${summary.resultReferences} 条项目结果`):''):t(`${result.citations.length} source entries`,`${result.citations.length} 个来源条目`);
  return <details className="chat-sources grouped-citations"><summary>{title}</summary>
    {(!summary||summary.papers>0)&&<p className="citation-count-explanation">{t('Each paper appears once; page references open the cited excerpt. Abstract/metadata references are counted separately.','同一论文只计一篇，页码打开对应引用。摘要和元数据引用另行统计。')}</p>}
    {result.citationGroups?.map(group=><section key={group.id} className="chat-citation-group"><strong>{group.title}</strong><div className="citation-page-links">{group.citations.map(source=><button key={source.id} type="button" onClick={()=>onPreview(source)} title={group.title}><span>{citationLabel(source,result.citations,t)}</span></button>)}</div></section>)}
    {!result.citationGroups&&result.citations.map(source=><button key={source.id} onClick={()=>onPreview(source)}>{source.title} · {citationLabel(source,result.citations,t)}</button>)}
    {(!summary||summary.papers>0)&&<button className="answer-literature-link" onClick={()=>setAnswerId(job.id)}>{t('View citations and retrieval record','查看引用与检索记录')}</button>}
    {answerId&&<AnswerLiteratureDialog projectId={projectId} answerId={answerId} onSelect={setAnswerId} onClose={()=>setAnswerId(null)}/>}
  </details>;
}
export function acquisitionReason(code:string,t:(en:string,zh:string)=>string) {
  const reasons:Record<string,[string,string]>={
    'awaiting-selection':['Awaiting selection','等待筛选'],selected:['Selected for acquisition','已选中，正在获取'],
    'not-selected':['Not selected for full-text reading in this round','本轮未选入全文阅读'],
    'retry-deferred':['The earlier access failure is still in cooldown; reuse its status for now','沿用先前的访问失败记录，冷却后再尝试'],
    'attempt-limit':['The current batch reached its download-attempt limit','本批全文下载尝试已达上限'],
    'selection-window-limit':['Outside this round’s selection window','超出本轮筛选范围'],
    'already-in-project':['Reused the PDF already in this project','复用项目已有PDF'],downloaded:['PDF acquired successfully','PDF获取成功'],
    'downloaded-needs-parsing':['PDF saved; page extraction still needs processing','PDF已保存，页面提取仍需处理'],
    'acquisition-limit':['Reached the full-text acquisition limit','已达到本次全文获取上限'],
    'open-access-unconfirmed':['Open-access availability was not confirmed','未确认可获取的开放全文'],
    'full-text-not-found':['No public full-text link was found after checking alternative sources','补查备用来源后仍未找到公开全文链接'],
    'access-denied':['The source requires access or blocked the download request','来源要求访问权限或拦截了下载请求'],
    'rate-limited':['The source rate-limited downloads; retry after its cooldown','来源网站限制下载频率，需冷却后重试'],
    'license-unconfirmed':['The earlier acquisition rule required a reuse licence label','旧获取规则因缺少再利用许可标签而停止'],
    'pdf-url-unavailable':['No usable full-text PDF address was found','未找到可用的全文PDF地址'],
    'redirect-unverified':['PDF redirected to an unverified address','PDF跳转目标未通过验证'],
    'file-too-large':['PDF exceeds the file-size limit','PDF超过文件大小上限'],
    'invalid-pdf':['The returned file was not a valid PDF','返回的文件不是有效PDF'],
    'provider-rejected':['The source provider rejected the request','来源网站拒绝请求'],
    'provider-unavailable':['The source provider could not be reached','来源网站暂时无法访问'],
    'metadata-provider-rejected':['The metadata provider rejected the request','元数据服务拒绝请求'],
    'source-mismatch':['The returned source did not match the selected paper','返回来源与所选论文不一致'],
    'acquisition-failed':['PDF acquisition or ingestion failed','PDF获取或入库失败'],
    'metadata-only-task':['This task used metadata without requesting full-text acquisition','本任务仅使用元数据，未启动全文获取'],
  };
  return reasons[code]?t(...reasons[code]):t('No detailed reason recorded','未记录具体原因');
}
export function LiteratureUsageBadge({report,documentId}:{report?:LiteratureReport;documentId:string}) {
  const {t}=useTranslation();if(!report?.job)return null;
  const item=report.documents.find(d=>d.documentId===documentId);if(!item)return null;
  return <span className={`literature-answer-usage ${item.cited?'is-cited':''}`}>{item.cited?t('Cited in this answer','本回答已引用'):item.acquiredForAnswer?t('Acquired but not cited','已获取但未引用'):t('Not cited in this answer','本回答未引用')}{item.pages.length?` · ${t(`pages ${item.pages.join(', ')}`,`第 ${item.pages.join('、')} 页`)}`:item.cited?` · ${t('Abstract/metadata only','仅摘要／文献信息')}`:''}</span>;
}
