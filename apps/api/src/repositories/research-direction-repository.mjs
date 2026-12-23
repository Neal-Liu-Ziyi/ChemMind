import crypto from 'node:crypto';
import {encodeMolecule} from '@auto-r/chemistry';
import {query,withTransaction} from './database.mjs';
import {enqueueChatJobWithClient} from './research-chat-repository.mjs';
import {digest} from '../services/substrate-exploration-policy.mjs';
import {DIRECTION_VERSION,directionContinuation} from '../services/research-direction-policy.mjs';
import {initializeBranchIntake} from './project-intake-repository.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
import {markSchemeFeedbackAvailability} from './scheme-feedback-repository.mjs';
import {automationHash,automationSettings,briefValues} from '../services/research-automation-policy.mjs';
import {markSubstrateEvidenceAvailability} from '../services/substrate-evidence-service.mjs';

const lost=()=>Object.assign(new Error('项目资料已更新，本轮研究方向不再适用。'),{code:'DIRECTION_SOURCE_CHANGED'});
const bounded=(value,n=1400)=>String(value||'').slice(0,n);
async function project(client,projectId){
 const row=(await client.query('SELECT p.*,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
 if(!row)throw new Error('Project not found');
 return row;
}
export async function loadDirectionSnapshot(projectId,client={query}){
 const p=await project(client,projectId);
 const reads=[
  ()=>client.query("SELECT id,revision,steps,settings FROM research_automation_runs WHERE project_id=$1 AND status='completed' ORDER BY created_at DESC LIMIT 1",[projectId]),
  ()=>client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[projectId]),
  ()=>client.query('SELECT objective,scope,exclusions,safety_boundaries,resource_limits,budget_notes,current_version FROM research_briefs WHERE project_id=$1',[projectId]),
  ()=>client.query('SELECT memory_id,version,status,category,evidence_type,content FROM (SELECT DISTINCT ON(memory_id) * FROM research_project_memory_versions WHERE project_id=$1 ORDER BY memory_id,version DESC) m ORDER BY memory_id',[projectId]),
  ()=>client.query(`SELECT d.id,d.title,d.sha256,d.status,s.id AS set_id,k.card_hash,pages.page_hash,pages.has_text FROM project_literature_links l JOIN literature_documents d ON d.id=l.document_id
   LEFT JOIN LATERAL(SELECT c.id FROM literature_chunk_sets c JOIN literature_extractions e ON e.id=c.extraction_id WHERE e.document_id=d.id AND e.source_sha256=d.sha256 AND e.state='completed' ORDER BY c.created_at DESC,c.id DESC LIMIT 1) s ON TRUE
   LEFT JOIN LATERAL(SELECT md5(card::text) AS card_hash FROM literature_knowledge_cards WHERE chunk_set_id=s.id ORDER BY created_at DESC LIMIT 1) k ON TRUE
   LEFT JOIN LATERAL(SELECT md5(string_agg(md5(COALESCE(NULLIF(p.text_content,''),o.text_content,'')),',' ORDER BY p.page_number)) AS page_hash,bool_or(length(trim(COALESCE(NULLIF(p.text_content,''),o.text_content,'')))>0) AS has_text FROM literature_pages p LEFT JOIN active_literature_ocr_pages o ON o.document_id=p.document_id AND o.page_number=p.page_number WHERE p.document_id=d.id) pages ON TRUE
   WHERE l.project_id=$1 AND d.lifecycle_status='active' ORDER BY d.id`,[projectId]),
  ()=>client.query('SELECT id,evidence_id,current_version,summary,hypothesis_outcome,provenance FROM current_experiment_results WHERE project_id=$1 AND researcher_confirmed ORDER BY recorded_at DESC,id LIMIT 12',[projectId]),
  ()=>client.query("SELECT id,current_version,statement,status FROM hypotheses WHERE project_id=$1 AND status<>'retired' ORDER BY updated_at DESC,id LIMIT 12",[projectId]),
  ()=>client.query('SELECT id,version,contract,status FROM substrate_explorations WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId]),
  ()=>client.query("SELECT id,version,status,result FROM research_schemes WHERE project_id=$1 AND status='completed' ORDER BY version DESC LIMIT 1",[projectId]),
  ()=>client.query("SELECT id,session_id,language,result->'paperScope' AS paper_scope,result->>'answer' AS answer FROM research_chat_jobs WHERE project_id=$1 AND state='completed' AND (result->>'kind' IN ('research','research-proposal','research-decision') OR result->'paperScope' IS NOT NULL) ORDER BY sequence DESC LIMIT 3",[projectId]),
 ];
 // Pool reads can run independently; a transaction has one connection.
 const rows=[];
 if(client.query===query)rows.push(...await Promise.all(reads.map(read=>read())));
 else for(const read of reads)rows.push(await read());
 const [automations,intake,brief,memories,documents,results,hypotheses,exploration,scheme,chat]=rows;
 const automation=automations.rows[0]||null;
 const fields=intake.rows[0]?.fields||{},formal=brief.rows[0],contract=exploration.rows[0]?.contract||(automation?{goal:fields.objective?.value,fixedComponents:automation.steps['reaction-types']?.fixedComponents||[],variableComponent:automation.steps['reaction-types']?.variableComponent,excludedElements:(automation.steps['reaction-types']?.excludedElements||[]).filter(v=>/^([A-Z][a-z]?)$/.test(v)),language:automation.settings.language}:null);
 const paperScope=chat.rows.find(j=>j.paper_scope)?.paper_scope;
 let docs=documents.rows;
 if(Array.isArray(contract?.documentIds))docs=docs.filter(d=>contract.documentIds.includes(d.id));
 if(paperScope?.mode==='selected'&&Array.isArray(paperScope.documentIds))docs=docs.filter(d=>paperScope.documentIds.includes(d.id));
 if(paperScope?.mode==='unresolved')docs=[];
 if(paperScope?.excludeDocumentIds?.length)docs=docs.filter(d=>!paperScope.excludeDocumentIds.includes(d.id));
 const plan=scheme.rows[0],goal=bounded(fields.question?.value||formal?.objective||contract?.goal||p.objective,1800);
 const lineage=await currentRecordSources(client,projectId,results.rows.map(r=>r.evidence_id).filter(Boolean));
 if(plan)await markSchemeFeedbackAvailability(projectId,plan.result);
 const input={automation:automation?{id:automation.id,revision:automation.revision,settings:automation.settings,summaries:Object.fromEntries(Object.entries(automation.steps).map(([k,v])=>[k,{summary:v.summary,adoptedCondition:v.adoptedCondition,candidates:(v.candidates||[]).map(c=>({id:c.id,name:c.name,smiles:c.canonicalSmiles,disposition:c.disposition,rationale:c.rationale})).slice(0,30)}])),sources:[...new Map(Object.values(automation.steps).flatMap(s=>s.sources||[]).map(s=>[s.key||s.url||s.title,s])).values()].slice(0,30)}:null,version:DIRECTION_VERSION,project:{id:p.id,name:p.name},goal,
  brief:fields,formalBrief:formal||null,
  constraints:memories.rows.filter(m=>m.status==='active'&&['constraint','goal','decision'].includes(m.category)),
  projectConstraints:{constraints:p.constraints,safety:p.safety_constraints,stop:p.stop_conditions,budget:p.budget_notes},
  documents:docs,contract,exploration:exploration.rows[0]||null,
  results:results.rows.filter(r=>lineage.checks.some(c=>c.id===r.evidence_id&&c.sourceAvailable)).map(r=>({id:r.id,version:r.current_version,summary:bounded(r.summary,2000),outcome:r.hypothesis_outcome,provenanceHash:digest([r.provenance,lineage.checks.find(c=>c.id===r.evidence_id)?.sourceFingerprint])})),
  hypotheses:hypotheses.rows,
  scheme:plan?{id:plan.id,version:plan.version,summary:bounded(plan.result.summary),hypotheses:(plan.result.hypotheses||[]).slice(0,6).map(h=>({statement:h.statement,decision:h.decision,reason:h.reason})),feedback:(plan.result.feedback||[]).filter(f=>f.sourceState?.available).slice(-6).map(f=>({id:f.id,revision:f.revision,input:f.input,assessment:f.assessment}))}:null,
  research:chat.rows.map(j=>({id:j.id,summary:bounded(j.answer,1800)})),
  sourceScope:'project',documentIds:docs.map(d=>d.id),language:automation?.settings?.language||(chat.rows[0]?.language==='en'?'en':'zh'),sessionId:chat.rows[0]?.session_id||null,
 };
 const active=p.status==='active'&&p.program_status==='active'&&p.mode!=='public-sandbox';
 return {input,hash:digest(input),active,ready:active&&!!goal&&(docs.some(d=>['ready','ocr-required'].includes(d.status)&&(d.set_id||d.has_text))||input.results.length>0||input.automation?.sources.length>0)};
}

export async function claimDirectionReview(){
 return withTransaction(async client=>{
  const row=(await client.query(`SELECT q.* FROM research_direction_queue q JOIN projects p ON p.id=q.project_id JOIN research_programs g ON g.id=p.program_id
   WHERE q.pending AND q.due_at<=NOW() AND (q.lease_until IS NULL OR q.lease_until<NOW()) AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
   AND NOT EXISTS(SELECT 1 FROM research_chat_jobs j WHERE j.project_id=p.id AND j.state IN ('queued','running'))
   AND NOT EXISTS(SELECT 1 FROM research_schemes s WHERE s.project_id=p.id AND s.status IN ('queued','running'))
   AND NOT EXISTS(SELECT 1 FROM research_cycles c WHERE c.project_id=p.id AND c.state IN ('active','stopping'))
   AND NOT EXISTS(SELECT 1 FROM research_automation_runs a WHERE a.project_id=p.id AND a.status IN ('queued','running','awaiting-input','awaiting-results','paused'))
   AND NOT EXISTS(SELECT 1 FROM substrate_explorations e WHERE e.project_id=p.id AND e.status='active')
   ORDER BY q.due_at FOR UPDATE OF q SKIP LOCKED LIMIT 1`)).rows[0];
  if(!row)return null;
  const token=crypto.randomUUID();
  await client.query("UPDATE research_direction_queue SET lease_token=$2,lease_until=NOW()+INTERVAL '2 minutes' WHERE project_id=$1",[row.project_id,token]);
  return {projectId:row.project_id,revision:row.revision,reason:row.reason,leaseToken:token,lastHash:row.last_hash};
 });
}
async function lease(client,task){
 const row=(await client.query(`SELECT q.* FROM research_direction_queue q JOIN projects p ON p.id=q.project_id JOIN research_programs g ON g.id=p.program_id
  WHERE q.project_id=$1 AND q.lease_token=$2 AND q.lease_until>NOW() AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF q`,[task.projectId,task.leaseToken])).rows[0];
 if(!row)throw lost();return row;
}
export async function heartbeatDirection(task){
 return withTransaction(async client=>{try{await lease(client,task);}catch{return false;}await client.query("UPDATE research_direction_queue SET lease_until=NOW()+INTERVAL '2 minutes' WHERE project_id=$1",[task.projectId]);return true;});
}
export async function openDirectionRun(task,snapshot){
 return withTransaction(async client=>{
  const q=await lease(client,task);
  const row=(await client.query('SELECT * FROM research_direction_runs WHERE project_id=$1 AND input_hash=$2',[task.projectId,snapshot.hash])).rows[0];
  if(row&&(row.state==='completed'||row.state==='failed'&&(!q.failures||q.failures>2||row.used_calls>=4)))return null;
  if(!row)await client.query('UPDATE research_direction_queue SET failures=0 WHERE project_id=$1',[task.projectId]);
  const run=row?(await client.query("UPDATE research_direction_runs SET state='running',updated_at=NOW() WHERE id=$1 RETURNING *",[row.id])).rows[0]:(await client.query("INSERT INTO research_direction_runs(id,project_id,input_hash,input,reason,state) VALUES($1,$2,$3,$4,$5,'running') RETURNING *",[`DIR-${crypto.randomUUID()}`,task.projectId,snapshot.hash,snapshot.input,task.reason])).rows[0];
  return {...task,id:run.id,inputHash:run.input_hash,input:run.input,checkpoint:run.checkpoint};
 });
}
export async function saveDirectionCheckpoint(task,checkpoint,{reserve=false}={}){
 return withTransaction(async client=>{
  await lease(client,task);
  const row=(await client.query('SELECT used_calls FROM research_direction_runs WHERE id=$1 AND project_id=$2 FOR UPDATE',[task.id,task.projectId])).rows[0];
  if(!row||reserve&&row.used_calls>=4)throw Object.assign(new Error('本轮自动分析已达到调用额度，保留已有结果。'),{code:'DIRECTION_BUDGET'});
  await client.query('UPDATE research_direction_runs SET checkpoint=$2,used_calls=used_calls+$3,updated_at=NOW() WHERE id=$1',[task.id,checkpoint,reserve?1:0]);
 });
}
export async function previousDirections(projectId){
 return (await query("SELECT result,decisions FROM research_direction_runs WHERE project_id=$1 AND state='completed' ORDER BY created_at DESC LIMIT 10",[projectId])).rows.flatMap(r=>(r.result.branches||[]).map(b=>({...b,decision:r.decisions[b.id]?.action||'proposed'})));
}
export async function finishDirectionReview(task,snapshot,result=null,error=null){
 return withTransaction(async client=>{
  const q=await lease(client,task),current=await loadDirectionSnapshot(task.projectId,client);
  const changed=!current.active||current.hash!==snapshot.hash;
  const retry=!!task.id&&!!error&&!changed&&q.failures<2&&!['DIRECTION_BUDGET','DIRECTION_CONTEXT_LIMIT','DIRECTION_SENSITIVE_CONTEXT','DIRECTION_SOURCE_CHANGED','PAPER_SOURCE_CHANGED'].includes(error.code);
  if(task.id)await client.query('UPDATE research_direction_runs SET state=$2,result=$3,error=$4,updated_at=NOW() WHERE id=$1',[task.id,changed?'superseded':error?'failed':'completed',result||{},error?.code||error?.message?.slice(0,400)||null]);
  await client.query(`UPDATE research_direction_queue SET pending=$2,lease_token=NULL,lease_until=NULL,last_hash=$3,last_scanned_at=CASE WHEN $4 THEN NOW() ELSE last_scanned_at END,
   due_at=CASE WHEN $6 THEN NOW()+INTERVAL '2 minutes' WHEN $2 THEN GREATEST(NOW()+INTERVAL '30 seconds',last_scanned_at+INTERVAL '15 minutes') ELSE due_at END,error=$5,failures=$7 WHERE project_id=$1`,[task.projectId,changed||retry||q.revision!==task.revision,changed||retry?q.last_hash:snapshot.hash,!!task.id,error?.code||null,retry,changed||!error?0:q.failures+1]);
  return !changed;
 });
}
export async function requestDirectionReview(projectId){
 const p=await project({query},projectId);
 if(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox')throw new Error('This project is not available for research direction review.');
 await query(`INSERT INTO research_direction_queue(project_id,pending,reason,due_at)
 VALUES($1,TRUE,'researcher-requested',NOW()) ON CONFLICT(project_id) DO UPDATE
 SET pending=TRUE,revision=research_direction_queue.revision+1,reason=EXCLUDED.reason,due_at=NOW(),updated_at=NOW()`,[projectId]);
 return {pending:true};
}
export async function directionStatus(projectId){
 await project({query},projectId);
 const q=(await query('SELECT pending,error FROM research_direction_queue WHERE project_id=$1',[projectId])).rows[0];
 const rows=(await query("SELECT id,input_hash,result,decisions,created_at FROM research_direction_runs WHERE project_id=$1 AND state='completed' AND (decisions<>'{}'::jsonb OR id=(SELECT id FROM research_direction_runs WHERE project_id=$1 AND state='completed' ORDER BY created_at DESC LIMIT 1)) ORDER BY created_at DESC LIMIT 100",[projectId])).rows;
 const snapshot=rows.length?await loadDirectionSnapshot(projectId):null;
 const origin=(await query('SELECT o.parent_project_id AS "projectId",p.name,o.proposal->>\'title\' AS title FROM research_direction_origins o JOIN projects p ON p.id=o.parent_project_id WHERE o.project_id=$1',[projectId])).rows[0]||null;
 const runs=[];
 for(const row of rows){
  let current=snapshot?.active&&row.input_hash===snapshot.hash;
  if(current){await markSubstrateEvidenceAvailability(projectId,row.result.branches);current=!row.result.branches.some(b=>b.evidence.some(e=>e.source.available===false));}
  runs.push({id:row.id,current:!!current,createdAt:row.created_at,result:row.result,decisions:row.decisions});
 }
 // Quiet when there is no useful new direction. Historical proposals are never
 // silently represented as current or forwarded after their sources changed.
 return {automatic:true,pending:!!q?.pending,origin,runs};
}
export async function decideDirection(projectId,runId,{branchId,action}={}){
 if(!['saved','deferred','continued'].includes(action)||typeof branchId!=='string')throw new Error('请选择有效的研究分支操作。');
 return withTransaction(async client=>{
  // Match chat-enqueue lock ordering and keep decision + new task atomic.
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
  const row=(await client.query("SELECT * FROM research_direction_runs WHERE id=$1 AND project_id=$2 AND state='completed' FOR UPDATE",[runId,projectId])).rows[0];
  const branch=row?.result.branches?.find(b=>b.id===branchId);if(!branch)throw new Error('研究分支不属于当前项目。');
  const old=row.decisions[branchId];
  if(old?.action==='continued')return old;
  const snapshot=await loadDirectionSnapshot(projectId,client);
  if(!snapshot.active||snapshot.hash!==row.input_hash)throw lost();
  let job=null;
  let childProjectId=null;
  if(action==='continued'){
   if(branch.recommendation==='defer'||!branch.evidence.length)throw new Error('此分支尚不具备继续依据。');
   await markSubstrateEvidenceAvailability(projectId,[branch]);
   if(branch.evidence.some(e=>e.source.available===false))throw lost();
   if(row.input.automation){
    const scope=branch.proposedScope;
    if(!scope||!scope.variableComponent||!scope.fixedComponents?.length||scope.fixedComponents.length>=scope.componentCount)throw new Error('The proposed branch needs a valid component count and fixed molecular structures before continuing.');
    for(const smiles of scope.fixedComponents){const encoded=await encodeMolecule(smiles);if(encoded.status!=='validated'||/[*>|]/.test(smiles))throw new Error('A fixed molecular structure in this branch is unresolved. Review the proposed scope before continuing.');}
   }
   const parent=(await client.query('SELECT * FROM projects WHERE id=$1 FOR SHARE',[projectId])).rows[0];
   childProjectId=`PRJ-${crypto.randomUUID()}`;
   await client.query(`INSERT INTO projects(id,program_id,name,subtitle,mode,privacy,objective,constraints,safety_constraints,stop_conditions,budget_notes)
    VALUES($1,$2,$3,$4,'private-research',$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10)`,[childProjectId,parent.program_id,`${parent.name} · ${branch.title}`.slice(0,200),row.input.language==='en'?`Research branch from ${parent.name}`:`源自 ${parent.name} 的研究分支`,parent.privacy,branch.hypothesis,JSON.stringify(parent.constraints),JSON.stringify(parent.safety_constraints),JSON.stringify(parent.stop_conditions),parent.budget_notes]);
   await client.query("INSERT INTO research_workspaces(project_id,meta) VALUES($1,$2)",[childProjectId,{schemaVersion:'0.5.0',fixture:false,originProjectId:projectId}]);
   await client.query("INSERT INTO project_relations(id,program_id,left_project_id,right_project_id,relation_kind) VALUES($1,$2,$3,$4,'parent-child')",[`REL-${crypto.randomUUID()}`,parent.program_id,projectId,childProjectId]);
   await client.query('INSERT INTO research_direction_origins(project_id,parent_project_id,run_id,branch_id,proposal) VALUES($1,$2,$3,$4,$5)',[childProjectId,projectId,runId,branchId,branch]);
   // Reuse document identities, PDFs, parsed chunks and indexes within the same
   // Program. Keep the inherited analysis scope; never copy measured results.
   await client.query(`INSERT INTO project_literature_links(program_id,project_id,document_id,linked_by,is_origin)
    SELECT program_id,$2,document_id,'research-direction',FALSE FROM project_literature_links WHERE project_id=$1 AND document_id=ANY($3::text[])`,[projectId,childProjectId,row.input.documentIds]);
   await initializeBranchIntake(client,childProjectId,{parent,fields:row.input.brief,contract:row.input.contract,memories:row.input.constraints,formalBrief:row.input.formalBrief,branch,runId,language:row.input.language});
   await client.query("INSERT INTO audit_events(id,project_id,type,title,detail,entity_type,entity_id,payload) VALUES($1,$2,'research-direction-adopted',$3,$4,'project',$2,$5)",[`AUD-${crypto.randomUUID()}`,childProjectId,branch.title,`Research branch from ${projectId}`,{parentProjectId:projectId,runId,branchId}]);
   if(row.input.automation){
    const saved=(await client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[childProjectId])).rows[0];
    const brief={projectId:childProjectId,version:saved.version,fields:saved.fields,canStart:true};
    const settings=automationSettings({...row.input.automation.settings,language:row.input.language,targetYield:null,requiredCandidates:[]});
    const automationId=`AUTO-${crypto.randomUUID()}`;
    await client.query('INSERT INTO research_automation_runs(id,project_id,request_key,input_hash,brief,settings) VALUES($1,$2,$3,$4,$5,$6)',[automationId,childProjectId,`direction:${runId}:${branchId}`,automationHash({brief:briefValues(brief),settings}),brief,settings]);
    await client.query("INSERT INTO research_automation_events(run_id,event,detail) VALUES($1,'started-from-direction',$2)",[automationId,{parentProjectId:projectId,parentAutomationId:row.input.automation.id,directionRunId:runId,branchId}]);
   }else{
    const message=directionContinuation(branch,row.input.language);
    const input={message,requestKey:`direction:${runId}:${branchId}`,attachmentIds:[],language:row.input.language,onlineAllowed:false,purpose:'research',sourceMode:'imported',sessionId:null,selectedSubstrateId:null};
    input.requestHash=digest(input);
    job=await enqueueChatJobWithClient(client,childProjectId,input);
   }
  }
  const decision={action,at:new Date().toISOString(),projectId:childProjectId,jobId:job?.id||null,sessionId:job?.sessionId||null};
  await client.query('UPDATE research_direction_runs SET decisions=jsonb_set(decisions,ARRAY[$2]::text[],$3::jsonb),updated_at=NOW() WHERE id=$1',[runId,branchId,JSON.stringify(decision)]);
  return decision;
 });
}
