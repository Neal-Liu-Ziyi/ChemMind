import {useEffect,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
import {WorkspaceExperimentPlan} from './WorkspaceExperimentPlan';
type Draft={id:string;title:string;statement:string;prediction:string;alternativeExplanation:string;missingObservations:string[];evidence:Array<{id:string;documentId:string|null;title:string;quote:string;pages:number[];relationship:string;rationale:string}>};
type Receipt={id:string;records:{hypotheses:Array<{recordId:string}>;evidence:Array<{recordId:string}>};createdAt:string};
type Review={proposal:{id:string};hypotheses:Draft[];version:number;contextHash:string;canReview:boolean;receipt:Receipt|null};
export function ResearchProposalReview({projectId,jobId}:{projectId:string;jobId:string}){
 const {t}=useTranslation(),client=useQueryClient(),[opened,setOpened]=useState(false),[draft,setDraft]=useState<Draft[]|null>(null),[selected,setSelected]=useState<string[]>([]),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const key=['research-proposal-review',projectId,jobId],url=`/api/projects/${encodeURIComponent(projectId)}/research-proposals/${encodeURIComponent(jobId)}/review`;
 const data=useQuery({queryKey:key,enabled:opened,refetchOnWindowFocus:false,queryFn:async()=>{const r=await fetch(url);if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const b=await r.json();if(!r.ok)throw new Error(b.error||'Unable to load review');return b as Review;}});
 useEffect(()=>{if(data.data&&!draft){setDraft(data.data.hypotheses);setSelected(data.data.hypotheses.map(h=>h.id));}},[data.data,draft]);
 const edit=(id:string,patch:Partial<Draft>)=>{setDraft(draft!.map(h=>h.id===id?{...h,...patch}:h));setConfirmed(false);};
 const submit=async()=>{if(!data.data||!draft)return;setBusy(true);setError('');try{
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proposalId:data.data.proposal.id,expectedVersion:data.data.version,contextHash:data.data.contextHash,requestId:crypto.randomUUID(),researcherConfirmed:confirmed,reason,hypotheses:draft.filter(h=>selected.includes(h.id))})});const body=await r.json();if(!r.ok)throw new Error(body.error||'Review failed');
  await client.invalidateQueries({queryKey:key});await client.invalidateQueries({queryKey:['research-progress',projectId]});await client.invalidateQueries({queryKey:['project-state',projectId]});
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 if(!opened)return <button type="button" onClick={()=>setOpened(true)}>{t('Review and record hypotheses','审阅并记录假设')}</button>;
 return <section className="research-proposal-review" aria-label={t('Review research hypotheses','审阅研究假设')}><h4>{t('Review research hypotheses','审阅研究假设')}</h4>
  {data.isPending&&<p>{t('Checking the current goal and sources…','正在核对当前目标与来源……')}</p>}
  {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
  {data.data?.receipt?<><p role="status">{t('Recorded hypotheses','已记录假设')}：{data.data.receipt.records.hypotheses.length}；{t('literature evidence','文献依据')}：{data.data.receipt.records.evidence.length}。{t('These remain testable hypotheses; recording them did not approve or perform an experiment.','仍是待检验假设；记录假设这一操作未批准或执行实验。')}</p>{data.data.receipt.id&&<WorkspaceExperimentPlan projectId={projectId} reviewId={data.data.receipt.id}/>}</>:data.data&&!data.data.canReview?<p>{t('The goal or sources changed, or this is no longer the current candidate. Recheck before recording formal hypotheses.','目标或来源已变化，或此项已不是当前候选；请重新核查后再记录正式假设。')}</p>:data.data&&draft&&<form onSubmit={e=>{e.preventDefault();void submit();}}>
   <p>{t('Review the selected statements and their evidence relationships. Numerical confidence stays unassessed. This records literature evidence and testable hypotheses only.','请核对选中假设的表述及证据关系。数字置信度保持“未评估”；这里只记录文献依据和待检验假设。')}</p>
   <fieldset disabled={busy}>{draft.map(h=><fieldset key={h.id}><legend><label><input type="checkbox" checked={selected.includes(h.id)} onChange={e=>{setSelected(e.target.checked?[...selected,h.id]:selected.filter(id=>id!==h.id));setConfirmed(false);}}/>{h.title}</label></legend>
    {selected.includes(h.id)&&<><label>{t('Title','标题')}<input aria-label={t('Reviewed hypothesis title','审阅假设标题')} value={h.title} maxLength={180} onChange={e=>edit(h.id,{title:e.target.value})} required/></label>
    {([['statement','Statement','假设表述'],['prediction','Distinguishing prediction','区分性预测'],['alternativeExplanation','Alternative explanation','替代解释']] as const).map(([field,en,zh])=><label key={field}>{t(en,zh)}<textarea aria-label={t(`Reviewed ${en.toLowerCase()}`,`审阅${zh}`)} value={h[field]} maxLength={field==='statement'?1500:1200} onChange={e=>edit(h.id,{[field]:e.target.value})} required/></label>)}
    <label>{t('Missing observations (one per line)','尚缺观察（每行一项）')}<textarea value={h.missingObservations.join('\n')} onChange={e=>edit(h.id,{missingObservations:e.target.value.split('\n')})}/></label>
    {h.evidence.map((s,i)=><div key={s.id}><p>{s.title} · {t('Pages','页码')} {s.pages.join(', ')}</p><blockquote>{s.quote}</blockquote>{s.documentId&&<a href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(s.documentId)}/file#page=${s.pages[0]}`} target="_blank" rel="noreferrer">{t('Open original page','查看原页')}</a>}<label>{t('Reviewed relationship','审阅后的关系')}<select aria-label={t('Reviewed evidence relationship','审阅证据关系')} value={s.relationship} onChange={e=>edit(h.id,{evidence:h.evidence.map((v,n)=>n===i?{...v,relationship:e.target.value}:v)})}><option value="context">{t('Context only','仅为背景')}</option><option value="supporting">{t('Supporting','支持')}</option><option value="opposing">{t('Opposing','反对')}</option></select></label><label>{t('Relationship rationale','关系理由')}<textarea aria-label={t('Evidence relationship rationale','证据关系理由')} value={s.rationale} maxLength={1200} required onChange={e=>edit(h.id,{evidence:h.evidence.map((v,n)=>n===i?{...v,rationale:e.target.value}:v)})}/></label></div>)}
    {!h.evidence.length&&<p>{t('No literature evidence is attached to this hypothesis.','此假设尚未关联文献证据。')}</p>}</>}</fieldset>)}
   <label>{t('Review reason','本次审阅说明')}<textarea aria-label={t('Review reason','本次审阅说明')} value={reason} maxLength={1200} onChange={e=>{setReason(e.target.value);setConfirmed(false);}} required/></label>
   <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('I confirm these selected statements and evidence relationships as hypotheses to test, not validated conclusions.','我确认选中表述及证据关系，将其记录为待检验假设，而非已验证结论。')}</label>
   <button type="submit" disabled={!confirmed||!reason.trim()||!selected.length||busy}>{t('Confirm and record selected hypotheses','确认并记录选中假设')}</button></fieldset>
  </form>}
  <button type="button" disabled={busy} onClick={()=>{setConfirmed(false);void data.refetch();}}>{t('Recheck current version','重新核对当前版本')}</button>
 </section>;
}
