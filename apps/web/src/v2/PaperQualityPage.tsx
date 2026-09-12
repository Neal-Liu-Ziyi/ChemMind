import {useEffect,useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import type {Project} from './types';
import {useTranslation} from './localization';
import {RetrievalEvaluationsPage} from './RetrievalEvaluationsPage';
import './paper-quality.css';
import {MolecularQualitySummary,type MolecularQuality} from './MolecularQualitySummary';
type Report={status:string;documentCount:number;readyDocuments:number;pendingDocuments:Array<{documentId:string;title:string}>;examinedExcerpts:number;issues:Array<{documentId:string;title:string;reason:string}>;regressions:Array<{id:string;label:string;status:string}>;externalModelCalls:number;overallRetrievalAccuracy:null;chemicalAccuracy:null};
type Check={id:string;created_at:string;report:Report};
type State={molecularEvaluation?:MolecularQuality;inputHash:string;editable:boolean;preparation:{total:number;ready:number;pending:number};denseIndex?:{state:string;model:string;dimensions:number;indexed?:number;total?:number;skipped?:number;updated_at?:string};current:Check|null;history:Array<{id:string;created_at:string;status:string}>};
async function request<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,init);if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const body=await r.json();if(!r.ok)throw new Error(body.error||'Request failed');return body;}
export function EvaluationsPage({project}:{project:Project}){
 const {t}=useTranslation(),[tab,setTab]=useState('papers');
 return <><nav className="paper-quality-tabs" aria-label={t('Evaluation type','评估类型')}><button type="button" aria-pressed={tab==='papers'} onClick={()=>setTab('papers')}>{t('Literature quality checks','文献质量检查')}</button><button type="button" aria-pressed={tab==='research'} onClick={()=>setTab('research')}>{t('Research workflow evaluations','研究流程评估')}</button></nav>{tab==='papers'?<PaperQualityPanel key={project.id} project={project}/>:<RetrievalEvaluationsPage key={project.id} project={project}/>}</>;
}
export function PaperQualityPanel({project}:{project:Project}){
 const {t}=useTranslation(),client=useQueryClient(),attempted=useRef('');
 const endpoint=`/api/projects/${encodeURIComponent(project.id)}/paper-quality`,key=['paper-quality',project.id];
 const state=useQuery({queryKey:key,queryFn:()=>request<State>(endpoint),refetchInterval:15000});
 const run=useMutation({mutationFn:(inputHash:string)=>request<Check>(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({inputHash})}),onSuccess:()=>client.invalidateQueries({queryKey:key}),onError:()=>client.invalidateQueries({queryKey:key})});
 useEffect(()=>{const data=state.data;if(data?.editable&&!data.current&&attempted.current!==data.inputHash&&!run.isPending){attempted.current=data.inputHash;run.mutate(data.inputHash);}},[state.data?.inputHash,state.data?.current?.id,state.data?.editable,run.isPending]);
 const status=(value:string)=>({checked:t('Checks completed','检查完成'),'needs-attention':t('Needs attention','有问题需检查'),preparing:t('Document preparation in progress','文献仍在处理中'),empty:t('No project papers yet','暂无项目文献')}[value]||value);
 const report=state.data?.current?.report;
 const exportReport=()=>{if(!state.data?.current)return;const url=URL.createObjectURL(new Blob([JSON.stringify(state.data.current,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='literature-quality-check.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div className="route-page paper-quality-page"><header className="route-heading"><div><h1>{t('Literature quality checks','文献质量检查')}</h1><p>{project.name}</p></div></header>
  <p>{t('Quality checks run automatically without annotation work or generation-model calls. Local vector preparation runs in the background.','质量检查自动运行，无需人工标注或生成模型调用；向量准备由本地后台完成。')}</p>
  {state.isPending&&<p role="status">{t('Loading project papers…','正在读取项目文献…')}</p>}
  {(state.error||run.error)&&<p role="alert">{(state.error||run.error)?.message}</p>}
  {run.isPending&&<p role="status">{t('Checking source fields and known development cases…','正在检查来源字段和已知开发用例…')}</p>}
  {state.data?.molecularEvaluation&&<MolecularQualitySummary report={state.data.molecularEvaluation}/>}
  {state.data?.denseIndex&&<section><h2>{t('Semantic retrieval index','语义检索索引')}</h2><p>{({pending:t('Waiting to build','等待建立'),building:t('Building automatically','正在自动建立'),ready:t('Indexed','已建立'),partial:t('Some source chunks could not be indexed','部分来源片段尚未纳入索引'),failed:t('Build interrupted; saved vectors will be reused on retry','建立中断，重试会复用已保存向量'),disabled:t('Local embeddings disabled or unconfigured','本地向量服务未开启或未配置'),empty:t('No eligible research chunks','暂无可索引正文')} as Record<string,string>)[state.data.denseIndex.state]||state.data.denseIndex.state} · {state.data.denseIndex.indexed||0} / {state.data.denseIndex.total||0} {t('chunks','片段')}</p><p>{state.data.denseIndex.model} · {state.data.denseIndex.dimensions} {t('dimensions','维')}</p><small>{t('Only current project sources are queried. Keyword retrieval remains available when the vector service is unavailable. Index readiness is not a measure of chemical correctness.','查询只使用当前项目的有效来源；向量服务不可用时会回退到现有检索。索引就绪不代表化学判断已验证。')}</small></section>}
  {state.data&&!state.data.editable&&!report&&<p>{t('This project is read-only. Saved checks will appear here when available.','当前项目为只读状态，有已保存的检查结果时会显示在这里。')}</p>}
  {report&&<>
   <h2>{status(report.status)}</h2><p>{t('Last checked','最近检查')}：{new Date(state.data!.current!.created_at).toLocaleString()}</p>
   <dl className="paper-quality-counts"><div><dt>{t('Project papers','项目文献')}</dt><dd>{report.documentCount}</dd></div><div><dt>{t('Source cards prepared','已生成知识卡')}</dt><dd>{report.readyDocuments}</dd></div><div><dt>{t('Awaiting preparation','待处理')}</dt><dd>{report.pendingDocuments.length}</dd></div><div><dt>{t('Excerpts inspected for source fields','已检查来源字段的片段')}</dt><dd>{report.examinedExcerpts}</dd></div></dl>
   <section><h3>{t('Validation boundary','验证范围')}</h3><p>{t('Whole-library retrieval accuracy: not validated. Chemical conclusion accuracy: not validated. Passing these checks does not establish scientific correctness.','全库检索准确率：未验证。化学结论正确率：未验证。工程检查通过不代表科学结论成立。')}</p></section>
   {!!report.issues.length&&<section><h3>{t('Source fields needing attention','需要检查的来源字段')}</h3><ul>{report.issues.slice(0,30).map((issue,i)=><li key={i}><a href={`/api/projects/${encodeURIComponent(project.id)}/literature/${encodeURIComponent(issue.documentId)}/file`} target="_blank" rel="noreferrer">{issue.title}</a>：{issue.reason==='no-readable-excerpts'?t('No readable excerpts','没有可读片段'):t('Source identity, text or page field is incomplete or duplicated','来源标识、文本或页码字段缺失或重复')}</li>)}</ul>{report.issues.length>30&&<p>{t('Export the report to see all issues.','导出检查结果可查看全部问题。')}</p>}</section>}
   {!!report.pendingDocuments.length&&<details><summary>{t('Documents still being prepared','仍在处理的文献')}</summary><ul>{report.pendingDocuments.map(d=><li key={d.documentId}>{d.title}</li>)}</ul></details>}
   <details><summary>{t('Known development regressions','已知开发回归用例')}：{report.regressions.filter(r=>r.status==='passed').length} / {report.regressions.length}</summary><p>{t('These fixed developer cases cover only a small set of known sources; they do not measure overall accuracy.','这些固定开发用例只覆盖少量已知来源，不能衡量整体准确率。')}</p>{report.regressions.length?<ul>{report.regressions.map(r=><li key={r.id}>{r.label}：{r.status==='passed'?t('Passed','通过'):t('Expected source needs checking','预期来源需检查')}</li>)}</ul>:<p>{t('No applicable known cases for this project.','当前项目暂无适用的已知用例。')}</p>}</details>
  </>}
  <div className="paper-quality-actions"><button type="button" disabled={state.isPending||run.isPending} onClick={()=>{run.reset();attempted.current='';void state.refetch().then(result=>{if(result.data?.editable)run.mutate(result.data.inputHash);});}}>{t('Refresh checks','刷新检查')}</button><button type="button" disabled={!report} onClick={exportReport}>{t('Export check results','导出检查结果')}</button></div>
  {!!state.data?.history.length&&<details><summary>{t('Check history','检查历史')}</summary><ul>{state.data.history.map(h=><li key={h.id}>{new Date(h.created_at).toLocaleString()} · {status(h.status)}</li>)}</ul></details>}
 </div>;
}
