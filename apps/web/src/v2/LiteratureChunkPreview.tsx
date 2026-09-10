import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useTranslation} from './localization';
interface Member {representationId:string;blockId:string;annotationId:string|null;cellId:string|null;startUtf16:number;endUtf16:number;exactText:string;locators:Array<{pageNumber:number;bbox:number[]}>}
interface FormulaResult {latex:string;context:Array<{blockId:string;text:string;locators:Array<{pageNumber:number}>}>;variableDefinitions?:Array<{symbols:string[];quote:string;blockId:string}>;unresolvedSymbols?:string[]}
interface Chunk {id:string;ordinal:number;kind:string;retrieval_text:string;token_count:number;eligible:boolean;members:Member[];context_members:Member[];issues:string[];source_objects:{blockIds?:string[];locators:Array<{pageNumber:number}>;assets:Array<{filename:string}>;visualTextMembers?:Member[]}}
async function request<T>(url:string,init?:RequestInit):Promise<T>{const res=await fetch(url,init);const data=await res.json();if(res.status===401)window.dispatchEvent(new Event('auto-r:auth-required'));if(!res.ok)throw new Error(data.error||'Request failed');return data;}
export function LiteratureChunkPreview({projectId,documentId,extractionId,editable}:{projectId:string;documentId:string;extractionId:string;editable:boolean}){
  const {t}=useTranslation(),client=useQueryClient();const [busy,setBusy]=useState(false),[error,setError]=useState(''),[member,setMember]=useState<(Member&{chunkId:string})|null>(null),[filter,setFilter]=useState('all');
  const [formulas,setFormulas]=useState<Record<string,FormulaResult>>({}),[formulaBusy,setFormulaBusy]=useState('');
  const base=`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/structure/${encodeURIComponent(extractionId)}`;
  const key=['literature-chunks',projectId,documentId,extractionId];
  const formula=async(chunk:Chunk)=>{const id=chunk.source_objects.blockIds?.[0];if(!id)return;setFormulaBusy(chunk.id);setError('');try{const result=await request<FormulaResult>(`${base}/formula/${encodeURIComponent(id)}`,{method:'POST'});setFormulas(old=>({...old,[chunk.id]:result}));await client.invalidateQueries({queryKey:['document-structure',projectId]});}catch(e){setError((e as Error).message);}finally{setFormulaBusy('');}};
  const data=useQuery({queryKey:key,queryFn:()=>request<{sets:Array<{id:string;profile:{maxTokens:number;targetTokens:number;overlapTokens:number;tokenizer:string};summary:{chunks:number;eligible:number;overLimit:number}}>;chunks:Chunk[]}>(`${base}/chunks`)});
  const source=useQuery({queryKey:['chunk-source',projectId,documentId,extractionId,member?.representationId],queryFn:()=>request<{text_content:string;provenance:{origin:string;mapping:string}}>(`${base}/chunks/sources/${encodeURIComponent(member!.representationId)}`),enabled:!!member});
  const prepare=async()=>{setBusy(true);setError('');try{await request(`${base}/chunks`,{method:'POST'});await client.invalidateQueries({queryKey:key});}catch(cause){setError((cause as Error).message);}finally{setBusy(false);}};
  const set=data.data?.sets?.[0];
  const kinds:Record<string,string>={paragraph:'正文',list_item:'列表',caption:'图表注',footnote:'脚注',table:'表格',scheme:'反应式',figure:'图',equation:'公式',unclassified:'未分类'};
  return <section className="literature-chunk-preview" aria-label={t('Source-mapped chunks','可追溯切片')}>
    <h4>{t('Source-mapped chunks','可追溯切片')}</h4><p>{t('Preview the text and original sources that will feed retrieval. These chunks are not yet a vector index.','预览用于后续检索的文字和出处。生成切片不等于已建立向量索引。')}</p>
    {(error||data.isError)&&<p role="alert">{error||(data.error as Error)?.message}</p>}
    {!set?<button disabled={!editable||busy||data.isPending} onClick={()=>void prepare()}>{busy?t('Preparing…','正在生成…'):t('Prepare source-mapped chunks','生成可追溯切片')}</button>:<>
      <p>{t(`${set.summary.chunks} chunks · ${set.summary.eligible} within retrieval limits`,`${set.summary.chunks} 个切片 · ${set.summary.eligible} 个满足检索大小与定位要求`)}{set.summary.overLimit>0&&t(` · ${set.summary.overLimit} oversized objects retained`, ` · ${set.summary.overLimit} 个超长对象完整保留`)}</p>
      <small>{t(`Trial profile: target ${set.profile.targetTokens}, limit ${set.profile.maxTokens} tokens; tokenizer ${set.profile.tokenizer}.`,`试行参数：目标 ${set.profile.targetTokens}、上限 ${set.profile.maxTokens} tokens；计数器 ${set.profile.tokenizer}。`)}</small>
      <label>{t('Show','显示')} <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t('All chunks','全部切片')}</option><option value="table">{t('Tables','表格')}</option><option value="issues">{t('Needs review','有待核对问题')}</option></select></label>
      <div className="chunk-preview-list">{data.data!.chunks.filter(c=>filter==='all'||filter==='issues'&&c.issues.length||c.kind===filter).map(chunk=><details key={chunk.id}>
        <summary>{chunk.ordinal+1}. {t(chunk.kind,kinds[chunk.kind]||chunk.kind)} · {chunk.source_objects?.visualTextMembers?.length?t(`Image with ${chunk.source_objects.visualTextMembers.length} text labels`, `图像与 ${chunk.source_objects.visualTextMembers.length} 处图内文字`):`${chunk.token_count} tokens`} {!chunk.eligible&&t(' · withheld from retrieval',' · 暂不用于检索')}</summary>
        {!!chunk.issues.length&&<p>{t('Source extraction has review flags; this is not verified evidence.','源解析存在待核对标记，不代表已核验的证据。')}{chunk.issues.includes('over-token-limit-preserved')&&t(' This object exceeds the token limit and was not truncated.',' 该对象超过 token 上限，未截断。')}</p>}
        {chunk.issues.includes('visual-text-owner-ambiguous')&&<p>{t('This text overlaps multiple figures. Its source is retained, but it is withheld from retrieval until its figure is resolved.','这段文字与多张图的位置重叠，归属尚不明确；保留来源，暂不用于检索。')}</p>}
        <pre className="chunk-retrieval-text">{chunk.retrieval_text}</pre>
        {formulas[chunk.id]?.variableDefinitions?.map((definition,i)=><p key={`definition-${i}`}><strong>{definition.symbols.join(', ')}</strong>：{definition.quote}</p>)}
        {!!formulas[chunk.id]?.unresolvedSymbols?.length&&<p>{t('Definitions still to check','定义仍需核对')}：{formulas[chunk.id].unresolvedSymbols!.join(', ')}</p>}
        {chunk.kind==='equation'&&<div><button disabled={!editable||!!formulaBusy} onClick={()=>void formula(chunk)}>{formulaBusy===chunk.id?t('Recognizing locally…','正在本地识别…'):t('Recognize / view LaTeX','识别／查看 LaTeX')}</button><small>{t('Only this region is processed. Saved results are reused.','只处理此公式区域；已有结果直接复用。')}</small>{formulas[chunk.id]&&<><pre>{formulas[chunk.id].latex}</pre><p>{t('Transcription unreviewed. Check the original image and variable definitions in nearby text.','转写尚未核验，请对照原图及以下原文中的变量定义。')}</p>{formulas[chunk.id].context.map(c=><p key={c.blockId}>{c.text}（{c.locators.map(l=>`p.${l.pageNumber}`).join(', ')}）</p>)}</>}</div>}
        <div className="chunk-source-actions">{[...chunk.context_members,...chunk.members].map((m,i)=><button key={`${m.representationId}:${i}`} aria-expanded={member?.chunkId===chunk.id&&member.representationId===m.representationId&&member.startUtf16===m.startUtf16&&member.endUtf16===m.endUtf16} onClick={()=>setMember({...m,chunkId:chunk.id})}>{t('Source','来源')} {i+1}{m.cellId?t(' · table cell',' · 单元格'):''} · {m.locators.map(l=>`p.${l.pageNumber}`).join(',')}</button>)}</div>
        {member?.chunkId===chunk.id&&<div className="chunk-source-preview" role="region" aria-label={t('Original source text','来源原文')}><button onClick={()=>setMember(null)}>{t('Close source','关闭原文')}</button><p>{t('Highlighted text is the part of this saved source used by the chunk. Open the PDF to check the original page.','黄色标出当前切片使用的来源文字；查看原始版面请打开 PDF 对应页。')}</p>
          {source.isPending&&<p role="status">{t('Loading source…','正在加载原文…')}</p>}
          {source.isError&&<p role="alert">{(source.error as Error).message}</p>}
          {source.data&&<p className="document-block-text">{source.data.text_content.slice(0,member.startUtf16)}<mark>{source.data.text_content.slice(member.startUtf16,member.endUtf16)}</mark>{source.data.text_content.slice(member.endUtf16)}</p>}
          {member.annotationId&&<small>{t('Derived transcription or table extraction · unreviewed','派生转写或表格识别结果 · 未核验')}</small>}
        </div>}
        {(chunk.source_objects?.assets||[]).map(asset=><img key={asset.filename} loading="lazy" src={`${base}/assets/${asset.filename}`} alt={t('Original source region','原始来源区域')}/>)}
        {!!chunk.source_objects?.visualTextMembers?.length&&<details className="figure-text-labels"><summary>{t('Text inside the image · not searched separately','图内文字 · 不单独检索')}</summary><p>{t('Axis ticks and labels are retained with this image. They do not establish curve values or experimental conclusions.','刻度和标签已归入此图保留；这些文字不代表已读出曲线数值或实验结论。')}</p><p className="document-block-text">{chunk.source_objects.visualTextMembers.map(m=>m.exactText).join(' · ')}</p></details>}
        {[...new Set([...(chunk.source_objects?.locators||[]),...chunk.members.flatMap(m=>m.locators),...chunk.context_members.flatMap(m=>m.locators)].map(l=>l.pageNumber))].map(page=><a key={page} href={`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(documentId)}/file#page=${page}`} target="_blank" rel="noreferrer">{t('Original PDF page','原 PDF 页')} {page} </a>)}
      </details>)}</div>
    </>}
  </section>;
}
