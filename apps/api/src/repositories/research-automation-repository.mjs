import crypto from 'node:crypto';
import {query, withTransaction} from './database.mjs';
import {getProjectIntake} from './project-intake-repository.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {AUTOMATION_STAGES, automationHash, automationSettings, briefValues, automationError} from '../services/research-automation-policy.mjs';

const event = (db, id, name, detail = {}) => db.query('INSERT INTO research_automation_events(run_id,event,detail) VALUES($1,$2,$3)', [id,name,detail]);
export async function automationProject(projectId, db = {query}) {
  const p = (await db.query(`SELECT p.id,p.name FROM projects p JOIN research_programs g ON g.id=p.program_id
    WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'`, [projectId])).rows[0];
  if (!p) throw automationError('Select an active research project.', 404);
  return p;
}
export function publicAutomation(row) {
  if (!row) return null;
  const {lease_token, lease_until, checkpoint, ...rest} = row;
  return {...rest, steps:checkpoint?.partialResult?{...row.steps,[row.stage]:{...checkpoint.partialResult,partial:true}}:row.steps, phase:checkpoint?.inflight || checkpoint?.phase || row.stage};
}
export async function listAutomations(projectId){
  await automationProject(projectId);
  return (await query('SELECT id,status,stage,created_at FROM research_automation_runs WHERE project_id=$1 ORDER BY created_at DESC',[projectId])).rows;
}
export async function getAutomation(projectId, id = null) {
  await automationProject(projectId);
  const row = (await query(`SELECT * FROM research_automation_runs WHERE project_id=$1 AND ($2::text IS NULL OR id=$2) ORDER BY created_at DESC LIMIT 1`, [projectId,id])).rows[0];
  if (!row) {if (id) throw automationError('Research workflow not found.',404); return null;}
  const history = (await query('SELECT id,event,detail,created_at FROM research_automation_events WHERE run_id=$1 ORDER BY id', [row.id])).rows;
  return {...publicAutomation(row), history};
}
export async function createAutomation(projectId, input) {
  const brief = await getProjectIntake(projectId), settings = automationSettings(input);
  if (!brief.canStart || !brief.fields.background || !brief.fields.constraints) throw automationError('Please complete the goal, prior results and constraints. Unknown/none is allowed.',400);
  if (input.expectedBriefVersion !== brief.version) throw automationError('The brief changed. Review the current version.');
  if (typeof input.requestKey !== 'string' || !/^[\w-]{8,100}$/.test(input.requestKey)) throw automationError('Invalid request key.',400);
  const inputHash = automationHash({brief:briefValues(brief),settings});
  return withTransaction(async db => {
    await automationProject(projectId, db);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`automation:${projectId}`]);
    const previous = (await db.query('SELECT * FROM research_automation_runs WHERE project_id=$1 AND request_key=$2',[projectId,input.requestKey])).rows[0];
    if (previous) {if(previous.input_hash !== inputHash) throw automationError('Request key belongs to different inputs.'); return publicAutomation(previous);}
    const current = (await db.query('SELECT version FROM research_project_intakes WHERE project_id=$1 FOR SHARE',[projectId])).rows[0];
    if ((current?.version || 0) !== brief.version) throw automationError('The brief changed. Review it before starting.');
    if ((await db.query("SELECT id FROM research_automation_runs WHERE project_id=$1 AND status NOT IN ('completed','cancelled')",[projectId])).rowCount) throw automationError('Continue or cancel the existing research workflow first.');
    const row = (await db.query('INSERT INTO research_automation_runs(id,project_id,request_key,input_hash,brief,settings) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
      [`AUTO-${crypto.randomUUID()}`,projectId,input.requestKey,inputHash,brief,settings])).rows[0];
    await event(db,row.id,'started',{briefVersion:brief.version,settings});
    return publicAutomation(row);
  });
}
export async function controlAutomation(projectId,id,input) {
  if (!scanForSensitiveData(input).safe) throw automationError('Remove credentials from feedback.',400);
  if (!['pause','resume','feedback','restart','cancel','budget','references','reference-review'].includes(input.action)) throw automationError('Unknown workflow action.',400);
  if (typeof input.feedback !== 'undefined' && (typeof input.feedback !== 'string' || input.feedback.length > 6000)) throw automationError('Feedback must be text up to 6000 characters.',400);
  if (input.adoptCondition !== undefined && (typeof input.adoptCondition !== 'string' || input.adoptCondition.length > 4000)) throw automationError('Invalid condition description.',400);
  if(input.cohortChoice!==undefined&&(!input.cohortChoice||typeof input.cohortChoice.datasetId!=='string'||typeof input.cohortChoice.groupId!=='string'||input.cohortChoice.datasetId.length>150||input.cohortChoice.groupId.length>100))throw automationError('Invalid experiment cohort.',400);
  const currentBrief = await getProjectIntake(projectId);
  return withTransaction(async db => {
    await automationProject(projectId, db);
    const row = (await db.query('SELECT * FROM research_automation_runs WHERE id=$1 AND project_id=$2 FOR UPDATE',[id,projectId])).rows[0];
    if (!row || row.revision !== input.expectedRevision) throw automationError('Workflow changed. Refresh before continuing.');
    if (row.status==='cancelled'||row.status==='completed'&&input.action!=='reference-review') throw automationError('This workflow is finished. Start a new workflow.');
    const current=(await db.query('SELECT version FROM research_project_intakes WHERE project_id=$1 FOR SHARE',[projectId])).rows[0];
    if((current?.version||0)!==currentBrief.version)throw automationError('The brief changed during this operation. Refresh and retry.');
    const previousStatus = row.status;
    if (input.action === 'pause') {row.status='paused'; row.checkpoint.pausedStatus=previousStatus;}
    else if (input.action === 'cancel') row.status='cancelled';
    else {
      if (automationHash(briefValues(currentBrief)) !== automationHash(briefValues(row.brief)) && input.action !== 'restart') throw automationError('The brief changed. Restart from the updated brief; earlier results will be archived.');
      if (input.action === 'restart') {
        if(!currentBrief.canStart||!currentBrief.fields.background||!currentBrief.fields.constraints)throw automationError('Complete the goal, prior results and constraints before restarting.',400);
        await event(db,id,'superseded',{brief:row.brief,steps:row.steps,feedback:row.feedback,checkpoint:row.checkpoint});
        row.brief=currentBrief; row.stage='reaction-types'; row.steps={}; row.checkpoint={}; row.feedback=[];
      } else if(input.action==='reference-review'){
        if(row.status!=='completed'||!row.settings.requiredCandidates?.length||!input.feedback?.trim())throw automationError('Provide a clarification for a completed reference review.',400);
        const ids=input.referenceIds;
        if(!Array.isArray(ids)||!ids.length||ids.length>120||new Set(ids).size!==ids.length||ids.some(id=>!row.settings.requiredCandidates.some(r=>r.id===id)))throw automationError('Select existing reference entries to reassess.',400);
        await event(db,id,'reference-review-revised',{result:row.steps.substrates,referenceIds:ids});
        row.checkpoint={referenceReviewBase:row.steps.substrates,referenceReviewIds:ids};
        row.feedback.push({id:crypto.randomUUID(),stage:'substrates',text:input.feedback.trim(),referenceIds:ids,createdAt:new Date().toISOString()});
        delete row.steps.substrates;row.stage='substrates';
        row.settings=automationSettings({...row.settings,maxCalls:Math.min(30,Math.max(row.settings.maxCalls,row.calls+1+Math.ceil(ids.length/8)))});
      } else if (input.action === 'feedback') {
        if (row.status === 'running') throw automationError('Pause the workflow before changing its inputs.');
        if (!input.feedback?.trim() && !input.adoptCondition?.trim() && input.provisional !== true && !input.cohortChoice) throw automationError('Provide feedback or adopt a condition.',400);
        if ((input.adoptCondition?.trim() || input.provisional === true || input.cohortChoice) && row.stage !== 'conditions') throw automationError('Condition adoption belongs to the condition stage.',400);
        if(row.checkpoint.partialResult||row.steps[row.stage])await event(db,id,'stage-revised',{stage:row.stage,result:row.checkpoint.partialResult||row.steps[row.stage]});
        row.feedback.push({id:crypto.randomUUID(),stage:row.stage,text:input.feedback?.trim() || '',adoptCondition:input.adoptCondition?.trim() || '',provisional:input.provisional === true,cohortChoice:input.cohortChoice||null,createdAt:new Date().toISOString()});
        const feedbackBase=(input.adoptCondition?.trim()||input.provisional===true)&&row.stage==='conditions'?row.steps.conditions:null;
        delete row.steps[row.stage]; row.checkpoint=feedbackBase?{feedbackBase}:{};
      } else if(input.action==='references'){
        if(row.status==='running'||row.stage==='substrates')throw automationError('Pause before the substrate stage to attach reference candidates.',400);
        row.settings=automationSettings({...row.settings,requiredCandidates:input.requiredCandidates,maxCalls:Math.max(row.settings.maxCalls,6+Math.ceil((input.requiredCandidates?.length||0)/8))});
        await event(db,id,'reference-candidates-supplied',{references:row.settings.requiredCandidates,authority:'researcher-supplied; not independently discovered'});
        row.checkpoint.pausedStatus=previousStatus;
      } else if (input.action === 'budget') {
        if (row.status === 'running') throw automationError('Pause before changing the budget.');
        const next = automationSettings({...row.settings,maxCalls:input.maxCalls});
        if (next.maxCalls <= row.settings.maxCalls) throw automationError('Choose a larger model-call limit.',400);
        row.settings=next;
      } else if (row.status !== 'paused' && row.status !== 'failed' && !['interrupted-call','inputs-changed','error'].includes(row.gate?.kind)) {
        throw automationError('Provide the requested feedback or upload the missing material.');
      }
      if(input.action==='resume'&&row.gate?.kind==='inputs-changed'){await event(db,id,'inputs-refreshed',{checkpoint:row.checkpoint});row.checkpoint={};}
      if (row.checkpoint.inflight) {await event(db,id,'interrupted-call-retry',{key:row.checkpoint.inflight}); delete row.checkpoint.inflight;}
      row.status = ['resume','references'].includes(input.action) && ['awaiting-input','awaiting-results'].includes(row.checkpoint.pausedStatus) ? row.checkpoint.pausedStatus : 'queued';
      delete row.checkpoint.pausedStatus;
      if (row.status === 'queued') row.gate=null;
    }
    const saved = (await db.query(`UPDATE research_automation_runs SET status=$3,stage=$4,brief=$5,steps=$6,checkpoint=$7,feedback=$8,gate=$9,settings=$10,
      revision=revision+1,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND project_id=$2 RETURNING *`,
    [id,projectId,row.status,row.stage,row.brief,row.steps,row.checkpoint,JSON.stringify(row.feedback),row.gate,row.settings])).rows[0];
    await event(db,id,input.action,{from:previousStatus,status:row.status,feedback:input.action==='feedback'?row.feedback.at(-1):null});
    return publicAutomation(saved);
  });
}
export async function claimAutomation() {
  return withTransaction(async db => {
    // Never silently repeat a model call whose response was lost on a crash.
    const interrupted=await db.query(`UPDATE research_automation_runs SET status='awaiting-input',gate=jsonb_build_object('kind','interrupted-call','questions',jsonb_build_array(CASE WHEN settings->>'language'='en' THEN 'A model call was interrupted. Resume explicitly to retry; the previous call may have incurred cost.' ELSE '模型调用已中断，请确认后继续；上次调用可能已产生费用。' END)),lease_token=NULL,lease_until=NULL,revision=revision+1,updated_at=NOW() WHERE status='running' AND lease_until<NOW() AND checkpoint ? 'inflight' RETURNING id,checkpoint->>'inflight' AS phase`);
    for(const row of interrupted.rows)await event(db,row.id,'interrupted-call',{phase:row.phase});
    const row=(await db.query(`SELECT r.* FROM research_automation_runs r JOIN projects p ON p.id=r.project_id JOIN research_programs g ON g.id=p.program_id
      WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND (r.status='queued' OR (r.status='running' AND r.lease_until<NOW()))
      ORDER BY r.updated_at FOR UPDATE OF r SKIP LOCKED LIMIT 1`)).rows[0];
    if (!row) return null;
    return (await db.query("UPDATE research_automation_runs SET status='running',lease_token=$2,lease_until=NOW()+INTERVAL '90 seconds',updated_at=NOW() WHERE id=$1 RETURNING *",[row.id,crypto.randomUUID()])).rows[0];
  });
}
async function lease(db,run) {
  await automationProject(run.project_id, db);
  const row=(await db.query("SELECT * FROM research_automation_runs WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>NOW() FOR UPDATE",[run.id,run.lease_token])).rows[0];
  if (!row) throw automationError('Workflow stopped or lease expired.');
  return row;
}
export async function heartbeatAutomation(run) {
  const r=await query(`UPDATE research_automation_runs r SET lease_until=NOW()+INTERVAL '90 seconds' FROM projects p,research_programs g WHERE r.id=$1 AND r.lease_token=$2 AND r.status='running' AND p.id=r.project_id AND g.id=p.program_id AND p.status='active' AND g.status='active' RETURNING r.id`,[run.id,run.lease_token]);
  return !!r.rowCount;
}
export async function saveAutomationCheckpoint(run,checkpoint) {
  return withTransaction(async db => {await lease(db,run);await db.query('UPDATE research_automation_runs SET checkpoint=$2,updated_at=NOW() WHERE id=$1',[run.id,checkpoint]);});
}
export async function reserveAutomationCall(run,checkpoint) {
  return withTransaction(async db => {
    const row=await lease(db,run);
    if (row.calls >= row.settings.maxCalls || row.reserved_tokens + 24000 > row.settings.maxTokens) throw Object.assign(automationError('Model budget reached.'),{code:'AUTOMATION_BUDGET'});
    await db.query('UPDATE research_automation_runs SET checkpoint=$2,calls=calls+1,reserved_tokens=reserved_tokens+24000 WHERE id=$1',[run.id,checkpoint]);
  });
}
export async function finishAutomationStage(run,result,outcome) {
  return withTransaction(async db => {
    const row=await lease(db,run);
    const intake=(await db.query('SELECT fields FROM research_project_intakes WHERE project_id=$1 FOR SHARE',[run.project_id])).rows[0];
    if(intake&&automationHash(briefValues({fields:intake.fields}))!==automationHash(briefValues(run.brief)))throw Object.assign(automationError('The brief changed. Restart to use the new scope.'),{code:'BRIEF_CHANGED'});
    row.steps[run.stage]=result;
    await event(db,run.id,'stage-saved',{stage:run.stage,status:outcome.status,result});
    await db.query(`UPDATE research_automation_runs SET steps=$2,status=$3,stage=$4,gate=$5,checkpoint='{}',lease_token=NULL,lease_until=NULL,revision=revision+1,updated_at=NOW() WHERE id=$1`,
      [run.id,row.steps,outcome.status,outcome.stage || run.stage,outcome.gate || null]);
  });
}
export async function stopAutomation(run,gate,status='awaiting-input') {
  return withTransaction(async db => {
    await lease(db,run);
    await db.query('UPDATE research_automation_runs SET status=$2,gate=$3,lease_token=NULL,lease_until=NULL,revision=revision+1,updated_at=NOW() WHERE id=$1',[run.id,status,gate]);
    await event(db,run.id,'stopped',{stage:run.stage,gate});
  });
}
export async function automationMaterialVersion(projectId) {
  const documents=(await query(`SELECT d.id,d.sha256,d.status,d.lifecycle_status FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id WHERE l.project_id=$1 ORDER BY d.id`,[projectId])).rows;
  const datasets=(await query('SELECT id,sha256 FROM mcp_datasets WHERE project_id=$1 ORDER BY id',[projectId])).rows;
  return {documents:automationHash(documents),datasets:automationHash(datasets)};
}
export async function wakeAutomationInputs() {
  const runs=(await query("SELECT * FROM research_automation_runs WHERE status IN ('awaiting-results','awaiting-input') AND gate->>'kind' IN ('results','literature') ORDER BY updated_at")).rows;
  for (const run of runs) {
    const current=await automationMaterialVersion(run.project_id),old=run.steps[run.stage]?.materials;
    const kind=run.gate.kind === 'results' ? 'datasets' : 'documents';
    if (!old || current[kind] === old[kind]) continue;
    await withTransaction(async db => {
      const r=await db.query("UPDATE research_automation_runs SET status='queued',checkpoint='{}',gate=NULL,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$2 AND status=$3 RETURNING id",[run.id,run.revision,run.status]);
      if (r.rowCount) await event(db,run.id,'material-arrived',{kind,previous:run.steps[run.stage],materials:current});
    });
  }
}
