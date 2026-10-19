import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
import { applyChatMemoryUpdates,verifyProgramChatExperiences,verifyProjectMemoryConstraints,getProtectedProjectMemory } from './research-project-memory-repository.mjs';
import {isProtectedProjectMemory} from './research-memory-policy.mjs';
import { applyProjectIntakeResult,ensureProjectIntake } from './project-intake-repository.mjs';
import {appendActivity} from './research-activity-repository.mjs';
import {DEFAULT_CHAT_BUDGET,AUTOMATIC_CHAT_BUDGET,validateChatBudget,renewableChatBudget} from '../services/chat-budget-policy.mjs';
import {publicResearchSummary} from '../services/project-research-state.mjs';
import {verifyCurrentProjectResultSources,selectProjectResultSources,projectResultGraphSelection} from '../services/project-result-sources.mjs';
import {assertCurrentHybridSources} from '../services/hybrid-chunk-service.mjs';
import {currentProjectChunks} from './chunk-dense-repository.mjs';
import {sourceReadingChatSources} from '../services/research-source-action.mjs';
import {verifyCurrentComputationSources} from './research-progress-repository.mjs';
import {verifyProjectStructureSources} from '../services/project-structure-search.mjs';
import {verifyImageStructureLeads} from '../services/image-structure-leads.mjs';
import {validateSavedPaperScope,retainedPaperScopeForContextReset} from '../services/paper-scope-policy.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
import {getWorkspaceRecordGraph} from './workspace-record-graph-repository.mjs';

async function assertRecordGraphBinding(projectId,binding){
 if(binding?.version!=='current-record-graph-v2'||!binding.snapshotId||!binding.recordStateHash)throw Object.assign(new Error('Retained record graph binding is missing'),{code:'GRAPH_SOURCE_CHANGED'});
 const current=await getWorkspaceRecordGraph(projectId,{snapshotId:binding.snapshotId,expectedRecordHash:binding.recordStateHash});
 if(!current.snapshot.current||current.snapshot.hash!==binding.graphHash)throw Object.assign(new Error('Retained record graph changed'),{code:'GRAPH_SOURCE_CHANGED'});
}

export function legacyChatBudgetRequest(row) {
  if(row.state!=='failed'||!/token budget|model budget/i.test(row.error_message||''))return null;
  return {id:`legacy:${row.id}`,reason:'legacy-budget-limit',limits:row.budget||DEFAULT_CHAT_BUDGET,usedTokens:null,usedCalls:null,requiredCallTokens:48001,suggested:{perCallTokens:96000,totalTokens:200000,modelCalls:12},canIncrease:true,resumeAvailable:false};
}

export function mapChatJob(row) {
  const {researchState:progressState,...progress}=row.progress||{};
  const {researchState:resultState,analysisNotebook,...result}=row.result||{};
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    sessionId: row.session_id,
    purpose: row.chat_purpose || 'auto',
    cycleId:row.budget?.cycleId||null,
    activityAttempt:row.activity_attempt||0,
    message: row.message,
    attachmentIds: row.attachment_ids,
    selectedSubstrateId:row.selected_substrate_id||null,
    language: row.language,
    onlineAllowed: row.online_allowed,
    sourceMode:row.source_mode||(analysisNotebook||progress.analysisStage?'imported':null),
    state: legacyChatBudgetRequest(row)?'awaiting-budget':row.state,
    phase: legacyChatBudgetRequest(row)?'awaiting-budget':row.phase,
    budget:row.budget||DEFAULT_CHAT_BUDGET,
    budgetRequest:row.budget_request?{...row.budget_request,canContinue:!!renewableChatBudget(row.budget,row.budget_request),canOptimize:canOptimizeImportedJob(row)}:legacyChatBudgetRequest(row),
    progress:{...progress,researchSummary:publicResearchSummary(progressState)},
    result:row.result?{...result,researchSummary:publicResearchSummary(resultState),...(analysisNotebook?{analysisSummary:{version:analysisNotebook.version,facts:analysisNotebook.facts?.length||0,gaps:analysisNotebook.gaps||[],unreadPapers:analysisNotebook.unreadPapers?.length||0}}:{})}:row.result,
    error: row.error_message,
    cancelRequested: row.cancel_requested,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

// Public DTOs deliberately omit source text. Workers must receive the private
// evidence snapshot, including after a cancelled finalization is requested again.
export function mapClaimedChatJob(row){
  return {...mapChatJob(row),progress:row.progress||{},result:row.result,
    leaseToken:row.lease_token,resumeState:row.resume_state};
}

function canOptimizeImportedJob(row){return row.state==='awaiting-budget'&&row.source_mode==='imported'&&!row.resume_state?.workflow&&!row.resume_state?.optimizationRequested&&
  (row.budget?.totalTokens||DEFAULT_CHAT_BUDGET.totalTokens)-(row.budget_request?.usedTokens??Infinity)>=18000&&
  Object.values(row.resume_state?.calls||{}).some(c=>c.schema==='research_chat_plan_v2'&&c.result?.output?.researchDimensions?.length);}

export function mapChatFile(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    filename: row.filename,
    mediaType: row.media_type,
    bytes: Number(row.byte_size),
    kind: row.kind,
    status: row.status,
    archived: row.archived,
    documentId: row.document_id,
    createdAt: row.created_at.toISOString(),
    url: `/api/projects/${encodeURIComponent(row.project_id)}/chat/files/${encodeURIComponent(row.id)}/content`,
    previewUrl: `/api/projects/${encodeURIComponent(row.project_id)}/chat/files/${encodeURIComponent(row.id)}/preview`,
  };
}

