import crypto from 'node:crypto';
import { query, withTransaction } from './database.mjs';
import {appendActivity} from './research-activity-repository.mjs';

const makeId=prefix=>`${prefix}-${crypto.randomUUID()}`;
const targets={project:'projects',program:'research_programs'};
function tableFor(kind){if(!targets[kind])throw new Error('Unknown recycle bin item');return targets[kind];}
const snapshot=row=>({status:row.status,archivedAt:row.archived_at,archivedBy:row.archived_by});

export async function listRecycleBin() {
  const [programs,projects]=await Promise.all([
    query(`SELECT p.id,p.name,p.deleted_at,COUNT(c.id)::int AS project_count
      FROM research_programs p LEFT JOIN projects c ON c.program_id=p.id AND c.deletion_batch_id=p.deletion_batch_id
      WHERE p.deleted_at IS NOT NULL GROUP BY p.id ORDER BY p.deleted_at DESC`),
    query(`SELECT p.id,p.name,p.program_id,g.name AS program_name,p.deleted_at,g.deleted_at IS NOT NULL AS parent_deleted
      FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.deleted_at IS NOT NULL ORDER BY p.deleted_at DESC`),
  ]);
  return {programs:programs.rows.map(r=>({id:r.id,name:r.name,deletedAt:r.deleted_at.toISOString(),projectCount:r.project_count})),projects:projects.rows.map(r=>({id:r.id,name:r.name,programId:r.program_id,programName:r.program_name,deletedAt:r.deleted_at.toISOString(),parentDeleted:r.parent_deleted}))};
}

async function programEvent(client,programId,type,detail,payload) {
  await client.query(`INSERT INTO research_program_events(id,program_id,occurred_at,type,title,detail,actor_type,payload)
    VALUES($1,$2,NOW(),$3,$3,$4,'researcher',$5::jsonb)`,[makeId('PGE'),programId,type,detail,JSON.stringify(payload)]);
}
async function projectEvent(client,p,type,payload) {
  await client.query(`INSERT INTO audit_events(id,project_id,cycle,occurred_at,type,title,detail,entity_type,entity_id,actor_type,payload)
    VALUES($1,$2,$3,NOW(),$4,$4,$5,'project',$2,'researcher',$6::jsonb)`,[makeId('EVT'),p.id,p.cycle,type,`${p.name}: ${type}`,JSON.stringify(payload)]);
}
async function cancelQueuedWork(client,projectIds) {
  // Acquire Job rows before Project rows, matching final chat publication order.
  const cancelled=await client.query(`UPDATE research_chat_jobs SET cancel_requested=TRUE,state='cancelled',phase='cancelled',
    lease_token=NULL,lease_until=NULL,resume_state=NULL,budget_request=NULL,updated_at=NOW(),execution_ended_at=NOW() WHERE project_id=ANY($1::text[]) AND state IN ('queued','running','awaiting-budget') RETURNING id,activity_attempt`,[projectIds]);
  for(const j of cancelled.rows)await appendActivity(client,j.id,j.activity_attempt,'cancelled','cancelled',{reasonCode:'project-deleted'});
  const jobs=await client.query(`SELECT j.* FROM agent_recovery_jobs j JOIN agent_runs r ON r.id=j.run_id
    WHERE r.project_id=ANY($1::text[]) AND j.status IN ('pending','leased','running') FOR UPDATE OF j`,[projectIds]);
  for(const job of jobs.rows){
    await client.query(`UPDATE agent_recovery_jobs SET status='cancelled',lease_token=NULL,lease_owner=NULL,
      lease_expires_at=NULL,heartbeat_at=NULL,updated_at=NOW(),completed_at=NOW() WHERE id=$1`,[job.id]);
    await client.query(`INSERT INTO agent_recovery_job_events(id,job_id,run_id,event_type,from_status,to_status,attempt_number,reason_code,payload)
      VALUES($1,$2,$3,'cancelled',$4,'cancelled',$5,'PROJECT_MOVED_TO_RECYCLE_BIN','{}')`,[makeId('JEV'),job.id,job.run_id,job.status,job.attempt_count]);
  }
}

