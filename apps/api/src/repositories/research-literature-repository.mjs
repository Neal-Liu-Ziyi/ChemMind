import {applyExperimentReviews} from '../services/literature-experiment-policy.mjs';
import {researchLiteratureSources} from '../services/research-literature-policy.mjs';
export async function getResearchLiteratureContext(client,projectId,question,selectedIds=[]){
 const rows=(await client.query(`SELECT k.card FROM projects p JOIN research_programs g ON g.id=p.program_id
 JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id
 JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
 JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
 JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id
 WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND d.lifecycle_status='active' ORDER BY d.id`,[projectId])).rows;
 const ids=rows.map(r=>r.card.documentId),reviews=ids.length?(await client.query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) ORDER BY version',[projectId,ids])).rows:[];
 const cards=rows.map(r=>applyExperimentReviews(r.card,reviews.filter(v=>v.document_id===r.card.documentId)));
 const result=researchLiteratureSources(cards,question,selectedIds);
 return {...result,sources:result.sources.map(s=>({...s,url:s.url.replace('/PROJECT/',`/${encodeURIComponent(projectId)}/`)}))};
}
