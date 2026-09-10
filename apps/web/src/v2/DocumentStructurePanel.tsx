import {useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
import {LiteratureChunkPreview} from './LiteratureChunkPreview';
import {LiteratureKnowledgeCard} from './LiteratureKnowledgeCard';
import {LiteratureUsageBadge} from './ChatLiteratureSummary';
import type {LiteratureReport} from './research-chat-api';

interface Issue {code:string;blockId:string|null;detail:string;suggestedAction:string}
interface DeviceRuntime {selectedDevice?:string;fallbackReason?:string;stageDevices?:Record<string,string>}
interface StructureRow {device_runtime?:DeviceRuntime;started_at?:string|null;failure_code?:string|null}
interface StructureRow {document_id:string;title:string;doi?:string;original_filename?:string;page_count?:number;extracted_page_count?:number;linked_project_count?:number;evidence_count?:number;file_status?:string;id:string|null;state:string|null;quality_state:string|null;summary:{pages?:number;blocks?:number;tables?:number;figures?:number;equations?:number};issues:Issue[];error_message:string|null;progress_phase?:string;completed_pages?:number|null;total_pages?:number|null;chunk_set_id?:string|null;chunk_summary?:{chunks:number}}
interface Block {id:string;kind:string;section_path:string[];content:{text:string;assets:Array<{filename:string;pageNumber:number}>};locators:Array<{pageNumber:number;bbox:number[]}>;annotations:Array<{kind:string;payload:{latex?:string;num_rows?:number;num_cols?:number;table_cells?:Array<{start_row_offset_idx:number;start_col_offset_idx:number;row_span?:number;col_span?:number;text:string}>}}>}
async function request<T>(url:string,init?:RequestInit):Promise<T>{const response=await fetch(url,init);const body=await response.json();if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!response.ok)throw new Error(body.error||'Request failed');return body;}
export function DocumentStructurePanel({projectId,editable,answerReport,tools,renderDocumentActions}:{projectId:string;editable:boolean;answerReport?:LiteratureReport;tools?:ReactNode;renderDocumentActions?:(documentId:string)=>ReactNode}){
  const {t}=useTranslation(),client=useQueryClient();const [selected,setSelected]=useState<StructureRow|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const base=`/api/projects/${encodeURIComponent(projectId)}`;
  const [checked,setChecked]=useState<string[]>([]),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[batch,setBatch]=useState<string[]>([]),[notice,setNotice]=useState('');
  const list=useQuery({queryKey:['document-structures',projectId],queryFn:()=>request<{enabled:boolean;documents:StructureRow[]}>(`${base}/document-structures`),refetchInterval:5000});
  const detail=useQuery({queryKey:['document-structure',projectId,selected?.id],queryFn:()=>request<{blocks:Block[];metadata?:{authors:Array<{text:string}>;affiliations:Array<{text:string}>};removedBlocks?:unknown[];links:Array<{relation:string;status:string}>;issues:Issue[]}>(`${base}/literature/${selected!.document_id}/structure/${selected!.id}`),enabled:!!selected?.id});
  const states:Record<string,string>={queued:t('Queued','等待解析'),running:t('Parsing structure','正在解析结构'),failed:t('Parsing failed','解析失败'),cancelled:t('Stopped','已终止'),completed:t('Structured · unreviewed','结构已提取 · 尚未核验')};
  const rows=list.data?.documents||[],pendingRows=rows.filter(row=>!row.state),eligibleRows=rows.filter(row=>(!row.state||['failed','cancelled'].includes(row.state))&&row.file_status!=='processing');
  const activeRows=rows.filter(row=>['queued','running'].includes(row.state||''));
  const visible=rows.filter(row=>(filter==='all'||filter==='pending'&&!row.state||filter===row.state||filter==='issues'&&row.issues?.length>0)&&`${row.title} ${row.doi||''} ${row.original_filename||''}`.toLowerCase().includes(search.toLowerCase()));
  const selectable=visible.filter(row=>eligibleRows.includes(row)),selection=checked.filter(id=>eligibleRows.some(row=>row.document_id===id));
  const batchRows=rows.filter(row=>batch.includes(row.document_id)),settled=batchRows.filter(row=>['completed','failed','cancelled'].includes(row.state||'')).length;
  const phases:Record<string,string>={preparing:t('Preparing PDF','正在准备 PDF'),parsing:t('Recognizing layout, text and tables','正在识别版面、正文与表格'), 'extracting-regions':t('Saving original figure/table regions','正在保存原图表区域'),saving:t('Saving document structure','正在保存文献结构'),chunking:t('Preparing source-mapped chunks','正在生成可追溯切片'),'chunks-failed':t('Structure saved; chunk preparation needs retry','结构已保存，切片生成需要重试')};
  phases['device-selection']=t('Detecting available acceleration','正在检测可用加速设备');phases['cpu-fallback']=t('GPU unavailable for this operation; retrying on CPU','GPU 无法执行当前模型，正在退回 CPU 重试');
  const deviceText=(row:StructureRow)=>{
    const runtime=row.device_runtime||(row.summary as {runtime?:DeviceRuntime})?.runtime;
    if(!runtime?.selectedDevice)return t('Device not recorded for this earlier task','旧任务未记录设备');
    const label=(device:string)=>device.startsWith('mps')?'Apple MPS':device.startsWith('cuda')?'NVIDIA CUDA':'CPU';
    const stages=Object.entries(runtime.stageDevices||{}).map(([stage,device])=>`${({layout:t('Layout','版面'),table:t('Table','表格'),formula:t('Formula','公式')} as Record<string,string>)[stage]||stage} ${label(device)}`).join(' · ');
    return `${t('Device','运行设备')}：${label(runtime.selectedDevice)}${stages?` · ${stages}`:''}${runtime.fallbackReason?` · ${runtime.fallbackReason==='gpu-memory-exhausted'?t('GPU memory insufficient; CPU fallback','GPU 内存不足，已回退 CPU'):t('GPU model/operator incompatible; CPU fallback','GPU 模型或算子不兼容，已回退 CPU')}`:''}`;
  };
  const enqueueBatch=async(ids:string[])=>{if(!ids.length)return;setBusy('batch');setError('');setNotice('');try{
    const response:{results:Array<{documentId:string;state:string;error?:string}>}={results:[]};
    for(let offset=0;offset<ids.length;offset+=200){const next=await request<typeof response>(`${base}/document-structures`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({documentIds:ids.slice(offset,offset+200)})});response.results.push(...next.results);setBatch(response.results.filter(row=>row.state!=='failed-to-queue').map(row=>row.documentId));}
    const accepted=response.results.filter(row=>row.state!=='failed-to-queue');setBatch(accepted.map(row=>row.documentId));setChecked(checked.filter(id=>!accepted.some(row=>row.documentId===id)));
    setNotice(t(`${accepted.length} papers queued or already processing.`,`${accepted.length} 篇已加入队列或正在处理。`));
    const failed=response.results.filter(row=>row.error);if(failed.length)setError(failed.map(row=>`${rows.find(r=>r.document_id===row.documentId)?.title}: ${row.error}`).join('\n'));
    await client.invalidateQueries({queryKey:['document-structures',projectId]});
  }catch(cause){setError((cause as Error).message);}finally{setBusy('');}};
  const cancel=async(documentIds?:string[])=>{setBusy('cancel');setError('');try{
    const result=await request<{cancelled:Array<{id:string}>}>(`${base}/document-structures/cancel`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({documentIds:documentIds??null})});
    setNotice(t(`Stopped ${result.cancelled.length} tasks. PDFs, completed structures and chunks are retained for reuse.`, `已终止 ${result.cancelled.length} 项任务。原 PDF、已完成的结构和切片均保留，下次可复用。`));
    await client.invalidateQueries({queryKey:['document-structures',projectId]});
  }catch(cause){setError((cause as Error).message);}finally{setBusy('');}};
  const elapsed=(row:StructureRow)=>{const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(row.started_at||''))/1000));return Number.isFinite(seconds)?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:null;};
  const kinds:Record<string,string>={paragraph:'正文',section:'章节',caption:'图表注',footnote:'脚注',figure:'图',table:'表格',equation:'公式',scheme:'反应式',page_furniture:'页眉页脚',unclassified:'未分类',list_item:'列表',reference_entry:'参考文献'};
  const issueLabels:Record<string,string>={'suspect-symbols':'符号或编码可疑，建议 OCR 核对','missing-caption':'未关联图注','missing-location':'缺少原页位置','invalid-location':'原页坐标无法确认','missing-asset':'原区域图像缺失','table-structure-missing':'表格结构不完整，建议补充解析','low-text-page':'文字较少，建议检查原页或 OCR','missing-link-target':'注释关联目标缺失'};
  issueLabels['formula-transcription-deferred']='公式原图与位置已保留，模型转写尚未执行；请核对原图。';
  const enqueue=(row:StructureRow)=>enqueueBatch([row.document_id]);
  const cleanDocuments=async()=>{setBusy('cleanup');setError('');try{
    const completed=rows.filter(r=>r.state==='completed'&&r.id);
    for(const [i,row] of completed.entries()){setNotice(t(`Cleaning ${i+1}/${completed.length}`,`正在整理 ${i+1}/${completed.length}`));await request(`${base}/literature/${row.document_id}/structure/${row.id}/enrich`,{method:'POST'});}
    await client.invalidateQueries({queryKey:['document-structure',projectId]});await client.invalidateQueries({queryKey:['literature-chunks',projectId]});
    setNotice(t('Publishing decorations removed; author metadata organized. Original PDFs retained.','出版装饰已从处理结果移除，作者信息已整理；原 PDF 保留。'));
  }catch(e){setError((e as Error).message);}finally{setBusy('');}};
  return <section className="workspace-section document-structure-panel">
    <button disabled={!editable||!!busy} onClick={()=>void cleanDocuments()}>{t('Clean publishing decorations and author metadata','清理出版装饰与作者信息')}</button>
    <h3>{t('Project papers and processing','项目文献与处理状态')}</h3>
    {tools}
    <p>{t('New imports process automatically. Select older papers to prepare their structure and chunks. Original PDFs and citations are preserved; vector indexing is not connected yet.','新导入文献会自动处理；旧文献可多选或一键补做结构解析与切片。原 PDF 与引用保留，向量索引尚未接通。')}</p>
    <p>{t('Text, figures and tables are processed first. Formula images are retained; formula transcription is deferred. Stopping keeps completed papers; an unfinished paper restarts on retry.','优先提取正文与图表，公式保留原图，暂不运行耗时的公式转写。终止后保留已完成文献；未完成的单篇重试时重新解析。')}</p>
    <div className="structure-status-summary">{[[t('Total','全部'),rows.length],[t('Not started','未处理'),pendingRows.length],[t('Queued','排队'),rows.filter(r=>r.state==='queued').length],[t('Processing','处理中'),rows.filter(r=>r.state==='running').length],[t('Structured','已解析'),rows.filter(r=>r.state==='completed').length],[t('Chunked','已切片'),rows.filter(r=>r.chunk_set_id).length],[t('Failed','失败'),rows.filter(r=>r.state==='failed').length]].map(([label,count])=><span key={label}><strong>{count}</strong>{label}</span>)}</div>
    <div className="structure-batch-toolbar"><input aria-label={t('Find a paper','查找文献')} placeholder={t('Title, DOI or filename','标题、DOI 或文件名')} value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label={t('Processing status','处理状态')} value={filter} onChange={e=>setFilter(e.target.value)}>{[['all',t('All','全部')],['pending',t('Not started','未处理')],['queued',t('Queued','排队')],['running',t('Processing','处理中')],['completed',t('Structured','已解析')],['failed',t('Failed','失败')],['issues',t('Needs review','有待核对问题')]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
    <div className="structure-batch-toolbar"><label><input type="checkbox" aria-label={t('Select actionable papers in this view','全选当前可处理文献')} checked={!!selectable.length&&selectable.every(r=>checked.includes(r.document_id))} disabled={!editable||!!busy||!selectable.length} onChange={e=>setChecked(e.target.checked?[...new Set([...checked,...selectable.map(r=>r.document_id)])]:checked.filter(id=>!selectable.some(r=>r.document_id===id)))}/>{t('Select this view','全选当前列表')}</label><button disabled={!editable||!!busy||!list.data?.enabled||!selection.length} onClick={()=>void enqueueBatch(selection)}>{t(`Parse selected (${selection.length})`,`解析所选（${selection.length}）`)}</button><button disabled={!editable||!!busy||!list.data?.enabled||!pendingRows.length} onClick={()=>void enqueueBatch(pendingRows.filter(row=>row.file_status!=='processing').map(row=>row.document_id))}>{t('Parse all unprocessed papers','一键解析未处理文献')}</button></div>
    <div className="structure-batch-toolbar"><button disabled={!editable||!!busy||!activeRows.length} onClick={()=>void cancel()}>{t(`Stop all pending tasks (${activeRows.length})`,`一键终止待处理任务（${activeRows.length}）`)}</button><span>{t(`Stopped: ${rows.filter(r=>r.state==='cancelled').length}`,`已终止：${rows.filter(r=>r.state==='cancelled').length}`)}</span></div>
    {notice&&<p role="status">{notice}</p>}
    {batch.length>0&&<div className="structure-batch-progress" role="status"><p>{t(`This batch: ${settled}/${batch.length} finished · ${batchRows.filter(r=>r.state==='failed').length} failed`,`本批次：${settled}/${batch.length} 篇已结束 · ${batchRows.filter(r=>r.state==='failed').length} 篇失败`)}</p><progress aria-label={t('Batch processing progress','批次处理进度')} value={settled} max={batch.length}/></div>}
    {list.data&&!list.data.enabled&&<p>{t('The local parser is not enabled.','本地结构解析器尚未启用。')}</p>}
    {(error||list.isError||detail.isError)&&<p role="alert">{error||(list.error as Error)?.message||(detail.error as Error)?.message}</p>}
    {!list.isPending&&!visible.length&&<p>{t('No papers match this view.','当前筛选没有文献。')}</p>}
    <div className="document-structure-list">{visible.map(row=><article key={row.document_id}>
      <div className="structure-paper-heading"><input type="checkbox" aria-label={`${t('Select paper','选择文献')} ${row.title}`} disabled={!editable||!!busy||!eligibleRows.includes(row)} checked={selection.includes(row.document_id)} onChange={e=>setChecked(e.target.checked?[...checked,row.document_id]:checked.filter(id=>id!==row.document_id))}/><strong>{row.title}</strong></div>
      <small>{row.original_filename}{row.doi&&` · DOI ${row.doi}`}</small><p className="structure-paper-metadata">{t(`${row.page_count??'—'} pages · ${row.extracted_page_count??'—'} text pages · ${row.linked_project_count??1} project links · ${row.evidence_count??0} evidence records`,`${row.page_count??'—'} 页 · ${row.extracted_page_count??'—'} 个文本页 · ${row.linked_project_count??1} 个项目链接 · ${row.evidence_count??0} 条证据` )}</p>
      <LiteratureUsageBadge report={answerReport} documentId={row.document_id}/>
      {row.state&&row.state!=='queued'&&<p className="structure-paper-metadata">{deviceText(row)}</p>}
      <div className="structure-paper-actions"><a href={`${base}/literature/${row.document_id}/file`} target="_blank" rel="noreferrer">{t('Open PDF','打开 PDF')}</a>{renderDocumentActions?.(row.document_id)}<span className={`structure-state structure-state-${row.state||'pending'}`}>{row.state?states[row.state]:t('Not processed','未处理')}</span><span>{row.chunk_set_id?t(`Chunked · ${row.chunk_summary?.chunks??0}`,`已切片 · ${row.chunk_summary?.chunks??0} 个`):t('Not chunked','未切片')}</span></div>
      {row.state==='running'&&<div className="structure-live-progress" role="status"><p>{phases[row.progress_phase||'preparing']||t('Processing document','正在处理文献')}{row.progress_phase==='extracting-regions'&&row.total_pages?` · ${row.completed_pages??0}/${row.total_pages} ${t('pages','页')}`:''}</p>{row.progress_phase==='extracting-regions'&&row.total_pages?<progress aria-label={`${t('Region extraction progress','图表区域提取进度')} ${row.title}`} value={row.completed_pages||0} max={row.total_pages}/>:<progress aria-label={`${t('Document processing','文献处理中')} ${row.title}`}/>}<small>{t('Layout recognition has no reliable percentage; progress below reflects actual stages.','版面识别阶段没有可靠百分比，这里展示真实阶段进度。')}</small></div>}
      {row.state==='queued'&&<p>{t('Queued; the worker processes one paper at a time.','已排队，后台依次处理。')}</p>}
      {row.state==='running'&&<p>{elapsed(row)&&`${t('Elapsed','已运行')} ${elapsed(row)} · `}{t('15-minute limit per paper. You can stop now and keep completed results.','每篇上限 15 分钟，可随时终止并保留已完成结果。')}</p>}
      {['running','queued'].includes(row.state||'')&&<button disabled={!editable||!!busy} onClick={()=>void cancel([row.document_id])}>{t('Stop this paper','终止此篇')}</button>}
      {row.state==='cancelled'&&<p>{t('Stopped. Original PDF and completed results are retained.','已终止。原 PDF 与已完成结果已保留。')}</p>}
      {row.state==='completed'&&<p>{t('Blocks','内容块')} {row.summary.blocks} · {t('Tables','表')} {row.summary.tables} · {t('Figures','图')} {row.summary.figures}{!row.chunk_set_id&&row.progress_phase==='chunking'&&t(' · Preparing chunks…',' · 正在生成切片…')}{row.progress_phase==='chunks-failed'&&` · ${phases['chunks-failed']}`}</p>}
      {row.state==='completed'&&<p>{t(`${row.issues?.length||0} issues need review`,`${row.issues?.length||0} 项问题待核对`)} · {t('Recognition accuracy is not yet verified.','识别准确性尚未经核验。')}</p>}
      {row.error_message&&<p role="alert">{row.error_message}</p>}
      {(!row.state||['failed','cancelled'].includes(row.state))&&<button disabled={!editable||!list.data?.enabled||!!busy} onClick={()=>void enqueue(row)}>{row.state?t('Retry parsing','重试解析'):t('Parse document structure','解析文献结构')}</button>}
      {row.state==='completed'&&<button onClick={()=>setSelected(selected?.id===row.id?null:row)}>{t('View blocks and issues','查看内容块与问题')}</button>}
      {selected?.id===row.id&&detail.data&&<div className="document-structure-detail">
        <LiteratureKnowledgeCard projectId={projectId} documentId={row.document_id}/>
        {detail.data.metadata&&<details><summary>{t('Authors and affiliations · extracted, unreviewed','作者与单位 · 提取结果待核对')}</summary>{detail.data.metadata.authors.map((a,i)=><p key={`author-${i}`}>{a.text}</p>)}{detail.data.metadata.affiliations.map((a,i)=><p key={`affiliation-${i}`}>{a.text}</p>)}</details>}
        <LiteratureChunkPreview key={row.id} projectId={projectId} documentId={row.document_id} extractionId={row.id!} editable={editable}/>
        <details><summary>{t('Issues and relationships','问题与关联')}</summary>{detail.data.issues.map((issue,i)=><p key={i}>{t(issue.detail,issueLabels[issue.code]||issue.detail)}</p>)}<p>{t('Resolved links','已解析关联')}：{detail.data.links.filter(link=>link.status==='resolved').length} · {t('Unresolved or ambiguous','未解析或有歧义')}：{detail.data.links.filter(link=>link.status!=='resolved').length}</p></details>
        {detail.data.blocks.filter(block=>block.kind!=='page_furniture').map(block=><details key={block.id}><summary>{t(block.kind,kinds[block.kind]||block.kind)} · {block.locators.map(l=>`p.${l.pageNumber}`).join(', ')} · {block.content.text?.slice(0,75)}</summary>
          {block.content.text&&<p className="document-block-text">{block.content.text}</p>}
          {block.annotations.map((annotation,i)=><div key={i}><small>{t('Derived extraction · unreviewed','派生识别结果 · 未核验')}</small>{annotation.kind==='latex-transcription'?<pre>{annotation.payload.latex}</pre>:<div className="document-table-scroll"><table><tbody>{Array.from({length:Math.min(annotation.payload.num_rows||0,500)},(_,r)=><tr key={r}>{(annotation.payload.table_cells||[]).filter(cell=>cell.start_row_offset_idx===r).sort((a,b)=>a.start_col_offset_idx-b.start_col_offset_idx).map((cell,c)=><td key={c} rowSpan={cell.row_span||1} colSpan={cell.col_span||1}>{cell.text}</td>)}</tr>)}</tbody></table>{(annotation.payload.num_rows||0)>500&&<p>{t('Preview shows the first 500 rows; open the original for the complete table.','预览显示前 500 行，完整表格请查看原页。')}</p>}</div>}</div>)}
          {(block.content.assets||[]).map(asset=><a key={asset.filename} href={`${base}/literature/${row.document_id}/structure/${row.id}/assets/${asset.filename}`} target="_blank" rel="noreferrer"><img loading="lazy" src={`${base}/literature/${row.document_id}/structure/${row.id}/assets/${asset.filename}`} alt={t('Original PDF region','原 PDF 区域')}/></a>)}
          {[...new Set(block.locators.map(l=>l.pageNumber))].map(page=><a key={page} href={`${base}/literature/${row.document_id}/file#page=${page}`} target="_blank" rel="noreferrer">{t('Open original page','查看原页')} {page} </a>)}
        </details>)}
      </div>}
    </article>)}</div>
  </section>;
}
