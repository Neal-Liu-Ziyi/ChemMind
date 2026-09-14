import {useRef,useState} from 'react';
import {ExperimentSourceReview} from './ExperimentSourceReview';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
type Acceptance={status:string;snapshotHash:string;technicalReady:boolean;editable:boolean;missing:string[];gates:Record<string,boolean>;recovery:{id:string}|null;review:{decision:string;reason:string;stale:boolean;baseline:{expected:string;observed:string;limitations:string}}|null;evidence:{material?:{changed:boolean;sourcesAvailable?:boolean;changes?:Array<{key:string;previousBindingMissing:boolean;knownContentChanged?:boolean}>};approval:{planned:number;versionId?:string}|null;results:Array<{id:string;version:number;usable:boolean;recordingMode:string;originalFilesVerified:boolean}>;analyses:Array<{id:string;current:boolean}>;planVersion:number;filesBounded:boolean}};
export function ResearchAcceptancePanel({projectId}:{projectId:string}){
 const {t}=useTranslation(),client=useQueryClient(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirmed,setConfirmed]=useState(false),[decision,setDecision]=useState('changes-required'),[reason,setReason]=useState(''),[baseline,setBaseline]=useState({expected:'',observed:'',limitations:''});
 const attempt=useRef<{fingerprint:string;body:string}|null>(null),url=`/api/projects/${encodeURIComponent(projectId)}/research-acceptance`,key=['research-acceptance',projectId];
 const data=useQuery({queryKey:key,enabled:open,refetchOnWindowFocus:false,queryFn:async()=>{const r=await fetch(url);const body=await r.json();if(!r.ok)throw new Error(body.error||'Unable to read acceptance');return body as Acceptance;}});
 const state=data.data,labels:Record<string,string>={incomplete:t('Conditions incomplete','条件未齐'), 'awaiting-researcher-review':t('Awaiting researcher review','等待研究人员审阅'),passed:t('Reviewed and accepted','已审阅通过')};
 const submit=async(operation:'verify'|'review')=>{
  if(!state)return;setBusy(true);setError('');setNotice('');
  try{
   const payload={snapshotHash:state.snapshotHash,...(operation==='review'?{decision,reason,baseline,researcherConfirmed:confirmed}:{})},fingerprint=JSON.stringify([projectId,operation,payload]);
   if(attempt.current?.fingerprint!==fingerprint)attempt.current={fingerprint,body:JSON.stringify({...payload,requestId:crypto.randomUUID()})};
   const r=await fetch(`${url}/${operation}`,{method:'POST',headers:{'Content-Type':'application/json'},body:attempt.current.body});const body=await r.json();if(!r.ok)throw new Error(body.error||'Acceptance check failed');
   attempt.current=null;client.setQueryData(key,body);setConfirmed(false);setNotice(operation==='verify'?t('Saved records and original files matched in a fresh process.','新进程读取的记录与原始文件校验一致。'):t('Review saved for this exact snapshot.','已保存本次快照的验收审阅。'));void client.invalidateQueries({queryKey:['research-progress',projectId]});
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 return <details className="research-acceptance-panel" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Research cycle acceptance','研究周期验收')}{state?` · ${labels[state.status]||state.status}`:''}</summary>
  <p>{t('Check the latest approved batch, its original results, current analysis and subsequent plan. Acceptance records your review; it does not establish chemical truth.','核对最新批准批次、原始结果、当前分析与后续计划。验收记录你的审阅，不自动证明化学结论。')}</p>
  {data.isPending&&<p>{t('Checking saved evidence…','正在核对保存的依据……')}</p>}
  {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}{notice&&<p role="status">{notice}</p>}
  {state&&<>
   {state.missing.length>0&&<ul>{state.missing.map(item=><li key={item}>{item}</li>)}</ul>}
   {state.evidence.material?.changed&&<section aria-label={t('Source review details','来源核对详情')}><strong>{t('The approved source context needs review','批准时的依据需要重新核对')}</strong>{state.evidence.material.sourcesAvailable===false&&<p>{t('Some required sources are unavailable.','部分必要来源当前不可用。')}</p>}<ul>{state.evidence.material.changes?.map(change=><li key={change.key}>{({project:t('Project constraints','项目约束'),brief:t('Research brief','研究简报'),intake:t('Brief inputs','简报输入'),stageGoal:t('Stage goal','阶段目标'),reviewId:t('Hypothesis review','假设审阅记录'),hypotheses:t('Hypothesis versions or content','假设版本或内容'),hypothesisRelations:t('Hypothesis–evidence relationships','假设与依据的关联'),sourceRecords:t('Source record verification','来源记录校验信息'),sourcesAvailable:t('Source availability','来源可用性'),sourceAnnotations:t('Source annotations','来源人工标注'),sourceCutoffViolated:t('Source time boundary','来源时间范围')} as Record<string,string>)[change.key]||change.key}：{change.previousBindingMissing?<>{t('The earlier approval did not retain this binding; review is needed.','旧批准记录未保留这项绑定信息，需要重新核对。')}{change.knownContentChanged&&<> {t('Previously recorded content also changed; this is not only missing metadata.','原来已记录的内容也有变化，不能仅按补充绑定信息处理。')}</>}</>:t('Different from the approved snapshot.','与批准时的快照不同。')}</li>)}</ul></section>}
   <p>{t('Planned records','计划记录')}：{state.evidence.approval?.planned||0} · {t('Recorded results','已记录结果')}：{state.evidence.results.length} · {t('Current analyses','当前有效分析')}：{state.evidence.analyses.filter(a=>a.current).length} · {t('Plan version','计划版本')}：{state.evidence.planVersion}</p>
   {state.evidence.approval?.versionId&&<ExperimentSourceReview key={`${projectId}:${state.evidence.approval.versionId}`} projectId={projectId} versionId={state.evidence.approval.versionId} editable={state.editable}/>}
   {state.evidence.results.some(r=>r.recordingMode==='historical-replay')&&<p>{t('Historical replay does not satisfy prospective external-result acceptance.','历史回放结果不满足本周期的外部实测验收。')}</p>}
   {state.evidence.filesBounded&&<p>{t('The original-file check reached its bound; verification is incomplete.','原始文件检查达到数量或大小上限，本次核验尚不完整。')}</p>}
   <button type="button" disabled={busy||!state.editable} onClick={()=>void submit('verify')}>{busy?t('Checking…','正在处理……'):t('Verify saving and recovery','核验保存与恢复')}</button>
   <button type="button" disabled={busy} onClick={()=>{setConfirmed(false);void data.refetch();}}>{t('Refresh acceptance evidence','刷新验收依据')}</button>
   <p>{t('Recovery verification re-reads records and checks file hashes in a new process. Worker interruption scenarios have separate tests.','恢复核验会用新进程重新读取记录并检查文件校验值；各类 Worker 中断由单独测试覆盖。')}</p>
   {state.review&&<p>{state.review.stale?t('The earlier review is historical because the evidence changed.','依据已变化，先前验收仅作为历史记录。'):state.review.decision==='accepted'?t('This snapshot was accepted.','当前快照已审阅通过。'):t('This snapshot requires changes.','当前快照仍需修改。')} {state.review.reason}</p>}
   <fieldset disabled={busy||!state.editable||!state.recovery}><legend>{t('Researcher review','研究人员审阅')}</legend>
    {(['expected','observed','limitations'] as const).map(field=><label key={field}>{({expected:t('Expected benefit before this cycle','本轮开始前的预期'),observed:t('Observed outcome and evidence','实际获得的结果与依据'),limitations:t('Remaining limitations','仍然存在的限制')})[field]}<textarea aria-label={field==='expected'?t('Expected benefit','本轮预期'):field==='observed'?t('Observed outcome','实际结果'):t('Remaining limitations','仍存限制')} value={baseline[field]} maxLength={2000} onChange={e=>{setBaseline({...baseline,[field]:e.target.value});setConfirmed(false);}}/></label>)}
    <label>{t('Review decision','验收决定')}<select aria-label={t('Review decision','验收决定')} value={decision} onChange={e=>{setDecision(e.target.value);setConfirmed(false);}}><option value="changes-required">{t('Changes required','仍需修改')}</option><option value="accepted" disabled={!state.technicalReady}>{t('Accept this cycle','通过本轮验收')}</option></select></label>
    <label>{t('Review reason','验收说明')}<textarea aria-label={t('Review reason','验收说明')} value={reason} maxLength={2000} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
    <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('I reviewed the evidence, action, results and next plan for this snapshot.','我已审阅当前快照的证据、行动、结果与后续计划。')}</label>
    <button type="button" disabled={!confirmed||!reason.trim()||Object.values(baseline).some(v=>!v.trim())||decision==='accepted'&&!state.technicalReady} onClick={()=>void submit('review')}>{t('Save acceptance review','保存验收审阅')}</button>
   </fieldset>
  </>}
 </details>;
}
