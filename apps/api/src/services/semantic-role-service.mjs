import {randomUUID} from 'node:crypto';
import {query,withTransaction} from '../repositories/database.mjs';
import {currentProjectChunks} from '../repositories/chunk-dense-repository.mjs';
import {managedEvidenceDocument} from '../repositories/managed-evidence-source.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {semanticRoleContext,semanticRoleSchema,prepareSemanticRoleDrafts,SEMANTIC_ROLE_VERSION,semanticRoleChoices} from './semantic-role-drafts.mjs';
import {progressHash} from './research-progress-policy.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {sourcePages} from './evidence-context-policy.mjs';
import {classifyResearchChunk} from './literature-retrieval-policy.mjs';
const active=new Map();let stopping=false;
export function startSemanticRoleGenerations(){stopping=false;}
export async function stopSemanticRoleGenerations(){stopping=true;const tasks=[...active.values()];for(const task of tasks)task.controller.abort();await Promise.allSettled(tasks.map(task=>task.done));}
async function lockSource(client,projectId,documentId){if(!(await client.query("SELECT d.id FROM projects p JOIN research_programs g ON g.id=p.program_id JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id WHERE p.id=$1 AND d.id=$2 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND d.lifecycle_status='active' FOR SHARE OF p,g,l,d",[projectId,documentId])).rowCount)throw new Error('当前项目或文献不可编辑。');}
async function expire(projectId){await query("UPDATE literature_role_drafts SET state=CASE WHEN cancel_requested THEN 'cancelled' ELSE 'failed' END,error_message='生成中断或超时，用量可能未返回；请核对后重试。',finished_at=NOW() WHERE project_id=$1 AND state='running' AND created_at<NOW()-INTERVAL '3 minutes'",[projectId]);}
async function context(projectId,documentId,{signal}={}){
 signal?.throwIfAborted();const proof=await managedEvidenceDocument({query},projectId,documentId,new Map(),{signal}),rows=await currentProjectChunks(projectId,{documentIds:[documentId]});signal?.throwIfAborted();
 // The selected text comes from current source chunks, not mutable card caches.
 const eligible=rows.filter(r=>r.eligible&&r.retrieval_text&&r.retrieval_text.length<=30000&&['paragraph','list_item','table'].includes(r.kind)&&sourcePages(r).length&&classifyResearchChunk(r).role==='research'),sources=eligible.slice(0,100).map(r=>({id:r.id,documentId,setId:r.chunk_set_id,chunkId:r.id,text:r.retrieval_text,pages:sourcePages(r),segments:r.segments||[]}));
 let characters=0;const suggestedSourceIds=sources.filter(s=>/catalyst|solvent|substrate|reagent|standard|NMR|洗涤|溶剂|催化|内标/i.test(s.text)).filter(s=>{if(characters+s.text.length>20000)return false;characters+=s.text.length;return true;}).slice(0,6).map(s=>s.id);
 return {contextHash:progressHash({version:SEMANTIC_ROLE_VERSION,documentId,sha256:proof.sha256||null,sources}),sources,suggestedSourceIds,omitted:eligible.length-sources.length,canGenerate:proof.available&&sources.length>0,reason:!proof.available?'当前原文不可用或项目不可编辑；历史草稿仍保留。':!sources.length?'文献内容尚未准备好，可在文献页面查看解析状态。':null};
}
const view=row=>row?{id:row.id,state:row.state,cancelRequested:row.cancel_requested,inputHash:row.input_hash,sourceExcerpts:row.input.sources.map(({id,text,pages})=>({id,text,pages})),output:row.output,receipt:row.receipt,error:row.error_message,createdAt:row.created_at}:null;
export async function getSemanticRoleDraft(projectId,documentId,{draftId=null,signal}={}){
 signal?.throwIfAborted();await expire(projectId);const current=await context(projectId,documentId,{signal}),row=(await query('SELECT * FROM literature_role_drafts WHERE project_id=$1 AND document_id=$2 AND ($3::text IS NULL OR id=$3) ORDER BY created_at DESC,id DESC LIMIT 1',[projectId,documentId,draftId])).rows[0];
 if(draftId&&!row)throw new Error('草稿不属于当前文献。');
 const history=(await query('SELECT id,state,created_at FROM literature_role_drafts WHERE project_id=$1 AND document_id=$2 ORDER BY created_at DESC,id DESC LIMIT 10',[projectId,documentId])).rows,busy=(await query("SELECT id FROM literature_role_drafts WHERE project_id=$1 AND state='running'",[projectId])).rowCount>0;
 const reviews=row?(await query('SELECT id,role_id,version,decision,classification,reason,created_at FROM literature_role_reviews WHERE project_id=$1 AND draft_id=$2 ORDER BY role_id,version DESC',[projectId,row.id])).rows:[];
 const sourceCurrent=!!row&&current.canGenerate&&row.input.contextHash===current.contextHash;
 const reviewedRoles=sourceCurrent&&row.state==='completed'?(row.output?.drafts||[]).flatMap(role=>{const review=reviews.find(r=>r.role_id===role.id);if(review?.decision!=='accepted')return [];const {role:statedRole,...classification}=review.classification;return [{...role,...classification,statedRole,reviewStatus:'reviewed-source-interpretation',review:{id:review.id,version:review.version,reason:review.reason}}];}):[];
 return {...current,busy,history,draft:row?{...view(row),current:sourceCurrent,reviews,reviewedRoles}:null,classificationOptions:semanticRoleChoices};
}
export async function currentReviewedSemanticRoles(projectId,documentIds,{client={query},signal}={}){
 if(!Array.isArray(documentIds)||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))throw new Error('Invalid role source scope');
 if(!documentIds.length)return [];
 const rows=(await client.query(`SELECT d.*,row_to_json(r) AS review FROM literature_role_drafts d
 JOIN (SELECT DISTINCT ON (draft_id,role_id) * FROM literature_role_reviews WHERE project_id=$1 ORDER BY draft_id,role_id,version DESC) r ON r.draft_id=d.id
 WHERE d.project_id=$1 AND d.document_id=ANY($2::text[]) AND d.state='completed' AND r.decision='accepted'
 ORDER BY d.document_id,d.id,r.role_id LIMIT 2001`,[projectId,documentIds])).rows;
 if(rows.length>2000)throw new Error('Reviewed role graph scope exceeds its limit');
 const contexts=new Map(),claims=[];
 for(const row of rows){
  signal?.throwIfAborted();
  if(!contexts.has(row.document_id))contexts.set(row.document_id,await context(projectId,row.document_id,{signal}));
  const current=contexts.get(row.document_id),role=row.output?.drafts?.find(r=>r.id===row.review.role_id);
  // JSONB reorders keys; retain the original immutable input receipt rather
  // than comparing its insertion-order hash with a round-tripped object.
  if(!role||!current.canGenerate||current.contextHash!==row.input.contextHash)continue;
  const {role:statedRole,...classification}=row.review.classification;
  claims.push({...role,...classification,statedRole,draftId:row.id,inputHash:row.input_hash,reviewStatus:'reviewed-source-interpretation',review:{id:row.review.id,version:row.review.version,reason:row.review.reason}});
 }
 return claims;
}
export async function generateSemanticRoleDraft(projectId,documentId,payload,deps={}){
 if(stopping)throw new Error('服务正在停止，请稍后重试。');
 if(!payload||Object.keys(payload).some(k=>!['requestId','contextHash','sourceIds'].includes(k))||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||typeof payload.contextHash!=='string'||!Array.isArray(payload.sourceIds)||!payload.sourceIds.length||payload.sourceIds.length>12||new Set(payload.sourceIds).size!==payload.sourceIds.length)throw new Error('请选择 1–12 个原文片段。');
 const load=deps.context||context,current=await load(projectId,documentId);if(!current.canGenerate||current.contextHash!==payload.contextHash)throw new Error(current.reason||'原文已变化，请刷新后重新选择。');
 const sources=payload.sourceIds.map(id=>current.sources.find(s=>s.id===id));if(sources.some(s=>!s))throw new Error('所选片段不属于当前文献版本。');
 const modelContext=semanticRoleContext(sources);if(!scanForSensitiveData(modelContext).safe)throw new Error('所选原文包含敏感内容，无法发送给模型。');
 const input={contextHash:current.contextHash,sources,context:modelContext,outputSchema:semanticRoleSchema},inputHash=progressHash(input),requestHash=progressHash({documentId,payload});await expire(projectId);
 const created=await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`semantic-role:${projectId}`]);
  await lockSource(client,projectId,documentId);
  const old=(await client.query('SELECT * FROM literature_role_drafts WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(old){if(old.request_hash!==requestHash||old.document_id!==documentId)throw new Error('同一请求不能更改文献或输入。');return {row:old,reused:true};}
  if((await client.query("SELECT id FROM literature_role_drafts WHERE project_id=$1 AND state='running'",[projectId])).rowCount)throw new Error('本项目已有角色草稿正在生成。');
  const row=(await client.query("INSERT INTO literature_role_drafts(id,project_id,document_id,request_id,request_hash,input_hash,input,state) VALUES($1,$2,$3,$4,$5,$6,$7,'running') RETURNING *",[`LRD-${randomUUID()}`,projectId,documentId,payload.requestId,requestHash,inputHash,input])).rows[0];return {row,reused:false};
 });if(created.reused)return view(created.row);
 const id=created.row.id,controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000),...(deps.signal?[deps.signal]:[])]);let finish,modelOutput=null,receipt={usage:null,modelExecutionMayHaveStarted:false};const done=new Promise(resolve=>{finish=resolve;});active.set(id,{controller,done});
 try{
  if(stopping)controller.abort();signal.throwIfAborted();receipt={usage:null,modelExecutionMayHaveStarted:true};await query("UPDATE literature_role_drafts SET receipt=$2 WHERE id=$1 AND state='running'",[id,receipt]);
  const generated=await(deps.generate||generateWithConversationSupervisorModel)({projectId,operation:'research-chat',context:modelContext,outputSchema:semanticRoleSchema,maxOutputTokens:8000,maxTotalTokens:Math.min(24000,tokenSize(modelContext)+13000),reasoningEffort:'low',signal,metadata:{semanticRoleDraftId:id,inputHash}});
  receipt={usage:generated.usage||null,model:generated.modelRef||null,providerProfileId:generated.providerProfileId||null,providerProfileVersion:generated.providerProfileVersion||null,providerProfileHash:generated.providerProfileHash||null,requestHash:generated.requestHash||null,responseHash:generated.responseHash||null,modelExecutionMayHaveStarted:true};signal.throwIfAborted();if(!scanForSensitiveData(generated.output).safe)throw new Error('模型输出包含敏感内容，已停止保存草稿。');modelOutput=generated.output;receipt.outputHash=progressHash(modelOutput);const output=prepareSemanticRoleDrafts(sources,modelOutput),latest=await load(projectId,documentId,{signal});
  const state=latest.canGenerate&&latest.contextHash===current.contextHash?'completed':'stale';await query("UPDATE literature_role_drafts SET state=CASE WHEN cancel_requested THEN 'cancelled' ELSE $2 END,output=$3,receipt=$4,error_message=$5,model_output=$6,finished_at=NOW() WHERE id=$1 AND state='running'",[id,state,output,receipt,state==='stale'?'生成期间来源已变化；请重新选择原文生成。':null,modelOutput]);
 }catch(error){
  receipt={...receipt,...(error.details?.usage?{usage:error.details.usage}:{}),...(!receipt.usage&&typeof error.details?.modelExecutionStarted==='boolean'?{modelExecutionMayHaveStarted:error.details.modelExecutionStarted}:{}),errorCode:error.code||null};
  const message=signal.aborted?'生成已停止或超时；请核对用量后重试。':['MODEL_ADAPTER_DISABLED','CONVERSATION_SUPERVISOR_PROVIDER_UNAVAILABLE','CONVERSATION_SUPERVISOR_ADAPTER_UNAVAILABLE'].includes(error.code)?'模型尚未配置或不可用，请先检查模型设置。':String(error.code||error.message||'生成失败').slice(0,300);
  await query("UPDATE literature_role_drafts SET state=CASE WHEN cancel_requested THEN 'cancelled' ELSE 'failed' END,receipt=$2,error_message=$3,model_output=$4,finished_at=NOW() WHERE id=$1 AND state='running'",[id,receipt,message,modelOutput]);
 }
 finally{active.delete(id);finish();}
 return view((await query('SELECT * FROM literature_role_drafts WHERE project_id=$1 AND id=$2',[projectId,id])).rows[0]);
}
export async function cancelSemanticRoleDraft(projectId,documentId,id){
 await query("UPDATE literature_role_drafts SET cancel_requested=TRUE WHERE project_id=$1 AND document_id=$2 AND id=$3 AND state='running'",[projectId,documentId,id]);
 const row=(await query('SELECT * FROM literature_role_drafts WHERE project_id=$1 AND document_id=$2 AND id=$3',[projectId,documentId,id])).rows[0];if(!row)throw new Error('角色草稿不属于当前文献。');active.get(id)?.controller.abort();return view(row);
}
export async function reviewSemanticRoleDraft(projectId,documentId,draftId,roleId,payload,deps={}){
 if(!payload||Object.keys(payload).some(k=>!['requestId','expectedVersion','inputHash','decision','classification','reason','researcherConfirmed'].includes(k))||payload.researcherConfirmed!==true||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||!Number.isInteger(payload.expectedVersion)||payload.expectedVersion<0||!['accepted','rejected'].includes(payload.decision)||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>2000||!scanForSensitiveData(payload).safe)throw new Error('请填写审阅理由并确认已核对原文。');
 const classification=payload.classification;if(!classification||Object.keys(classification).length!==Object.keys(semanticRoleChoices).length||Object.entries(semanticRoleChoices).some(([k,values])=>!values.includes(classification[k])))throw new Error('角色分类无效。');
 const requestHash=progressHash({documentId,draftId,roleId,payload});
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`semantic-role:${projectId}`]);
  await lockSource(client,projectId,documentId);
  const prior=(await client.query('SELECT * FROM literature_role_reviews WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(prior){if(prior.request_hash!==requestHash)throw new Error('同一审阅请求不能更改内容。');return prior;}
  const row=(await client.query('SELECT * FROM literature_role_drafts WHERE project_id=$1 AND document_id=$2 AND id=$3',[projectId,documentId,draftId])).rows[0],role=row?.output?.drafts?.find(r=>r.id===roleId);if(!role||row.state!=='completed'||row.input_hash!==payload.inputHash)throw new Error('草稿不可审阅或版本已变化。');
  const current=await(deps.context||context)(projectId,documentId);if(!current.canGenerate||current.contextHash!==row.input.contextHash)throw new Error('来源已变化，旧审阅仅保留历史。');
  const version=(await client.query('SELECT COALESCE(MAX(version),0)::int AS version FROM literature_role_reviews WHERE draft_id=$1 AND role_id=$2',[draftId,roleId])).rows[0].version;if(version!==payload.expectedVersion)throw new Error('审阅已有新版本，请刷新后核对。');
  return (await client.query('INSERT INTO literature_role_reviews(id,project_id,draft_id,role_id,version,decision,classification,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[`LRREV-${randomUUID()}`,projectId,draftId,roleId,version+1,payload.decision,classification,payload.reason.trim(),payload.requestId,requestHash])).rows[0];
 });
}
