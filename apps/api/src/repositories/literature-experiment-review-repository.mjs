import {query,withTransaction} from './database.mjs';
import {getProjectKnowledgeCards} from './literature-card-repository.mjs';
import {bindingHash,validateExperimentReview} from '../services/literature-experiment-policy.mjs';

export async function reviewLiteratureExperiment(projectId,documentId,input){
 const library=await getProjectKnowledgeCards(projectId,[documentId]);
 const card=library.cards.find(c=>c.documentId===documentId),entry=card?.observations?.experiments?.find(e=>e.id===input?.entryId);
 if(!entry)throw new Error('文献条目不可用，请刷新。');
 validateExperimentReview(input,entry);
 const requestHash=bindingHash(input);
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`literature-review:${projectId}`]);
  const current=(await client.query(`SELECT k.card FROM projects p JOIN research_programs g ON g.id=p.program_id
   JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id
   JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
   JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
   JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id
   WHERE p.id=$1 AND d.id=$2 AND s.id=$3 AND d.lifecycle_status='active' AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
   FOR SHARE OF p,g,d,k`,[projectId,documentId,input.setId])).rows[0]?.card;
  const original=current?.observations?.experiments?.find(e=>e.id===input.entryId);
  if(!original)throw new Error('文献来源已改变或无编辑权限，请刷新。');validateExperimentReview(input,original);
  const previous=(await client.query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND request_id=$2',[projectId,input.requestId])).rows[0];
  if(previous){if(previous.request_hash!==requestHash)throw new Error('重复请求的内容不一致。');return {version:previous.version,action:previous.action};}
  const latest=(await client.query('SELECT version,action FROM literature_experiment_reviews WHERE project_id=$1 AND chunk_set_id=$2 AND entry_id=$3 AND source_fingerprint=$4 ORDER BY version DESC LIMIT 1',[projectId,input.setId,input.entryId,input.sourceFingerprint])).rows[0];
  if((latest?.version||0)!==input.expectedVersion)throw new Error('该条目已更新，请刷新后再保存。');
  const stateRows=(await client.query('SELECT action FROM literature_experiment_reviews WHERE project_id=$1 AND chunk_set_id=$2 AND entry_id=$3 AND source_fingerprint=$4 ORDER BY version DESC',[projectId,input.setId,input.entryId,input.sourceFingerprint])).rows;
  const retracted=stateRows.find(r=>r.action!=='correct')?.action==='retract';
  if(input.action==='restore'&&!retracted||input.action==='retract'&&retracted||input.action==='correct'&&retracted)throw new Error('请先刷新条目状态；已撤回的条目需先恢复。');
  const payload=input.action==='correct'?{origin:input.origin,fieldRoles:input.fieldRoles}:{};
  await client.query('INSERT INTO literature_experiment_reviews(project_id,document_id,chunk_set_id,entry_id,source_fingerprint,version,action,payload,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[projectId,documentId,input.setId,input.entryId,input.sourceFingerprint,input.expectedVersion+1,input.action,payload,input.reason.trim(),input.requestId,requestHash]);
  return {version:input.expectedVersion+1,action:input.action};
 });
}
