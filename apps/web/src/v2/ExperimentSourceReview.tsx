import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Review={contextHash:string;eligible:boolean;planned:number;reason:string;receipt:{id:string;createdAt:string;reason:string;current:boolean}|null;sources:Array<{id:string;title:string;summary:string;locator:string}>;hypotheses:Array<{id:string;title:string;statement:string;relations:Array<{linkId:string;title:string;relationship:string;rationale:string}>}>};
export function ExperimentSourceReview({projectId,versionId,editable}:{projectId:string;versionId:string;editable:boolean}){
 const {t}=useTranslation(),client=useQueryClient(),[open,setOpen]=useState(false),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const attempt=useRef<{key:string;requestId:string}|null>(null),url=`/api/projects/${encodeURIComponent(projectId)}/experiment-source-reviews/${encodeURIComponent(versionId)}`;
 const query=useQuery({queryKey:['experiment-source-review',projectId,versionId],enabled:open,refetchOnWindowFocus:false,queryFn:async()=>{const r=await fetch(url),body=await r.json();if(!r.ok)throw new Error(body.error);return body as Review;}});
 const state=query.data;
 const submit=async()=>{if(!state)return;setBusy(true);setError('');try{
  const body={contextHash:state.contextHash,reason,researcherConfirmed:confirmed,unexecutedConfirmed:confirmed},key=JSON.stringify([projectId,versionId,body]);if(attempt.current?.key!==key)attempt.current={key,requestId:crypto.randomUUID()};
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,requestId:attempt.current.requestId})}),result=await r.json();if(!r.ok)throw new Error(result.error);
  client.setQueryData(['experiment-source-review',projectId,versionId],result);setConfirmed(false);attempt.current=null;void client.invalidateQueries({queryKey:['research-acceptance',projectId]});void client.invalidateQueries({queryKey:['research-progress',projectId]});
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Review legacy batch sources','补审旧批次来源')}</summary>
  <p>{t('Preserve existing experiment IDs and the original approval. Review applies only from this confirmation onward; it cannot certify past measurements.','保留实验编号和原批准记录。补审仅从本次确认起生效，不能追溯证明既往测量。')}</p>
  {(error||query.isError)&&<p role="alert">{error||(query.error as Error).message}</p>}
  {state&&<><p>{state.reason}</p>{state.receipt&&<p role="status">{t('Source review recorded','来源补审已记录')} · {state.receipt.createdAt} · {state.receipt.reason}{!state.receipt.current&&t(' · Sources changed again',' · 来源再次发生变化')}</p>}
  {state.hypotheses.map(h=><section key={h.id}><strong>{h.title}</strong><p>{h.statement}</p><ul>{h.relations.map(r=><li key={r.linkId}>{r.title} · {({supporting:t('Supporting','支持'),opposing:t('Opposing','反对'),context:t('Context','背景')} as Record<string,string>)[r.relationship]||r.relationship}：{r.rationale}</li>)}</ul></section>)}
  {state.sources.map(s=><section key={s.id}><strong>{s.title}</strong><p>{s.summary}</p><small>{s.locator.startsWith(`/api/projects/${encodeURIComponent(projectId)}/`)?<a href={s.locator} target="_blank" rel="noreferrer">{t('Open original source','查看原始来源')}</a>:s.locator}</small></section>)}
  <fieldset disabled={busy||query.isFetching||!editable||!state.eligible}><legend>{t('Confirm source review','确认来源补审')}</legend><label>{t('Review reason','补审说明')}<textarea aria-label={t('Source review reason','来源补审说明')} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
  <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('I reviewed these sources and relationships and confirm none of these experiments has been performed.','我已核对上述来源和关联，并确认本批次实验均尚未执行。')}</label>
  <button type="button" disabled={!confirmed||!reason.trim()} onClick={()=>void submit()}>{t('Save supplemental review','保存来源补审')}</button></fieldset>
  <button type="button" disabled={busy} onClick={()=>{setConfirmed(false);void query.refetch();}}>{t('Refresh source review','刷新补审依据')}</button></>}
 </details>;
}