export async function assertChatProject(
  projectId,
  client = { query },
  writable = false,
) {
  const result = await client.query(
    "SELECT id, name, status, mode FROM projects WHERE id=$1",
    [projectId],
  );
  const project = result.rows[0];
  if (!project) throw new Error("Project not found");
  if (
    writable &&
    (project.status !== "active" || project.mode === "public-sandbox")
  )
    throw new Error("Select an active research project");
  return project;
}

export async function listChatJobs(projectId, sessionId = null, anchorJobId = null) {
  const result = await query(
    "SELECT * FROM ((SELECT * FROM research_chat_jobs WHERE project_id=$1 AND ($2::text IS NULL OR session_id=$2) ORDER BY sequence DESC LIMIT 200) UNION SELECT * FROM research_chat_jobs WHERE project_id=$1 AND ($2::text IS NULL OR session_id=$2) AND id=$3) recent ORDER BY sequence",
    [projectId, sessionId, anchorJobId],
  );
  return result.rows.map(mapChatJob);
}

export async function listChatSessions(projectId) {
  const result = await query(
    `SELECT s.*, COALESCE(NULLIF(s.title,''),(SELECT left(j.message,60) FROM research_chat_jobs j WHERE j.session_id=s.id ORDER BY j.sequence LIMIT 1),'') AS display_title,
    COALESCE((SELECT MAX(j.updated_at) FROM research_chat_jobs j WHERE j.session_id=s.id),s.created_at) AS updated_at
    FROM research_chat_sessions s WHERE s.project_id=$1 ORDER BY updated_at DESC`,
    [projectId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    title: row.display_title,
    includesLegacy: row.includes_legacy,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }));
}

export async function createChatSession(projectId) {
  await assertChatProject(projectId, undefined, true);
  const id = `RCS-${crypto.randomUUID()}`;
  await query(
    "INSERT INTO research_chat_sessions(id,project_id) VALUES($1,$2)",
    [id, projectId],
  );
  return { id, projectId };
}

export async function enqueueChatJob(projectId, input) {
  return withTransaction(client=>enqueueChatJobWithClient(client,projectId,input));
}
export async function enqueueChatJobWithClient(client,projectId,input,cycleBudget=null){
    // Serialize enqueue with recycle-bin moves so a deleted project cannot gain a late Job.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
    await assertChatProject(projectId, client, true);
    await ensureProjectIntake(client,projectId);
    const existing = await client.query(
      "SELECT * FROM research_chat_jobs WHERE project_id=$1 AND request_key=$2",
      [projectId, input.requestKey],
    );
    if (existing.rowCount) {
      if (existing.rows[0].request_hash !== input.requestHash)
        throw new Error("Message retry conflicts with the original request");
      return mapChatJob(existing.rows[0]);
    }
    let sessionId = input.sessionId;
    if (sessionId) {
      const session = await client.query(
        "SELECT id FROM research_chat_sessions WHERE project_id=$1 AND id=$2",
        [projectId, sessionId],
      );
      if (!session.rowCount)
        throw new Error("Conversation not found in this project");
    } else {
      const latest = await client.query(
        "SELECT id FROM research_chat_sessions WHERE project_id=$1 ORDER BY created_at DESC LIMIT 1",
        [projectId],
      );
      sessionId = latest.rows[0]?.id || `RCS-${projectId}`;
      await client.query(
        "INSERT INTO research_chat_sessions(id,project_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING",
        [sessionId, projectId],
      );
    }
    await client.query(
      "UPDATE research_chat_sessions SET title=left($3,60) WHERE project_id=$1 AND id=$2 AND title=''",
      [projectId, sessionId, input.message],
    );
    const files = await client.query(
      "SELECT id,kind FROM research_chat_files WHERE project_id=$1 AND id=ANY($2::text[]) AND NOT archived",
      [projectId, input.attachmentIds],
    );
    if (files.rowCount !== input.attachmentIds.length)
      throw new Error("An attachment is unavailable in this project");
    if (files.rows.filter((f) => f.kind === "image").length > 4)
      throw new Error("Attach up to four images in one message");
    if(input.selectedSubstrateId&&!(await client.query('SELECT id FROM substrate_candidates WHERE project_id=$1 AND id=$2',[projectId,input.selectedSubstrateId])).rowCount)throw new Error('所选底物不在当前项目中。');
    const inserted = await client.query(
      `INSERT INTO research_chat_jobs
      (id,project_id,request_key,request_hash,message,attachment_ids,language,online_allowed,session_id,chat_purpose,source_mode,budget,selected_substrate_id)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12::jsonb,$13) ON CONFLICT(project_id,request_key) DO NOTHING RETURNING *`,
      [
        `CHAT-${crypto.randomUUID()}`,
        projectId,
        input.requestKey,
        input.requestHash,
        input.message,
        JSON.stringify(input.attachmentIds),
        input.language,
        input.onlineAllowed,
        sessionId,
        input.purpose || 'auto',
        input.sourceMode||null,
        JSON.stringify(cycleBudget||AUTOMATIC_CHAT_BUDGET),
        input.selectedSubstrateId||null,
      ],
    );
    const row =
      inserted.rows[0] ||
      (
        await client.query(
          "SELECT * FROM research_chat_jobs WHERE project_id=$1 AND request_key=$2",
          [projectId, input.requestKey],
        )
      ).rows[0];
    if (row.request_hash !== input.requestHash)
      throw new Error("Message retry conflicts with the original request");
    if(inserted.rowCount)await appendActivity(client,row.id,0,'queued','queued');
    return mapChatJob(row);
}

