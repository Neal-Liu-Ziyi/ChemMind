import {randomUUID} from 'node:crypto';
import {query,withTransaction} from '../repositories/database.mjs';
import {getProjectKnowledgeCards} from '../repositories/literature-card-repository.mjs';
import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {currentReviewedSemanticRoles} from './semantic-role-service.mjs';
import {roleEntryCandidates,createRoleEntryBinding,roleEntryBindingCurrent} from './semantic-role-entry-policy.mjs';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {scanForSensitiveData} from '@auto-r/agent';

async function state(projectId,documentId,draftId,roleId,client={query}){
 const draft=(await client.query('SELECT output FROM literature_role_drafts WHERE project_id=$1 AND document_id=$2 AND id=$3',[projectId,documentId,draftId])).rows[0];
 if(!draft?.output?.drafts?.some(r=>r.id===roleId))throw new Error('角色草稿不属于当前文献。');
 const role=(await currentReviewedSemanticRoles(projectId,[documentId],{client})).find(r=>r.draftId===draftId&&r.id===roleId);
 const library=role?await getProjectKnowledgeCards(projectId,[documentId]):{cards:[]};
 const rows=role?await currentProjectChunks(projectId,{documentIds:[documentId]},client):[];
 const context={role,card:library.cards[0],rows},all=roleEntryCandidates(context);
 const history=(await client.query('SELECT id,version,binding,reason,created_at FROM literature_role_entry_reviews WHERE project_id=$1 AND draft_id=$2 AND role_id=$3 ORDER BY version DESC LIMIT 20',[projectId,draftId,roleId])).rows;
 const latest=history[0]||null;
 return {context,candidates:all.slice(0,200),omitted:Math.max(0,all.length-200),roleReviewId:role?.review.id||null,canAssign:!!role,latest:latest?{...latest,current:!!latest.binding&&roleEntryBindingCurrent(latest.binding,context)}:null,history};
}
export async function getRoleEntryState(projectId,documentId,draftId,roleId){
 const {context,...result}=await state(projectId,documentId,draftId,roleId);return result;
}
export async function attachCurrentRoleEntryBindings(projectId,roles,cards,rows,client={query}){
 if(!roles.length)return roles;
 const latest=(await client.query('SELECT DISTINCT ON (draft_id,role_id) id,draft_id,role_id,version,binding FROM literature_role_entry_reviews WHERE project_id=$1 AND draft_id=ANY($2::text[]) ORDER BY draft_id,role_id,version DESC',[projectId,[...new Set(roles.map(r=>r.draftId))]])).rows;
 return roles.map(role=>{
  const review=latest.find(r=>r.draft_id===role.draftId&&r.role_id===role.id),card=cards.find(c=>c.documentId===role.evidence.documentId);
  return review?.binding&&roleEntryBindingCurrent(review.binding,{role,card,rows})?{...role,entryAssociation:{reviewId:review.id,reviewVersion:review.version,binding:review.binding}}:role;
 });
}
export async function saveRoleEntryAssociation(projectId,documentId,draftId,roleId,payload){
 if(!payload||Object.keys(payload).some(k=>!['requestId','expectedVersion','expectedRoleReviewId','entryId','expectedEntryHash','confirmed','reason'].includes(k))||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||!Number.isInteger(payload.expectedVersion)||payload.expectedVersion<0||payload.confirmed!==true||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>2000||!scanForSensitiveData(payload).safe||payload.entryId!==null&&typeof payload.entryId!=='string')throw new Error('请核对所选条目，填写理由并明确确认。');
 const requestHash=scientificGraphHash({documentId,draftId,roleId,payload});
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`literature-review:${projectId}`]);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`semantic-role:${projectId}`]);
  if(!(await client.query("SELECT d.id FROM projects p JOIN research_programs g ON g.id=p.program_id JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id WHERE p.id=$1 AND d.id=$2 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND d.lifecycle_status='active' FOR SHARE OF p,g,l,d",[projectId,documentId])).rowCount)throw new Error('当前项目或文献不可编辑。');
  const prior=(await client.query('SELECT * FROM literature_role_entry_reviews WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];
  if(prior){if(prior.request_hash!==requestHash)throw new Error('同一关联请求不能更改内容。');return prior;}
  const current=await state(projectId,documentId,draftId,roleId,client);
  if((current.latest?.version||0)!==payload.expectedVersion)throw new Error('关联已有新版本，请刷新后重新核对。');
  let binding=null;
  if(payload.entryId!==null){
   if(current.roleReviewId!==payload.expectedRoleReviewId)throw new Error('用途审阅已变化，请刷新后重新核对。');
   binding=createRoleEntryBinding({...current.context,entryId:payload.entryId,expectedEntryHash:payload.expectedEntryHash,confirmed:payload.confirmed});
  }
  return (await client.query('INSERT INTO literature_role_entry_reviews(id,project_id,draft_id,role_id,version,binding,reason,researcher_confirmed,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$9) RETURNING *',[`LRER-${randomUUID()}`,projectId,draftId,roleId,payload.expectedVersion+1,binding,payload.reason.trim(),payload.requestId,requestHash])).rows[0];
 });
}
