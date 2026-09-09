import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
import {LiteratureChunkPreview} from './LiteratureChunkPreview';

interface Issue {code:string;blockId:string|null;detail:string;suggestedAction:string}
interface StructureRow {document_id:string;title:string;id:string|null;state:string|null;quality_state:string|null;summary:{pages?:number;blocks?:number;tables?:number;figures?:number;equations?:number};issues:Issue[];error_message:string|null}
interface Block {id:string;kind:string;section_path:string[];content:{text:string;assets:Array<{filename:string;pageNumber:number}>};locators:Array<{pageNumber:number;bbox:number[]}>;annotations:Array<{kind:string;payload:{latex?:string;num_rows?:number;num_cols?:number;table_cells?:Array<{start_row_offset_idx:number;start_col_offset_idx:number;row_span?:number;col_span?:number;text:string}>}}>}
async function request<T>(url:string,init?:RequestInit):Promise<T>{const response=await fetch(url,init);const body=await response.json();if(response.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!response.ok)throw new Error(body.error||'Request failed');return body;}
export function DocumentStructurePanel({projectId,editable}:{projectId:string;editable:boolean}){
  const {t}=useTranslation(),client=useQueryClient();const [selected,setSelected]=useState<StructureRow|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const base=`/api/projects/${encodeURIComponent(projectId)}`;
  const list=useQuery({queryKey:['document-structures',projectId],queryFn:()=>request<{enabled:boolean;documents:StructureRow[]}>(`${base}/document-structures`),refetchInterval:5000});
  const detail=useQuery({queryKey:['document-structure',projectId,selected?.id],queryFn:()=>request<{blocks:Block[];links:Array<{relation:string;status:string}>;issues:Issue[]}>(`${base}/literature/${selected!.document_id}/structure/${selected!.id}`),enabled:!!selected?.id});
  const states:Record<string,string>={queued:t('Queued','等待解析'),running:t('Parsing structure','正在解析结构'),failed:t('Parsing failed','解析失败'),completed:t('Structured · unreviewed','结构已提取 · 尚未核验')};
  const kinds:Record<string,string>={paragraph:'正文',section:'章节',caption:'图表注',footnote:'脚注',figure:'图',table:'表格',equation:'公式',scheme:'反应式',page_furniture:'页眉页脚',unclassified:'未分类',list_item:'列表',reference_entry:'参考文献'};
  const issueLabels:Record<string,string>={'suspect-symbols':'符号或编码可疑，建议 OCR 核对','missing-caption':'未关联图注','missing-location':'缺少原页位置','invalid-location':'原页坐标无法确认','missing-asset':'原区域图像缺失','table-structure-missing':'表格结构不完整，建议补充解析','low-text-page':'文字较少，建议检查原页或 OCR','missing-link-target':'注释关联目标缺失'};
  const enqueue=async(row:StructureRow)=>{setBusy(row.document_id);setError('');try{await request(`${base}/literature/${row.document_id}/structure`,{method:'POST'});await client.invalidateQueries({queryKey:['document-structures',projectId]});}catch(cause){setError((cause as Error).message);}finally{setBusy('');}};
  return <section className="workspace-section document-structure-panel">
    <h3>{t('Document structure','文献结构解析')}</h3>
    <p>{t('Docling extracts text, tables, figures and locations in the background. Original PDF/page citations are preserved. This is not a vector index or a reading receipt.','Docling 在后台提取正文、图表和原页位置，保留原 PDF 与页码引用。结构解析完成不等于已建立向量索引或模型已读。')}</p>
    {list.data&&!list.data.enabled&&<p>{t('The local parser is not enabled.','本地结构解析器尚未启用。')}</p>}
    {(error||list.isError||detail.isError)&&<p role="alert">{error||(list.error as Error)?.message||(detail.error as Error)?.message}</p>}
    <div className="document-structure-list">{(list.data?.documents||[]).map(row=><article key={row.document_id}>
      <strong>{row.title}</strong><p>{row.state?states[row.state]:t('Not structurally parsed yet','尚未进行结构解析')}{row.state==='completed'&&` · ${t('Blocks','内容块')} ${row.summary.blocks} · ${t('Tables','表')} ${row.summary.tables} · ${t('Figures','图')} ${row.summary.figures}`}</p>
      {row.state==='completed'&&<p>{t(`${row.issues?.length||0} issues need review`,`${row.issues?.length||0} 项问题待核对`)} · {t('Recognition accuracy is not yet verified.','识别准确性尚未经核验。')}</p>}
      {row.error_message&&<p role="alert">{row.error_message}</p>}
      {(!row.state||row.state==='failed')&&<button disabled={!editable||!list.data?.enabled||!!busy} onClick={()=>void enqueue(row)}>{row.state==='failed'?t('Retry parsing','重试解析'):t('Parse document structure','解析文献结构')}</button>}
      {row.state==='completed'&&<button onClick={()=>setSelected(selected?.id===row.id?null:row)}>{t('View blocks and issues','查看内容块与问题')}</button>}
      {selected?.id===row.id&&detail.data&&<div className="document-structure-detail">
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