export async function claimChatJob() {
  return withTransaction(async (client) => {
    const cancelled=await client.query(`UPDATE research_chat_jobs SET state='cancelled',phase='cancelled',execution_ended_at=NOW(),updated_at=NOW(),lease_token=NULL,lease_until=NULL
      WHERE state='running' AND lease_until<NOW() AND cancel_requested RETURNING id,activity_attempt`);
    for(const j of cancelled.rows)await appendActivity(client,j.id,j.activity_attempt,'cancelled','cancelled',{reasonCode:'user-stopped'});
    const exhausted=await client.query(`UPDATE research_chat_jobs SET state='failed', phase='failed',execution_ended_at=NOW(),updated_at=NOW(), error_message='The task was interrupted repeatedly. Retry to continue.', lease_token=NULL,lease_until=NULL
      WHERE state='running' AND lease_until<NOW() AND attempts>=3 RETURNING id,activity_attempt`);
    for(const j of exhausted.rows)await appendActivity(client,j.id,j.activity_attempt,'failed','failed',{reasonCode:'retries-exhausted'});
    const token = crypto.randomUUID();
    const result = await client.query(
      `WITH picked AS (
      SELECT j.id FROM research_chat_jobs j JOIN projects p ON p.id=j.project_id
      WHERE p.status='active' AND NOT j.cancel_requested AND (j.state='queued' OR (j.state='running' AND j.lease_until<NOW()))
      AND NOT EXISTS(SELECT 1 FROM research_cycle_rounds cr JOIN research_cycles c ON c.id=cr.cycle_id WHERE cr.job_id=j.id AND (c.state<>'active' OR c.deadline<=NOW()))
      ORDER BY j.sequence FOR UPDATE OF j SKIP LOCKED LIMIT 1)
      UPDATE research_chat_jobs j SET state='running', phase='understanding', lease_token=$1,
        lease_until=NOW()+INTERVAL '2 minutes', attempts=attempts+1,activity_attempt=activity_attempt+1,execution_started_at=NOW(),execution_ended_at=NULL, updated_at=NOW()
      FROM picked WHERE j.id=picked.id RETURNING j.*`,
      [token],
    );
    if(result.rowCount)await appendActivity(client,result.rows[0].id,result.rows[0].activity_attempt,'started','understanding');
    return result.rowCount
      ? mapClaimedChatJob(result.rows[0])
      : null;
  });
}

export async function releaseChatJob(job) {
  await withTransaction(async client=>{
  const r=await client.query(
    `UPDATE research_chat_jobs SET state=CASE WHEN cancel_requested THEN 'cancelled' ELSE 'queued' END,
    phase='queued',updated_at=NOW(),lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2 RETURNING state,activity_attempt`,
    [job.id, job.leaseToken],
  );
  if(r.rowCount)await appendActivity(client,job.id,r.rows[0].activity_attempt,r.rows[0].state==='cancelled'?'cancelled':'requeued','queued',{reasonCode:'service-restarted'});
  });
}

export async function heartbeatChatJob(id, token) {
  const result = await query(
    `UPDATE research_chat_jobs SET lease_until=NOW()+INTERVAL '2 minutes'
    WHERE id=$1 AND lease_token=$2 AND state='running' RETURNING cancel_requested`,
    [id, token],
  );
  return result.rowCount > 0 && !result.rows[0].cancel_requested;
}

