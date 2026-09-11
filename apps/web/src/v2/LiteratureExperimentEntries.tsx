import {useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
export type ExperimentEntry={id:string;binding:string;bindingConflict?:boolean;origin:string;status:string;sourceFingerprint:string;reviewVersion?:number;reviewStatus:string;fields:Array<{id:string;role:string;raw:string;header:string;footnoteConflict?:boolean}>;footnoteLinks?:Array<{marker:string;scope:string;markerEvidence?:{basis:string;anchorText:string};note:{quote:string;pages:number[]};reuse:boolean}>;unresolvedFootnotes?:Array<{marker:string;scope:string}>;evidence:{setId:string;quote:string;pages:number[]};evidenceUnits?:Array<{quote:string;pages:number[]}>;qualifiers:Array<{quote:string}>;reviewHistory?:Array<{version:number;action:string;reason:string;createdAt:string}>};
const roles=[['unresolved','待核查'],['catalyst','催化剂'],['substrate','底物'],['product','产物'],['solvent','溶剂'],['temperature','温度'],['time','时间'],['loading','用量'],['ratio','比例'],['stirring','搅拌'],['pressure','压力'],['yield-unspecified','收率（口径待核查）'],['isolated-yield','分离收率'],['analytical-yield','分析收率'],['conversion','转化率'],['selectivity','选择性']];
const origins=[['unclear','归属待核查'],['this-study','本文研究'],['cited-work','引用研究'],['mixed','混合来源']];
roles.push(['reuse-cycle','复用轮次']);
function ReviewForm({entry,projectId,documentId,close}:{entry:ExperimentEntry;projectId:string;documentId:string;close:()=>void}){
 const {t}=useTranslation(),client=useQueryClient();
 const [origin,setOrigin]=useState(entry.origin),[fieldRoles,setRoles]=useState(entry.fields.map(f=>({id:f.id,role:f.role}))),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const save=async(action:string)=>{setBusy(true);setError('');try{
  const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/experiment-review`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entryId:entry.id,setId:entry.evidence.setId,sourceFingerprint:entry.sourceFingerprint,expectedVersion:entry.reviewVersion||0,requestId:crypto.randomUUID(),action,reason,...(action==='correct'?{origin,fieldRoles}:{})})});
  const result=await response.json();if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!response.ok)throw new Error(result.error||t('Save failed','保存失败'));
  await client.invalidateQueries({queryKey:['literature-knowledge-card',projectId,documentId]});close();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 return <div className="literature-entry-review"><p>{t('Adjust classifications while keeping original values and quotes. This does not create a project experiment.','调整分类，原文与数值保持不变；不会创建项目实验。')}</p>
  {entry.status!=='retracted'&&<><label>{t('Study origin','研究归属')} <select value={origin} onChange={e=>setOrigin(e.target.value)}>{origins.map(([v,c])=><option key={v} value={v}>{t(v,c)}</option>)}</select></label>
   {entry.fields.map((f,i)=><label key={f.id} style={{display:'block'}}>{f.header||f.raw}：{f.raw} <select aria-label={`${t('Classification','分类')} ${i+1}`} value={fieldRoles[i].role} onChange={e=>setRoles(old=>old.map((v,j)=>j===i?{...v,role:e.target.value}:v))}>{roles.map(([v,c])=><option key={v} value={v}>{t(v,c)}</option>)}</select></label>)}</>}
  <label style={{display:'block'}}>{t('Reason for this change','修改说明')}<textarea maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} style={{display:'block',width:'100%',boxSizing:'border-box'}}/></label>
  {error&&<p role="alert">{error}</p>}
  {entry.status==='retracted'?<button disabled={busy||!reason.trim()} onClick={()=>void save('restore')}>{t('Restore entry','恢复条目')}</button>:<><button disabled={busy||!reason.trim()} onClick={()=>void save('correct')}>{t('Save correction','保存纠正')}</button><button disabled={busy||!reason.trim()} onClick={()=>void save('retract')}>{t('Retract entry','撤回条目')}</button></>}
  <button disabled={busy} onClick={close}>{t('Cancel','取消')}</button>
 </div>;
}
export function LiteratureExperimentEntries({entries,staleReviews,staleHistory=[],editable,projectId,documentId}:{entries:ExperimentEntry[];staleReviews:number;staleHistory?:Array<{version:number;action:string;reason:string}>;editable:boolean;projectId:string;documentId:string}){
 const {t}=useTranslation(),[showRetracted,setShowRetracted]=useState(false),[editing,setEditing]=useState(''),[limit,setLimit]=useState(10);
 const visible=entries.filter(e=>showRetracted||e.status!=='retracted');
 return <section aria-label={t('Literature experiment entries','文献实验条目')}><h4>{t('Literature experiment entries','文献实验条目')}</h4>
  <p>{t('Fields are grouped by a source table row, explicit statement or verified textual continuation. These are unreviewed literature candidates, not project measurements. Corrections are optional.','按表格行、明确表述或有明确指代的连续原句关联字段。这些是待核验的文献条目，不是项目实测结果；可按需纠正，无须逐条标注。')}</p>
  {staleReviews>0&&<p role="status">{t(`${staleReviews} earlier changes refer to a different source version and were not applied.`,`有 ${staleReviews} 条历史调整对应旧来源版本，未套用到当前内容，请重新核查。`)}</p>}
  {!!staleHistory.length&&<details><summary>{t('Earlier source-version changes','旧来源版本的调整')}</summary>{staleHistory.map((h,i)=><p key={i}>{t('Version','版本')} {h.version} · {h.action}：{h.reason}</p>)}</details>}
  <label><input type="checkbox" checked={showRetracted} onChange={e=>setShowRetracted(e.target.checked)}/>{t('Include retracted entries','显示已撤回条目')}</label>
  {!visible.length&&<p>{t('No entries have a sufficiently clear source grouping yet.','尚无来源关联足够明确的条目。')}</p>}
  {visible.slice(0,limit).map((entry,i)=><details key={entry.id}><summary>{t('Entry','条目')} {i+1} · {entry.binding==='same-table-row'?t('Same table row','同一表格行'):entry.binding==='explicit-continuation'?t('Explicit sentence reference','明确跨句指代'):t('Same statement','同一表述')} · {t(...([entry.origin,origins.find(([v])=>v===entry.origin)?.[1]||entry.origin] as [string,string]))} · {entry.status==='retracted'?t('Retracted','已撤回'):entry.reviewStatus==='researcher-adjusted'?t('Manually adjusted','已人工调整'):t('Unreviewed','待核验')}</summary>
   {entry.bindingConflict&&<p>{t('Repeated source rows disagree; the association is unresolved.','重复来源行存在差异，关联仍待核查。')}</p>}
   <ul>{entry.fields.map(f=><li key={f.id}>{t(f.role,roles.find(([v])=>v===f.role)?.[1]||f.role)}：{f.raw}{f.header&&`（${f.header}）`}</li>)}</ul>
   {!!entry.footnoteLinks?.length&&<details><summary>{t('Applicable source footnotes','本条目适用的来源脚注')}</summary>{entry.footnoteLinks.map((n,j)=><div key={j}><p>{n.marker} · {t(n.scope,({column:'该列',row:'该行',cell:'该单元格',table:'整表'} as Record<string,string>)[n.scope]||n.scope)}：{n.note.quote}</p>{n.markerEvidence?.basis==='native-superscript'&&<p>{t(`Superscript ${n.marker} beside entry ${n.markerEvidence.anchorText}, supported by source text position and size.`,`行号 ${n.markerEvidence.anchorText} 旁的上标 ${n.marker}，依据原生文字的位置与字号关联。`)}</p>}{n.reuse&&<p>{t('This marker identifies catalyst reuse; no fresh-catalyst assumption is made.','该标记说明催化剂复用，不按新鲜催化剂处理。')}</p>}{n.note.pages.map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Footnote PDF page','脚注原 PDF 页')} {p} </a>)}</div>)}</details>}
   {(!!entry.unresolvedFootnotes?.length||entry.fields.some(f=>f.footnoteConflict))&&<p>{t('Some footnote markers or measurement bases are unresolved; their interpretation has not been applied.','部分脚注标记或测量口径存在歧义，未套用相应解释。')}</p>}
   {!!entry.qualifiers.length&&<details><summary>{t('Source caption and notes','来源图注与脚注')}</summary>{entry.qualifiers.map((q,j)=><p key={j}>{q.quote}</p>)}</details>}
   <details><summary>{t('Supporting source','支持原文')}</summary>{(entry.evidenceUnits||[entry.evidence]).map((e,j)=><p key={j} className="document-block-text">{e.quote}（{t('Page','第')} {e.pages.join(', ')}{t('',' 页')}）</p>)}</details>
   {[...new Set((entry.evidenceUnits||[entry.evidence]).flatMap(e=>e.pages))].map(p=><a key={p} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${p}`} target="_blank" rel="noreferrer">{t('Original PDF page','原 PDF 页')} {p} </a>)}
   {!!entry.reviewHistory?.length&&<details><summary>{t('Change history','调整历史')} · {entry.reviewVersion}</summary>{entry.reviewHistory.map(h=><p key={h.version}>{t('Version','版本')} {h.version} · {t(h.action,h.action==='correct'?'纠正':h.action==='retract'?'撤回':'恢复')}：{h.reason}</p>)}</details>}
   {editable&&(editing===entry.id?<ReviewForm key={`${entry.id}:${entry.reviewVersion}`} entry={entry} projectId={projectId} documentId={documentId} close={()=>setEditing('')}/>:<button onClick={()=>setEditing(entry.id)}>{entry.status==='retracted'?t('Restore…','恢复…'):t('Correct / retract','纠正／撤回')}</button>)}
  </details>)}
  {visible.length>limit&&<button onClick={()=>setLimit(n=>n+10)}>{t('Show more entries','显示更多条目')}</button>}
 </section>;
}
