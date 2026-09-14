import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ChatFilePreview} from './ChatFilePreview';
import type {ChatCitation} from './research-chat-api';
import {useTranslation} from './localization';
import {ProjectResultCitation,type CitedMeasurement} from './ProjectResultCitation';
interface Region {pageNumber:number;bbox:number[]}
interface Quote {quote:string;claim:string;conditions?:string;stance:string;pages:number[];regions:Region[]}
export function CitationEvidencePreview({projectId,jobId,citation}:{projectId:string;jobId:string;citation:ChatCitation}){
  const {t}=useTranslation();const [page,setPage]=useState<number|null>(null),[showPdf,setShowPdf]=useState(false);
  const result=useQuery({queryKey:['citation-evidence',projectId,jobId,citation.id],queryFn:async()=>{
    const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/chat/jobs/${encodeURIComponent(jobId)}/citations/${encodeURIComponent(citation.id)}`);
    if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Citation unavailable');return data as {citation:ChatCitation;quotes:Quote[];context:string;precision:string;regions:Region[];measurement?:CitedMeasurement|null;resultStatus?:{current:boolean;recordCurrent?:boolean;sourceAvailable?:boolean|null;currentVersion:number|null;citedVersion:number};structureRecord?:{current:boolean;recordCurrent?:boolean;sourceAvailable?:boolean|null;canonicalSmiles:string;role:string;evidenceBasis:string;sourceSummary:string;sourceSummaryTruncated:boolean;svg:string|null}};
  }});
  const data=result.data,firstPage=page||data?.quotes[0]?.pages[0]||citation.pageNumber||1;
  const url=citation.url.replace(/#.*$/,'')+`#page=${firstPage}`;
  const quoteTexts=data?.quotes.map(q=>q.quote)||[];
  const highlighted=()=>{const text=data?.context||'',ranges:Array<[number,number]>=[];for(const quote of quoteTexts){const start=text.indexOf(quote);if(start>=0)ranges.push([start,start+quote.length]);}ranges.sort((a,b)=>a[0]-b[0]);let cursor=0;const spans=[];for(const [start,end] of ranges){if(start<cursor)continue;spans.push(<span key={`before-${start}`}>{text.slice(cursor,start)}</span>,<mark key={start}>{text.slice(start,end)}</mark>);cursor=end;}spans.push(<span key="rest">{text.slice(cursor)}</span>);return spans;};
  return <div className="citation-evidence-preview">
    {result.isPending&&<p role="status">{t('Loading source excerpts…','正在读取引用原句…')}</p>}
    {result.isError&&<p role="alert">{result.error.message}</p>}
    {data&&citation.kind==='project-result'&&<ProjectResultCitation projectId={projectId} measurement={data.measurement} status={data.resultStatus}/>}
    {data?.structureRecord&&<section><p>{data.structureRecord.recordCurrent&&data.structureRecord.sourceAvailable===false?t('Record version unchanged; upstream source unavailable or changed.','记录版本未变，但上游来源不可用或已有变化。'):data.structureRecord.current?t('Current structure record','当前结构记录'):t('Historical structure record; current evidence has changed.','历史结构记录；当前依据已变化。')}</p>{data.structureRecord.svg&&<img style={{maxWidth:'100%'}} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.structureRecord.svg)}`} alt={t('Recorded molecular structure','已记录分子结构')}/>}<code>{data.structureRecord.canonicalSmiles}</code><p>{t('Recorded role','记录角色')}：{data.structureRecord.role}</p><p>{t('Evidence basis','依据性质')}：{data.structureRecord.evidenceBasis}</p><p>{data.structureRecord.sourceSummary}</p>{data.structureRecord.sourceSummaryTruncated&&<p>{t('Only an excerpt of the saved source summary is shown.','此处仅展示已保存依据摘要的部分内容。')}</p>}<p>{t('This is a recorded structure, not a predicted reaction product.','这是已记录结构，不是本次预测出的反应产物。')}</p></section>}
    {data&&<><p>{t('Source excerpts supporting this citation','这条引用对应的原文与判断')}</p>
      {!data.quotes.length&&<p>{t('This citation saved an excerpt, but no verifiable exact supporting sentence. The saved context is shown below.','这条引用保存了片段，但没有记录可核对的精确支持句。下方展示保存的上下文。')}</p>}
      {data.quotes.map((q,i)=><article key={i}><strong>{['project-result','project-structure'].includes(citation.kind)?t('Record excerpt','记录摘录'):<>{t('Original quotation','原文摘录')} · {t('page','第')} {q.pages.join('、')}{t('',' 页')}</>}</strong><blockquote>{q.quote}</blockquote><p><strong>{t('Interpretation in this analysis','本次分析中的解释')}：</strong>{q.claim}</p>{q.conditions&&<p>{t('Conditions and limits','条件与边界')}：{q.conditions}</p>}{citation.kind==='full-text'&&<button onClick={()=>{setPage(q.pages[0]);setShowPdf(true);}}>{t('Locate on original page','定位到原页')} {q.pages.join('、')}</button>}</article>)}
      <details open={!data.quotes.length||undefined}><summary>{t('Read surrounding context','查看前后文')}</summary><p className="document-block-text">{highlighted()}</p></details>
    </>}
    {citation.kind==='full-text'&&<><button onClick={()=>setShowPdf(!showPdf)}>{showPdf?t('Collapse original page','收起原页'):t('Show original page','查看原页')}</button>{showPdf&&<><p className="chat-answer-basis">{data?.regions.length?t('Yellow boxes mark source regions, not exact character highlights. The verbatim quotation is above.','黄色框标注原文区域，并非逐字高亮；具体引句见上方。'):t('No region was saved for this citation; compare the excerpt with the original page.','此引用没有保存可用的区域坐标，请结合摘录核对原页。')}</p><ChatFilePreview key={url} url={url} kind="literature" regions={data?.regions||[]}/></>}</>}
  </div>;
}