export async function updateChatProgress(job, phase, progress) {
  return withTransaction(async client=>{
  const current=(await client.query('SELECT phase,progress,activity_attempt FROM research_chat_jobs WHERE id=$1 AND lease_token=$2 FOR UPDATE',[job.id,job.leaseToken])).rows[0];
  const updated = await client.query(
    `UPDATE research_chat_jobs SET phase=$3, progress=$4::jsonb, updated_at=NOW()
    WHERE id=$1 AND lease_token=$2 AND state='running' AND NOT cancel_requested RETURNING id`,
    [job.id, job.leaseToken, phase, JSON.stringify({...progress,...(progress.researchState===undefined&&current?.progress?.researchState?{researchState:current.progress.researchState}:{})})],
  );
  if (!updated.rowCount) throw new Error("Task cancelled or lease lost");
  if(current&&(current.phase!==phase||current.progress.round!==progress.round||phase==='understanding'))await appendActivity(client,job.id,current.activity_attempt,'phase',phase,progress);
  });
}

export async function finishChatJob(job, result, error = null) {
  return withTransaction(async client => {
  const resultSources=[...(result?.projectResultContext||[]),...(result?.citations||[])].filter(s=>s.kind==='project-result');
  if(resultSources.length&&!error)await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${job.projectId}`]);
  if(!error&&(result?.projectRecordGraph?.version==='current-record-graph-v2'||result?.paperScope||job.resumeState?.paperScope||result?.imageStructureLeads?.length||result?.structureContext?.length||result?.citations?.some(s=>s.kind==='project-structure')))await client.query('SELECT id FROM projects WHERE id=$1 FOR SHARE',[job.projectId]);
  const owned=await client.query("SELECT * FROM research_chat_jobs WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() FOR UPDATE",[job.id,job.leaseToken]);
  if(!owned.rowCount)return;
  if(result&&!error&&!owned.rows[0].cancel_requested) {
    const experienceReferences=owned.rows[0].resume_state?.programExperienceVersion===1?(owned.rows[0].resume_state.observations?.['shared-context:0']?.value?.programExperiences||[]).map(e=>({id:e.id,version:e.version,sourceFingerprint:e.sourceFingerprint})):result.programExperienceContext||[];
    if(result.closingMode!=='retained-records')await verifyProgramChatExperiences(job.projectId,experienceReferences,client,{lockSources:true});
    if(result.closingMode!=='retained-records')await verifyProjectMemoryConstraints(job.projectId,owned.rows[0].resume_state?.projectConstraintBinding,client,{lockSource:true});
    if(result.closingMode!=='retained-records')await verifyCurrentComputationSources(job.projectId,owned.rows[0].resume_state?.observations?.['research-progress-context:0']?.value?.completedComputations||result.projectComputationContext||[],client);
    result={...result,programExperienceContext:experienceReferences};
    if(result.closingMode!=='retained-records'&&resultSources.length&&!(await currentRecordSources(client,job.projectId,[...new Set(resultSources.map(s=>s.evidenceId))])).available)throw Object.assign(new Error('结果的原始数据已不可用或被替代，请重新核对；历史记录仍保留。'),{code:'PROJECT_RESULT_CHANGED'});
    const paperScope=owned.rows[0].resume_state?.paperScope||result.paperScope;
    if(paperScope){
      if(result.paperScope?.scopeHash!==paperScope.scopeHash)throw Object.assign(new Error('回答与已保存的文献范围不一致。'),{code:'PAPER_SOURCE_CHANGED'});
      result={...result,paperScope:structuredClone(paperScope)};
      // An explicit close compiles historical evidence; current answers must
      // revalidate under the same transaction that publishes memory and text.
      if(result.closingMode!=='retained-records'){
        const documents=await client.query(`SELECT d.id,d.sha256,d.lifecycle_status FROM literature_documents d
          JOIN project_literature_links l ON l.document_id=d.id
          JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
          WHERE l.project_id=$1 AND d.id=ANY($2::text[]) ORDER BY d.id FOR SHARE OF d,l`,[job.projectId,paperScope.documentIds]);
        validateSavedPaperScope(paperScope,job.projectId,owned.rows[0].message,documents.rows);
      }
    }
    await verifyCurrentProjectResultSources(job.projectId,resultSources,client);
    if(result.closingMode!=='retained-records'&&owned.rows[0].resume_state?.recordGraphVersion===2){
      const binding=owned.rows[0].resume_state.observations?.['project-record-graph-v2:0']?.value;
      if(!binding||result.projectRecordGraph?.snapshotId!==binding.snapshotId||result.projectRecordGraph?.graphHash!==binding.graphHash)throw Object.assign(new Error('Answer does not match its retained record graph.'),{code:'GRAPH_SOURCE_CHANGED'});
      await assertRecordGraphBinding(job.projectId,binding);result={...result,projectRecordGraph:binding};
    }
    await verifyProjectStructureSources(job.projectId,[...(result.structureContext||[]),...(result.citations||[])],client);
    await verifyImageStructureLeads(job.projectId,result.imageStructureLeads,client);
    await assertCurrentHybridSources(job.projectId,result.localReadingContext||[],(p,scope)=>currentProjectChunks(p,scope,client),client);
    const intakeReceipt=await applyProjectIntakeResult(client,job,result);
    result={...result,intakeWrite:intakeReceipt};
    const receipt=await applyChatMemoryUpdates(client,job,result.projectMemoryUpdates||[]);
    result={...result,memoryWrite:receipt};
    if(receipt.conflicts)result.warnings=[...(result.warnings||[]),job.language==='en'?'Some memory updates overlapped a newer correction. The newer version was kept.':'部分记忆更新与较新的修正冲突，已保留较新的版本。'];
  }
  await client.query(
    `UPDATE research_chat_jobs SET state=CASE WHEN cancel_requested THEN 'cancelled' WHEN $4::text IS NOT NULL THEN 'failed' ELSE 'completed' END,
    phase=CASE WHEN cancel_requested THEN 'cancelled' WHEN $4::text IS NOT NULL THEN 'failed' ELSE 'completed' END,
    result=CASE WHEN cancel_requested THEN result ELSE COALESCE($3::jsonb,result) END, error_message=$4,
    updated_at=NOW(),execution_ended_at=NOW(),lease_token=NULL,lease_until=NULL,budget_request=NULL,resume_state=CASE WHEN $4::text IS NOT NULL OR cancel_requested THEN resume_state ELSE NULL END WHERE id=$1 AND lease_token=$2`,
    [
      job.id,
      job.leaseToken,
      result == null ? null : JSON.stringify(result),
      error,
    ],
  );
  const state=owned.rows[0].cancel_requested?'cancelled':error?'failed':'completed';
  const reasonCode=state==='cancelled'?'user-stopped':error?/time limit/i.test(error)?'time-limit':/budget/i.test(error)?'budget-limit':'execution-failed':result?.stopReason|| (result?.partial?'partial-report':'completed');
  await appendActivity(client,job.id,owned.rows[0].activity_attempt,state,state,{reasonCode,partial:result?.partial===true});
  });
}

export async function checkpointChatJob(job, result) {
  return withTransaction(async client=>{
  const saved=await client.query(
    `UPDATE research_chat_jobs SET result=$3::jsonb,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND state='running' AND NOT cancel_requested RETURNING activity_attempt`,
    [job.id, job.leaseToken, JSON.stringify(result)],
  );
  if(saved.rowCount)await appendActivity(client,job.id,saved.rows[0].activity_attempt,'checkpoint','writing',{...result.statistics,partial:true});
  });
}

export async function checkpointChatExecution(job,snapshot){
  const result=await query(`UPDATE research_chat_jobs SET resume_state=$3::jsonb WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() AND NOT cancel_requested`,[job.id,job.leaseToken,JSON.stringify(snapshot)]);
  if(!result.rowCount)throw new Error('Task stopped before execution checkpoint');
}

export async function pauseChatForBudget(job,request,resumeState) {
  return withTransaction(async client=>{
    const owned=await client.query(`SELECT budget FROM research_chat_jobs WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() AND NOT cancel_requested FOR UPDATE`,[job.id,job.leaseToken]);
    if(!owned.rowCount)return false;
    const current=owned.rows[0].budget;
    const renewed=current?.continueAutomatically?renewableChatBudget(current,request):null;
    if(renewed){
      const saved=await client.query(`UPDATE research_chat_jobs SET state='queued',phase='queued',budget=$3::jsonb,budget_request=NULL,resume_state=$4::jsonb,
        result=COALESCE($5::jsonb,result),error_message=NULL,lease_token=NULL,lease_until=NULL,attempts=0,execution_started_at=NULL,execution_ended_at=NULL,updated_at=NOW()
        WHERE id=$1 AND lease_token=$2 RETURNING activity_attempt`,
        [job.id,job.leaseToken,JSON.stringify(renewed),JSON.stringify(resumeState),resumeState.partialResult?JSON.stringify(resumeState.partialResult):null]);
      await appendActivity(client,job.id,saved.rows[0].activity_attempt,'requeued','queued',{reasonCode:'budget-renewed-automatically',budgetBefore:current,budgetAfter:renewed});
      return true;
    }
    const saved=await client.query(`UPDATE research_chat_jobs SET state='awaiting-budget',phase='awaiting-budget',budget_request=$3::jsonb,resume_state=$4::jsonb,
      result=COALESCE($5::jsonb,result),error_message=NULL,lease_token=NULL,lease_until=NULL,execution_ended_at=NOW(),updated_at=NOW()
      WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() AND NOT cancel_requested RETURNING activity_attempt`,
      [job.id,job.leaseToken,JSON.stringify({...request,resumeAvailable:true}),JSON.stringify(resumeState),resumeState.partialResult?JSON.stringify(resumeState.partialResult):null]);
    if(saved.rowCount)await appendActivity(client,job.id,saved.rows[0].activity_attempt,'phase','awaiting-budget',{reasonCode:'budget-increase-required'});
    return saved.rowCount>0;
  });
}

export async function increaseChatBudget(projectId,id,payload) {
  return withTransaction(async client=>{
    await assertChatProject(projectId,client,true);
    if((await client.query('SELECT cycle_id FROM research_cycle_rounds WHERE job_id=$1',[id])).rowCount)throw new Error('连续推进使用任务总额度；本轮结束后可明确开启新的任务。');
    const row=(await client.query('SELECT * FROM research_chat_jobs WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,id])).rows[0];
    if(!row)throw new Error('Task not found in this project');
    const request=row.budget_request||legacyChatBudgetRequest(row);
    if(!request||payload.requestId!==request.id||!['awaiting-budget','failed'].includes(row.state))throw new Error('This budget request is no longer awaiting a decision');
    if(payload.optimize===true){
      if(!canOptimizeImportedJob(row))throw new Error('This task cannot switch to the optimized workflow');
      const updated=await client.query(`UPDATE research_chat_jobs SET budget_request=NULL,state='queued',phase='queued',attempts=0,error_message=NULL,cancel_requested=FALSE,
        resume_state=jsonb_set(resume_state,'{optimizationRequested}','true'),execution_started_at=NULL,execution_ended_at=NULL,updated_at=NOW() WHERE id=$1 AND project_id=$2 RETURNING *`,[id,projectId]);
      await appendActivity(client,id,row.activity_attempt,'requeued','queued',{reasonCode:'analysis-optimized',budgetBefore:row.budget,budgetAfter:row.budget});
      return mapChatJob(updated.rows[0]);
    }
    const next=payload.continueAutomatically===true?renewableChatBudget(row.budget,request):validateChatBudget(payload.budget,row.budget||DEFAULT_CHAT_BUDGET);
    if(!next)throw new Error('This pause requires a context or provider fix, not automatic allowance renewal');
    if(next.perCallTokens<request.requiredCallTokens||next.totalTokens<=(request.usedTokens||0))throw new Error('The selected budget is insufficient for the paused step');
    const updated=await client.query(`UPDATE research_chat_jobs SET budget=$3::jsonb,budget_request=NULL,state='queued',phase='queued',attempts=0,
      error_message=NULL,cancel_requested=FALSE,execution_started_at=NULL,execution_ended_at=NULL,updated_at=NOW() WHERE id=$1 AND project_id=$2 RETURNING *`,[id,projectId,JSON.stringify(next)]);
    await appendActivity(client,id,row.activity_attempt,'requeued','queued',{reasonCode:'budget-increased',budgetBefore:row.budget||DEFAULT_CHAT_BUDGET,budgetAfter:next});
    return mapChatJob(updated.rows[0]);
  });
}

export async function requestChatResearchFinish(projectId,id,payload={}) {
  return withTransaction(async client=>{
    await assertChatProject(projectId,client,true);
    if((await client.query('SELECT cycle_id FROM research_cycle_rounds WHERE job_id=$1',[id])).rowCount)throw new Error('连续推进的轮次由研究任务管理，请查看连续推进记录。');
    const row=(await client.query('SELECT * FROM research_chat_jobs WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,id])).rows[0];
    if(!row)throw new Error('Task not found in this project');
    if(row.progress?.finishRequested&&['queued','running','completed'].includes(row.state))return mapChatJob(row);
    if(!['awaiting-budget','cancelled','failed'].includes(row.state))throw new Error('Only paused or stopped research can be closed');
    const request=row.budget_request||legacyChatBudgetRequest(row);
    if(payload.requestId&&request?.id!==payload.requestId)throw new Error('This budget request is no longer awaiting a decision');
    const resume={...(row.resume_state||{}),finishInput:{progress:row.progress||{},result:row.result,budgetRequest:request}};
    const updated=await client.query(`UPDATE research_chat_jobs SET state='queued',phase='writing',cancel_requested=FALSE,error_message=NULL,budget_request=NULL,
      lease_token=NULL,lease_until=NULL,attempts=0,execution_started_at=NULL,execution_ended_at=NULL,updated_at=NOW(),
      progress=progress||'{"finishRequested":true}'::jsonb,resume_state=$3::jsonb WHERE project_id=$1 AND id=$2 RETURNING *`,[projectId,id,JSON.stringify(resume)]);
    await client.query(`UPDATE literature_acquisition_tasks SET state='manual-needed',reason='research-round-ended',lease_token=NULL,lease_until=NULL,updated_at=NOW()
      WHERE project_id=$1 AND source_job_id=$2 AND state IN ('browser-queued','browser-running')`,[projectId,id]);
    await appendActivity(client,id,row.activity_attempt,'requeued','writing',{reasonCode:'finish-retained-research'});
    return mapChatJob(updated.rows[0]);
  });
}

export async function controlChatJob(projectId, id, action) {
  if(!['cancel','retry'].includes(action))throw new Error('Unknown task action');
  await assertChatProject(projectId, { query }, true);
  return withTransaction(async client=>{
  let recoverySnapshot=null;
  if(action==='retry'){
    if((await client.query('SELECT cycle_id FROM research_cycle_rounds WHERE job_id=$1',[id])).rowCount)throw new Error('连续推进的轮次不能单独重试；请在核对结果后开启新任务。');
    const previous=(await client.query('SELECT resume_state,budget,message FROM research_chat_jobs WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,id])).rows[0];
    recoverySnapshot=previous?.resume_state||null;
    if(recoverySnapshot){
      recoverySnapshot.uncertainReservations||={};
      for(const [key,pending] of Object.entries(recoverySnapshot.inFlight||{}))if(!recoverySnapshot.calls?.[key]){
        recoverySnapshot.uncertainReservations[pending.callId||key]=Number.isSafeInteger(pending.reservedTokens)&&pending.reservedTokens>0?pending.reservedTokens:previous.budget?.perCallTokens||DEFAULT_CHAT_BUDGET.perCallTokens;
      }
      delete recoverySnapshot.inFlight;
      const initialState=recoverySnapshot.observations?.['initial-state:0']?.value;
      const graph=initialState&&recoverySnapshot.recordGraphVersion===1?projectResultGraphSelection(projectId,initialState,previous.message):null;
      const retainedResults=recoverySnapshot.observations?.['project-result-evidence-v2:0']?.value;
      const sources=recoverySnapshot.projectResultSourcesVersion===2?retainedResults?.sources||[]:selectProjectResultSources(projectId,initialState?.experimentResults,previous.message,6,initialState?.experiments,graph);
      try{
        const sharedMemory=recoverySnapshot.observations?.['shared-context:0']?.value;
        if(!recoverySnapshot.projectConstraintBinding&&sharedMemory?.projectMemory?.some(isProtectedProjectMemory))throw Object.assign(new Error('Legacy project constraint binding is missing'),{code:'PROJECT_MEMORY_CHANGED'});
        if(!recoverySnapshot.projectConstraintBinding&&Object.keys(recoverySnapshot.calls||{}).length&&/^(paper-catalog|imported-chunks)/.test(recoverySnapshot.workflow||'')&&(await getProtectedProjectMemory(projectId,client)).binding.count)throw Object.assign(new Error('Legacy paper workflow did not bind saved project requirements'),{code:'PROJECT_MEMORY_CHANGED'});
        await verifyProjectMemoryConstraints(projectId,recoverySnapshot.projectConstraintBinding,client);
        await verifyCurrentComputationSources(projectId,recoverySnapshot.observations?.['research-progress-context:0']?.value?.completedComputations||[],client);
        await verifyProgramChatExperiences(projectId,(recoverySnapshot.observations?.['shared-context:0']?.value?.programExperiences||[]).map(e=>({id:e.id,version:e.version,sourceFingerprint:e.sourceFingerprint})),client);
        if(recoverySnapshot.projectResultSourcesVersion===2&&!retainedResults&&Object.keys(recoverySnapshot.calls||{}).length)throw Object.assign(new Error('Retained result binding is unavailable'),{code:'PROJECT_RESULT_CHANGED'});
        await verifyImageStructureLeads(projectId,recoverySnapshot.observations?.['project-structure-search:0']?.value?.imageLeads,client);await verifyCurrentProjectResultSources(projectId,sources,client);
        if(sources.length&&!(await currentRecordSources(client,projectId,sources.map(s=>s.evidenceId))).available)throw Object.assign(new Error('Retained measurement originals are unavailable'),{code:'PROJECT_RESULT_CHANGED'});
        await verifyProjectStructureSources(projectId,recoverySnapshot.observations?.['project-structure-search:0']?.value?.sources||[],client);await assertCurrentHybridSources(projectId,sourceReadingChatSources(recoverySnapshot.observations?.['research-progress-context:0']?.value?.completedSourceReadings),(p,scope)=>currentProjectChunks(p,scope,client),client);
        if(recoverySnapshot.recordGraphVersion===2){
          await assertRecordGraphBinding(projectId,recoverySnapshot.observations?.['project-record-graph-v2:0']?.value);
        }
      }catch(error){
        if(!['PROJECT_COMPUTATION_CHANGED','PROJECT_RESULT_CHANGED','PAPER_SOURCE_CHANGED','PROJECT_STRUCTURE_CHANGED','PROJECT_IMAGE_LEAD_CHANGED','PROGRAM_EXPERIENCE_CHANGED','PROJECT_MEMORY_CHANGED','GRAPH_SOURCE_CHANGED'].includes(error.code))throw error;
        const supersededCalls=[...(recoverySnapshot.supersededCalls||[]),...Object.values(recoverySnapshot.calls||{}).map(c=>({...c.metadata,usage:c.result?.usage||c.metadata?.usage||{}}))];
        const retainedPaperScope=retainedPaperScopeForContextReset(recoverySnapshot,error.code);
        recoverySnapshot={...retainedPaperScope,version:2,observations:{},calls:{},supersededCalls,uncertainReservations:recoverySnapshot.uncertainReservations,contextResetReason:error.code==='GRAPH_SOURCE_CHANGED'?'project-record-graph-changed':error.code==='PROJECT_COMPUTATION_CHANGED'?'project-computation-changed':error.code==='PROJECT_MEMORY_CHANGED'?'project-memory-changed':error.code==='PROGRAM_EXPERIENCE_CHANGED'?'program-experience-changed':error.code==='PROJECT_RESULT_CHANGED'?'project-result-changed':error.code==='PROJECT_STRUCTURE_CHANGED'?'project-structure-changed':'source-reading-changed'};
      }
    }
  }
  const result =
    action === "cancel"
      ? await client.query(
          `UPDATE research_chat_jobs SET cancel_requested=TRUE,
    state=CASE WHEN state IN ('queued','awaiting-budget','failed') THEN 'cancelled' ELSE state END, error_message=NULL,budget_request=NULL,updated_at=NOW()
    WHERE project_id=$1 AND id=$2 AND state IN ('queued','running','awaiting-budget','failed') RETURNING *`,
          [projectId, id],
        )
      : await client.query(
          `UPDATE research_chat_jobs SET state='queued',phase='queued',error_message=NULL,cancel_requested=FALSE,resume_state=$3::jsonb,
      attempts=0,lease_token=NULL,lease_until=NULL,execution_started_at=NULL,execution_ended_at=NULL,updated_at=NOW() WHERE project_id=$1 AND id=$2 AND state IN ('failed','cancelled') AND budget_request IS NULL AND COALESCE(error_message,'') !~* '(token budget|model budget)' RETURNING *`,
          [projectId, id,recoverySnapshot==null?null:JSON.stringify(recoverySnapshot)],
        );
  if (!result.rowCount)
    throw new Error("This task is no longer available for that action");
  const row=result.rows[0];
  await appendActivity(client,id,row.activity_attempt,action==='retry'?'requeued':row.state==='cancelled'?'cancelled':'stop-requested',row.phase,{reasonCode:action==='retry'?'user-retry':'user-stopped'});
  return mapChatJob(result.rows[0]);
  });
}

export async function listChatFiles(projectId, includeArchived = false) {
  const result = await query(
    "SELECT * FROM research_chat_files WHERE project_id=$1 AND ($2 OR NOT archived) ORDER BY created_at DESC",
    [projectId, includeArchived],
  );
  return result.rows.map(mapChatFile);
}

export async function getChatFile(projectId, id) {
  const result = await query(
    "SELECT * FROM research_chat_files WHERE project_id=$1 AND id=$2",
    [projectId, id],
  );
  if (!result.rowCount) throw new Error("File not found in this project");
  return result.rows[0];
}

export async function insertChatFile(input) {
  const result = await query(
    `INSERT INTO research_chat_files(id,project_id,filename,media_type,byte_size,content_hash,storage_path,preview_path,document_id,kind,status,search_text)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(project_id,content_hash) DO UPDATE SET archived=FALSE, status=EXCLUDED.status, document_id=EXCLUDED.document_id,search_text=EXCLUDED.search_text RETURNING *`,
    [
      input.id,
      input.projectId,
      input.filename,
      input.mediaType,
      input.bytes,
      input.hash,
      input.storagePath || null,
      input.previewPath || null,
      input.documentId || null,
      input.kind,
      input.status || "ready",
      input.searchText || '',
    ],
  );
  return mapChatFile(result.rows[0]);
}

export async function archiveChatFile(projectId, id) {
  await assertChatProject(projectId, { query }, true);
  const result = await query(
    "UPDATE research_chat_files SET archived=TRUE WHERE project_id=$1 AND id=$2 RETURNING id",
    [projectId, id],
  );
  if (!result.rowCount) throw new Error("File not found in this project");
  return { archived: true };
}
