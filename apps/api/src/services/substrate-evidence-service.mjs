import {boundedReadQuery as query} from '../repositories/database.mjs';
import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {assertCurrentHybridSources} from './hybrid-chunk-service.mjs';
import {digest} from './substrate-exploration-policy.mjs';
import {conditionEvidenceScore} from './scheme-generation-context.mjs';
import {rankConditionSources} from './condition-evidence-policy.mjs';

// The document restriction enters SQL before ranking; a global top-k followed by
// filtering would silently lose relevant evidence from a small selected subset.
async function currentPages(projectId,documentIds,{terms=null,pageNumbers=null}={}){
 return (await query(`WITH eligible AS (SELECT d.id AS document_id,d.sha256,d.title,d.doi,p.page_number,
  COALESCE(NULLIF(p.text_content,''),ocr.text_content,'') AS body
  FROM projects project JOIN research_programs program ON program.id=project.program_id
  JOIN project_literature_links link ON link.project_id=project.id
  JOIN literature_documents d ON d.id=link.document_id AND d.program_id=project.program_id
  JOIN literature_pages p ON p.document_id=d.id
  LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id=p.document_id AND ocr.page_number=p.page_number
  WHERE project.id=$1 AND project.status='active' AND program.status='active' AND project.mode<>'public-sandbox'
  AND d.lifecycle_status='active' AND ($2::text[] IS NULL OR d.id=ANY($2)) AND ($4::int[] IS NULL OR p.page_number=ANY($4))
  AND ((d.status='ready' AND NULLIF(p.text_content,'') IS NOT NULL) OR (d.status='ocr-required' AND ocr.id IS NOT NULL)))
  SELECT *,CASE WHEN $3::text IS NULL THEN 0 ELSE ts_rank(to_tsvector('english',body),websearch_to_tsquery('english',$3)) END AS rank
  FROM eligible WHERE $3::text IS NULL OR to_tsvector('english',body) @@ websearch_to_tsquery('english',$3)
  ORDER BY rank DESC,document_id,page_number LIMIT CASE WHEN $3::text IS NULL THEN 2000 ELSE 30 END`,[projectId,documentIds,terms,pageNumbers])).rows;
}
export async function retrieveSubstratePageFallback(projectId,documentIds,queries,{purpose,nearby=[]}={}){
 const terms=[...new Set(queries.join(' ').toLowerCase().match(/[a-z][a-z0-9-]{3,}/g)||[])].filter(w=>!['with','from','that','this','reaction','substrate','evidence','potential','partner','scope'].includes(w));
 if(!terms.length)return [];
 let ranked=await currentPages(projectId,documentIds,{terms:terms.join(' OR ')});
 if(purpose==='experimental-conditions'){
  // Expand only pages adjacent to scoped retrieved passages, not every PDF.
  const allowed=nearby.filter(s=>!documentIds||documentIds.includes(s.documentId));
  const neighbors=allowed.length?await currentPages(projectId,[...new Set(allowed.map(s=>s.documentId))],{pageNumbers:[...new Set(allowed.flatMap(s=>s.pages.flatMap(p=>[p-1,p,p+1])).filter(p=>p>0))]}):[];
  const methods=await currentPages(projectId,documentIds,{terms:terms.slice(0,8).flatMap(term=>[`${term} procedure`,`${term} experimental`,`${term} mmol`]).join(' OR ')});
  ranked=[...new Map([...methods,...neighbors.filter(r=>allowed.some(s=>s.documentId===r.document_id&&s.pages.some(p=>Math.abs(p-r.page_number)<=1))),...ranked].map(r=>[`${r.document_id}:${r.page_number}`,r])).values()];
  ranked=rankConditionSources(ranked,queries);
 }
 const picked=[],counts=new Map();
 for(const row of ranked){if(picked.length>=6)break;if((counts.get(row.document_id)||0)>=2)continue;picked.push(row);counts.set(row.document_id,(counts.get(row.document_id)||0)+1);}
 return picked.map(row=>{
  const offsets=terms.map(term=>row.body.toLowerCase().indexOf(term)).filter(n=>n>=0);
  const procedure=purpose==='experimental-conditions'?row.body.search(/general procedure|experimental procedure|reaction conditions|\b(?:stirr?ed|irradiated|dissolved|added|heated)\b/i):-1;
  const start=Math.max(0,(procedure>=0?procedure:offsets.length?Math.min(...offsets):0)-500);
  return {key:`page:${row.document_id}:${row.page_number}`,documentId:row.document_id,title:row.title,doi:row.doi,kind:'full-text',pageNumber:row.page_number,pages:[row.page_number],text:row.body.slice(start,start+3500),pageHash:digest(row.body),fileHash:row.sha256,retrievalChannel:'scoped-page-keywords',url:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(row.document_id)}/file#page=${row.page_number}`};
 });
}
export async function validateSubstrateSources(projectId,sources){
 await assertCurrentHybridSources(projectId,sources.filter(s=>s.chunkId));
 const pages=sources.filter(s=>s.pageHash),current=pages.length?await currentPages(projectId,[...new Set(pages.map(s=>s.documentId))],{pageNumbers:[...new Set(pages.map(s=>s.pageNumber))]}):[];
 for(const s of pages){const row=current.find(r=>r.document_id===s.documentId&&r.page_number===s.pageNumber);if(!row||row.sha256!==s.fileHash||digest(row.body)!==s.pageHash||!row.body.includes(s.text))throw Object.assign(new Error('原文已更新或不再属于当前项目，请重新探索此类别。'),{code:'PAPER_SOURCE_CHANGED'});}
}
export async function markSubstrateEvidenceAvailability(projectId,candidates){
 const evidence=candidates.flatMap(c=>c.evidence||[]),local=evidence.filter(e=>e.source?.documentId);
 if(!local.length)return candidates;
 const ids=[...new Set(local.map(e=>e.source.documentId))];
 const pageRefs=local.filter(e=>e.source.pageHash);
 const [chunks,pages]=await Promise.all([local.some(e=>e.source.chunkId)?currentProjectChunks(projectId,{documentIds:ids}):[],pageRefs.length?currentPages(projectId,ids,{pageNumbers:[...new Set(pageRefs.map(e=>e.source.pageNumber))]}):[]]);
 for(const e of local){
  const s=e.source;
  if(s.chunkId){const row=chunks.find(r=>r.id===s.chunkId&&r.document_id===s.documentId&&(r.chunk_set_id||r.set_id)===s.setId);s.available=!!row&&row.retrieval_text.includes(e.quote);}
  else{const row=pages.find(r=>r.document_id===s.documentId&&r.page_number===s.pageNumber);s.available=!!row&&row.sha256===s.fileHash&&digest(row.body)===s.pageHash&&row.body.includes(e.quote);}
  if(!s.available)e.verification='source-no-longer-current';
 }
 return candidates;
}