export async function moveToRecycleBin(kind,id,{confirmed=false}={}) {
  tableFor(kind);
  if(confirmed!==true)throw new Error('Confirm moving this item to the recycle bin');
  if(kind==='project'&&id==='PRJ-PUBLIC-001'||kind==='program'&&id==='PRG-CHEMISTRY-001')throw new Error('默认研究计划和公共演示项目不能删除。');
  return withTransaction(async client=>{
    // Serialize lifecycle operations without disabling any ledger protection.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
    const item=(await client.query(`SELECT * FROM ${tableFor(kind)} WHERE id=$1`,[id])).rows[0];
    if(!item)throw new Error('Project or program not found');
    if(item.deleted_at)return {deleted:true,recoverable:true,id,kind};
    const projectIds=kind==='project'?[id]:(await client.query('SELECT id FROM projects WHERE program_id=$1 AND deleted_at IS NULL',[id])).rows.map(r=>r.id);
    await cancelQueuedWork(client,projectIds);
    const parentId=kind==='project'?item.program_id:id;
    const parent=(await client.query('SELECT * FROM research_programs WHERE id=$1 FOR UPDATE',[parentId])).rows[0];
    if(!parent)throw new Error('Research program not found');
    const rows=kind==='project'?(await client.query('SELECT * FROM projects WHERE id=$1 FOR UPDATE',[id])).rows:
      (await client.query('SELECT * FROM projects WHERE program_id=$1 AND deleted_at IS NULL ORDER BY id FOR UPDATE',[id])).rows;
    // Include Projects created before the parent lock was acquired.
    await cancelQueuedWork(client,rows.filter(p=>!projectIds.includes(p.id)).map(p=>p.id));
    const batch=makeId('DEL');
    for(const p of rows){
      if(p.id==='PRJ-PUBLIC-001')throw new Error('Public simulation sandbox is protected');
      await client.query(`UPDATE projects SET deleted_at=NOW(),deletion_batch_id=$2,pre_delete_state=$3::jsonb,
        status='archived',archived_at=COALESCE(archived_at,NOW()),archived_by='researcher',updated_at=NOW() WHERE id=$1`,[p.id,batch,JSON.stringify(snapshot(p))]);
      await projectEvent(client,p,'project-trashed',{batch,previousStatus:p.status,recoverable:true});
    }
    if(kind==='program')await client.query(`UPDATE research_programs SET deleted_at=NOW(),deletion_batch_id=$2,pre_delete_state=$3::jsonb,
      status='archived',archived_at=COALESCE(archived_at,NOW()),archived_by='researcher',updated_at=NOW() WHERE id=$1`,[id,batch,JSON.stringify(snapshot(parent))]);
    await programEvent(client,parentId,kind==='program'?'program-trashed':'project-trashed','Moved to the recycle bin; research records and original files are retained.',{id,kind,batch,projectCount:rows.length});
    return {deleted:true,recoverable:true,id,kind,projectCount:rows.length};
  });
}

export async function restoreFromRecycleBin(kind,id) {
  tableFor(kind);
  return withTransaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
    const item=(await client.query(`SELECT * FROM ${tableFor(kind)} WHERE id=$1`,[id])).rows[0];
    if(!item?.deleted_at)throw new Error('Item not found in recycle bin');
    const parentId=kind==='project'?item.program_id:id;
    const parent=(await client.query('SELECT * FROM research_programs WHERE id=$1 FOR UPDATE',[parentId])).rows[0];
    if(kind==='project'&&parent.deleted_at)throw new Error('请先恢复所属研究计划，再恢复这个项目。');
    if(kind==='program')await client.query(`UPDATE research_programs SET status=pre_delete_state->>'status',
      archived_at=(pre_delete_state->>'archivedAt')::timestamptz,archived_by=pre_delete_state->>'archivedBy',
      deleted_at=NULL,deletion_batch_id=NULL,pre_delete_state=NULL,updated_at=NOW() WHERE id=$1`,[id]);
    const rows=(await client.query(`SELECT * FROM projects WHERE ${kind==='project'?'id=$1':'program_id=$1 AND deletion_batch_id=$2'} AND deleted_at IS NOT NULL ORDER BY id FOR UPDATE`,kind==='project'?[id]:[id,item.deletion_batch_id])).rows;
    for(const p of rows){
      await client.query(`UPDATE projects SET status=CASE WHEN $2 THEN 'archived' ELSE pre_delete_state->>'status' END,
        archived_at=CASE WHEN $2 THEN archived_at ELSE (pre_delete_state->>'archivedAt')::timestamptz END,
        archived_by=CASE WHEN $2 THEN archived_by ELSE pre_delete_state->>'archivedBy' END,
        deleted_at=NULL,deletion_batch_id=NULL,pre_delete_state=NULL,updated_at=NOW() WHERE id=$1`,[p.id,kind==='project'&&parent.status!=='active']);
      await projectEvent(client,p,'project-restored-from-trash',{previousDeletionBatch:p.deletion_batch_id});
    }
    await programEvent(client,parentId,kind==='program'?'program-restored-from-trash':'project-restored-from-trash','Restored from the recycle bin. Cancelled tasks are not restarted automatically.',{id,kind,projectCount:rows.length});
    return {restored:true,id,kind,projectCount:rows.length};
  });
}
