import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
import {MeasurementResultPanel,type MeasurementInput,type ReviewedMeasurement} from './MeasurementResultPanel';
import type {ExperimentRecord} from './types';
import {useMeasurementDraft} from './useMeasurementDraft';
import {MeasurementDraftStatus} from './MeasurementDraftStatus';
type FileRef={id:string;filename:string};
type Row={experimentId:string;input:MeasurementInput;reason:string;reconcileHypotheses:boolean;reviewed?:ReviewedMeasurement};
type Sheet={name:string;eligible:boolean;hidden:boolean};
export function MeasurementBatchPanel({projectId,experiments}:{projectId:string;experiments:ExperimentRecord[]}){
 const {t}=useTranslation(),client=useQueryClient();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[fileId,setFileId]=useState(''),[sheets,setSheets]=useState<Sheet[]>([]),[sheet,setSheet]=useState(''),[rows,setRows]=useState<Row[]>([]),[selected,setSelected]=useState<string[]>([]),[editing,setEditing]=useState<string|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[warnings,setWarnings]=useState<string[]>([]),[defaultReason,setDefaultReason]=useState('');
 const pending=useRef<{body:string;requestId:string}|null>(null);
 const savedDraft=useMeasurementDraft({projectId,draftKey:'batch',enabled:true,value:rows.length?{rows:rows.map(r=>({experimentId:r.experimentId,input:r.input,reason:r.reason,baseResultVersion:r.reviewed?.expectedVersion??null,baseContextHash:r.reviewed?.contextHash??null})),selected,fileId,sheet,defaultReason}:null,onRestore:value=>{
  setRows(value?.rows.map(r=>({experimentId:r.experimentId,input:r.input,reason:r.reason,reconcileHypotheses:false}))||[]);setSelected(value?.selected||[]);setFileId(value?.fileId||'');setSheet(value?.sheet||'');setSheets([]);setDefaultReason(value?.defaultReason||'');setEditing(null);setWarnings([]);pending.current=null;
  if(value?.rows.length){setOpen(true);setNotice(t('Pending batch inputs restored. All entries need review again.','已恢复待保存的批量输入，所有项目需重新核对。'));}
 }});
 const rawUrl=`/api/projects/${encodeURIComponent(projectId)}/experiment-raw-files`;
 const request=async(url:string,options?:RequestInit)=>{const r=await fetch(url,options);if(r.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));const body=await r.json();if(!r.ok)throw new Error(body.error||'Request failed');return body;};
 const files=useQuery({queryKey:['measurement-batch-files',projectId],enabled:open,queryFn:()=>request(rawUrl) as Promise<{files:FileRef[]}>});
 const summary=(input:MeasurementInput)=>input.metrics.map(m=>`${m.name}：${m.status==='measured'?`${m.value} ${m.unit}`:m.status==='not-detected'?t('Not detected','未检出'):t('Missing','缺失')}`).join('；');
 const preview=async(id:string,worksheet?:string)=>{
  const result=await request(`${rawUrl}/${encodeURIComponent(id)}/preview${worksheet===undefined?'':`?sheet=${encodeURIComponent(worksheet)}`}`);
  setFileId(id);setSheets(result.sheets||[]);setSheet(result.selectedSheet||'');setWarnings(result.warnings||[]);setError((result.errors||[]).join('\n'));pending.current=null;
  if(result.requiresSheetSelection){setRows([]);setSelected([]);setNotice(t('Choose the result worksheet.','请选择包含结果的工作表。'));return;}
  const current=new Map(experiments.map(e=>[e.id,e])),eligible=(result.drafts||[]).filter((d:any)=>current.get(d.experimentId)?.protocol?.designRun&&current.get(d.experimentId)?.status!=='withdrawn');
  const omitted=(result.drafts||[]).length-eligible.length;if(omitted)setWarnings(values=>[...values,t(`${omitted} unavailable or withdrawn experiments were excluded.`,`${omitted} 项已撤回或不可用实验未加入本批。`)]);
  const drafts=eligible.map((d:any)=>({experimentId:d.experimentId,input:{...d.input,summary:d.input.summary||summary(d.input)},reason:defaultReason,reconcileHypotheses:false}));
  setRows(drafts);setSelected(drafts.slice(0,200).map((d:Row)=>d.experimentId));setEditing(null);setNotice(t(`${drafts.length} entries prepared. Review each selected entry before saving.`,`${drafts.length} 项已预填。请核对选中项目后统一保存。`));
 };
 const read=async()=>{setBusy(true);setError('');try{await preview(fileId,sheet||undefined);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const upload=async(file:File)=>{setBusy(true);setError('');setNotice('');try{const saved=await request(`${rawUrl}?filename=${encodeURIComponent(file.name)}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});await files.refetch();await preview(saved.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const invalidate=async()=>{await Promise.all([['project-state',projectId],['research-progress',projectId],['measurement-result',projectId],['experiment-batch',projectId],['experiment-batches',projectId]].map(queryKey=>client.invalidateQueries({queryKey})));};
 const save=async()=>{const chosen=rows.filter(r=>selected.includes(r.experimentId));if(!chosen.length||chosen.some(r=>!r.reviewed))return;setBusy(true);setError('');
  const content={researcherConfirmed:true,entries:chosen.map(r=>r.reviewed!)},body=JSON.stringify(content);if(pending.current?.body!==body)pending.current={body,requestId:crypto.randomUUID()};
  try{const receipt=await request(`/api/projects/${encodeURIComponent(projectId)}/measurement-result-batches`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...content,requestId:pending.current.requestId})});
   const saved=new Set(receipt.records.map((r:{experimentId:string})=>r.experimentId));setRows(rows.filter(r=>!saved.has(r.experimentId)));setSelected(selected.filter(id=>!saved.has(id)));pending.current=null;
   setNotice(t(`${receipt.records.length} reviewed entries saved.`,`${receipt.records.length} 项已核对结果已统一保存。`));await invalidate();
  }catch(e){setError(`${(e as Error).message} ${t('Your entries are retained. If the response was lost, retry the unchanged submission.','输入已保留；若响应中断，可重试原提交。')}`);}finally{setBusy(false);}
 };
 const active=rows.find(r=>r.experimentId===editing),chosen=rows.filter(r=>selected.includes(r.experimentId));
 const changeRow=(id:string,patch:Partial<Row>)=>{setRows(values=>values.map(r=>r.experimentId===id?{...r,...patch}:r));pending.current=null;};
 return <section className="measurement-batch-panel" aria-label={t('Batch result entry','批量结果录入')}>
  <button type="button" className="button button-secondary" disabled={busy||!!editing||!savedDraft.ready} onClick={()=>setOpen(!open)}>{open?t('Collapse batch entry','收起批量录入'):t('Import results for multiple experiments','批量导入结果')}</button>
  {(open||savedDraft.error)&&<MeasurementDraftStatus draft={savedDraft}/>}
  {open&&<div className="measurement-batch-body">
   <h3>{t('Upload once, review by experiment','一次上传，按实验核对')}</h3><p>{t('Review values against the identified samples and approved groups. Saving selected entries is atomic; existing results receive correction versions.','核对各样品与批准试验组对应的数据。选中结果会一次性保存；已有结果将追加纠正版本。')}</p>
   {notice&&<p role="status">{notice}</p>}{(error||files.isError)&&<p role="alert">{error||(files.error as Error)?.message}</p>}
   {!!warnings.length&&<details><summary>{t('Import checks','导入核对事项')} ({warnings.length})</summary><ul>{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
   {!active&&<>
    <fieldset disabled={busy||rows.length>0}><legend>{t('Result table','结果表格')}</legend>
     <a href={`/api/projects/${encodeURIComponent(projectId)}/measurement-result-batches/template`}>{t('Download template for approved experiments','下载已批准实验的批量模板')}</a>
     <label>{t('Upload batch result table','上传本批结果表格')}<input aria-label={t('Upload batch result table','上传本批结果表格')} type="file" accept=".csv,.tsv,.xlsx" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value='';}}/></label>
     <label>{t('Saved result table','已保存的结果表格')}<select aria-label={t('Saved result table','已保存的结果表格')} value={fileId} onChange={e=>{setFileId(e.target.value);setSheets([]);setSheet('');}}><option value="">{t('Choose a file','请选择文件')}</option>{files.data?.files.filter(f=>/\.(csv|tsv|xlsx)$/i.test(f.filename)).map(f=><option key={f.id} value={f.id}>{f.filename}</option>)}</select></label>
     {!!sheets.length&&<label>{t('Batch result worksheet','本批结果工作表')}<select aria-label={t('Batch result worksheet','本批结果工作表')} value={sheet} onChange={e=>setSheet(e.target.value)}><option value="">{t('Choose a worksheet','请选择工作表')}</option>{sheets.map(s=><option key={s.name} value={s.name} disabled={!s.eligible}>{s.name}{s.hidden?t(' (hidden)','（隐藏）'):''}</option>)}</select></label>}
     <button type="button" disabled={!fileId||sheets.length>0&&!sheet} onClick={()=>void read()}>{t('Read batch table','读取本批表格')}</button>
    </fieldset>
    {!!rows.length&&<>
     <label>{t('Default reason for entries still awaiting review','待核对项目的默认记录说明')}<textarea aria-label={t('Default reason for entries still awaiting review','待核对项目的默认记录说明')} value={defaultReason} maxLength={1200} onChange={e=>{setDefaultReason(e.target.value);setRows(values=>values.map(r=>r.reviewed?r:{...r,reason:e.target.value}));pending.current=null;}}/></label>
     <p>{t(`${chosen.filter(r=>r.reviewed).length} of ${chosen.length} selected entries reviewed`, `已核对 ${chosen.filter(r=>r.reviewed).length} / ${chosen.length} 项选中结果`)}</p>
     {rows.length>200&&<p>{t('Save up to 200 entries at a time. Remaining entries stay in this list.','每次最多保存 200 项，其余输入会保留在本列表。')}</p>}
     <div className="measurement-batch-rows">{rows.map(row=>{const experiment=experiments.find(e=>e.id===row.experimentId),group=experiment?.protocol.designRun as {id:string}|undefined;return <article key={row.experimentId}>
      <label><input type="checkbox" aria-label={t(`Include ${row.input.sampleId}`,`纳入 ${row.input.sampleId}`)} checked={selected.includes(row.experimentId)} disabled={busy||!selected.includes(row.experimentId)&&selected.length>=200} onChange={e=>{setSelected(values=>e.target.checked?[...values,row.experimentId]:values.filter(id=>id!==row.experimentId));pending.current=null;}}/>{group?.id} · {t('Replicate','重复')} {String(experiment?.protocol.replicateIndex)} · {row.input.sampleId}</label>
      <p>{summary(row.input)}</p><p>{row.input.observedAt} · {row.input.origin==='project-experiment'?t('Project measurement','本项目实测'):row.input.origin==='simulation'?t('Simulation','模拟数据'):row.input.origin==='literature'?t('Literature data','文献数据'):t('Origin unconfirmed','来源待确认')}</p>
      <span>{row.reviewed?(row.reviewed.expectedVersion?t('Reviewed · correction will be appended','已核对 · 将追加纠正版本'):t('Reviewed · new result','已核对 · 新记录')):t('Awaiting review','待核对')}</span>
      <button type="button" disabled={busy} onClick={()=>{changeRow(row.experimentId,{reviewed:undefined});setEditing(row.experimentId);setNotice('');}}>{row.reviewed?t('Review again','重新核对'):t('Review this entry','核对本项')}</button>
     </article>;})}</div>
     <button type="button" className="button button-primary" disabled={busy||!chosen.length||chosen.some(r=>!r.reviewed)} onClick={()=>void save()}>{t('Save selected reviewed results','统一保存选中结果')}</button>
     <button type="button" disabled={busy} onClick={()=>{setRows([]);setSelected([]);pending.current=null;setNotice(t('Pending inputs cleared; original files are retained.','已清空本批待保存输入，原始文件仍保留。'));}}>{t('Clear pending batch','清空本批待保存输入')}</button>
    </>}
   </>}
   {active&&<MeasurementResultPanel key={active.experimentId} projectId={projectId} experimentId={active.experimentId} initialInput={active.input} initialReason={active.reason} initialReconcile={active.reconcileHypotheses} onDraftChange={draft=>changeRow(active.experimentId,{...draft,reviewed:undefined})} onBack={draft=>{changeRow(active.experimentId,{...draft,reviewed:undefined});setEditing(null);}} onReview={reviewed=>{changeRow(active.experimentId,{input:reviewed.input,reason:reviewed.reason,reconcileHypotheses:reviewed.reconcileHypotheses,reviewed});setEditing(null);setNotice(t('Entry reviewed; not yet saved.','本项已核对，尚未统一保存。'));}}/>}
  </div>}
 </section>;
}
