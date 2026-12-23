import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {History} from 'lucide-react';
import {useTranslation} from './localization';

export type WorkflowSummary={id:string;status:string;stage:string;created_at:string};
export async function loadWorkflowHistory(projectId:string):Promise<WorkflowSummary[]>{
  const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/research-automation?history=1`);
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Research history could not be loaded.');
  return data;
}
export function ResearchWorkflowHistory({projectId,programId,selectedId,onSelect}:{projectId:string;programId:string;selectedId?:string;onSelect:()=>void}){
  const {t,interfaceLanguage}=useTranslation();
  const history=useQuery({queryKey:['research-automation-history',projectId],queryFn:()=>loadWorkflowHistory(projectId),refetchInterval:5000});
  if(history.isError)return <p role="alert">{t('Research history could not be loaded.','未能读取研究历史。')} <button onClick={()=>void history.refetch()}>{t('Retry','重试')}</button></p>;
  if(!history.data?.length)return null;
  const status=(s:string)=>({completed:t('Report ready','报告已生成'),running:t('In progress','运行中'),queued:t('Queued','等待运行'),paused:t('Paused','已暂停'),'awaiting-input':t('Needs confirmation','待确认'),'awaiting-results':t('Waiting for results','等待结果'),failed:t('Needs attention','需处理'),cancelled:t('Ended','已结束')}[s]||s);
  return <section className="workflow-sidebar" aria-label={t('Research workflows','研究流程')}>
    <h3>{t('Research workflows','研究流程')}</h3>
    {history.data.map((run,index)=><Link key={run.id} className={selectedId===run.id?'active':''} aria-current={selectedId===run.id?'page':undefined} onClick={onSelect} to={{pathname:'/workspace',search:new URLSearchParams({programId,projectId,workflowId:run.id}).toString()}}>
      <History size={16}/><span><strong>{t('Research workflow','研究流程')} {history.data.length-index}</strong><small>{new Date(run.created_at).toLocaleString(interfaceLanguage==='en'?'en-GB':'zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})} · {status(run.status)}</small></span>
    </Link>)}
  </section>;
}
