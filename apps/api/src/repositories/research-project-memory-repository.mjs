import crypto from 'node:crypto';
import { scanForSensitiveData } from '@auto-r/agent';
import { query, withTransaction } from './database.mjs';
import { syncIntakeFromMemory } from './project-intake-repository.mjs';
import { clean, excerpt, memorySearchTerms, relevance, selectProjectMemories,selectProgramExperiences,protectedProjectMemoryBinding, MEMORY_CATEGORIES, MEMORY_TYPES } from './research-memory-policy.mjs';
import {checkProgramExperienceSources} from './program-chat-experience-sources.mjs';

const id=prefix=>`${prefix}-${crypto.randomUUID()}`;
const map=r=>({id:r.id,memoryId:r.memory_id,projectId:r.project_id,version:r.version,category:r.category,evidenceType:r.evidence_type,status:r.status,content:r.content,sourceRefs:r.source_refs,sourceJobId:r.source_job_id,previousVersionId:r.previous_version_id,reuse:r.reuse_summary,createdBy:r.created_by,reason:r.reason,createdAt:r.created_at.toISOString()});
const latestSql=`SELECT DISTINCT ON (memory_id) * FROM research_project_memory_versions WHERE project_id=$1 ORDER BY memory_id,version DESC`;
async function project(client,projectId,writable=false) {
  const r=await client.query('SELECT p.id,p.program_id,p.name,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId]);
  if(!r.rowCount)throw new Error('Project not found');
  const p=r.rows[0];
  if(writable&&(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox'))throw new Error('Select an active research project');
  return p;
}
async function lock(client,projectId) {await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`chat-memory:${projectId}`]);}
export async function getProjectMemory(projectId,client={query}) {
  const p=await project(client,projectId);
  const [versions,experiences]=await Promise.all([
    client.query(latestSql,[projectId]),
    client.query(`SELECT e.*,v.source_refs,v.evidence_type,v.memory_id,v.version FROM research_program_chat_experiences e
      JOIN research_project_memory_versions v ON v.id=e.memory_version_id
      JOIN projects p ON p.id=e.origin_project_id
      JOIN research_programs g ON g.id=p.program_id
      WHERE e.program_id=$1 AND p.program_id=e.program_id AND g.status='active' AND v.status='active' AND p.status='active' AND p.mode<>'public-sandbox'
      AND NOT EXISTS(SELECT 1 FROM research_project_memory_versions newer WHERE newer.project_id=v.project_id AND newer.memory_id=v.memory_id AND newer.version>v.version)
      ORDER BY e.created_at DESC LIMIT 100`,[p.program_id]),
  ]);
  const cache=new Map(),checked=[];
  for(const r of experiences.rows){const e={id:r.id,originProjectId:r.origin_project_id,memoryId:r.memory_id,version:r.version,summary:r.summary,applicability:r.applicability,nonApplicability:r.non_applicability,counterexamples:r.counterexamples,evidenceType:r.evidence_type,sourceRefs:r.source_refs,createdAt:r.created_at.toISOString()};const proof=await checkProgramExperienceSources(client,e,cache);
    checked.push({...e,available:proof.available,sourceFingerprint:proof.fingerprint,sourceStatus:{available:proof.available,reasons:[...new Set(proof.checks.map(c=>c.reason))],authority:proof.authority},sourceRefs:r.origin_project_id===projectId?r.source_refs:r.source_refs.filter(s=>s.kind==='full-text').map(({quote,...source})=>source)});
  }
  return {projectId,programId:p.program_id,items:versions.rows.map(map).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),experiences:checked};
}
export async function getMemoryHistory(projectId,memoryId) {
  await project({query},projectId);
  const r=await query('SELECT * FROM research_project_memory_versions WHERE project_id=$1 AND memory_id=$2 ORDER BY version DESC',[projectId,memoryId]);
  if(!r.rowCount)throw new Error('Memory not found in this project');
  return {versions:r.rows.map(map)};
}
async function appendVersion(client,p,item,old,{jobId=null,createdBy='model'}={}) {
  if(item.reuse?.summary&&item.sourceRefs.some(s=>s.kind==='full-text')){
    const proof=await checkProgramExperienceSources(client,{originProjectId:p.id,evidenceType:item.evidenceType,sourceRefs:item.sourceRefs});
    item={...item,sourceRefs:item.sourceRefs.map(ref=>{const check=proof.checks.find(c=>c.id===ref.id);return ref.kind==='full-text'&&!ref.memorySourceFingerprint&&check?.available?{...ref,memorySourceFingerprint:check.fingerprint}:ref;})};
  }
  const version=(old?.version||0)+1,memoryId=old?.memoryId||id('PM');
  const r=await client.query(`INSERT INTO research_project_memory_versions
    (id,memory_id,project_id,version,category,evidence_type,status,content,source_refs,source_job_id,previous_version_id,reuse_summary,created_by,reason)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12::jsonb,$13,$14) RETURNING *`,
    [id('PMV'),memoryId,p.id,version,item.category,item.evidenceType,item.status,item.content,JSON.stringify(item.sourceRefs),jobId,old?.id||null,JSON.stringify(item.reuse||null),createdBy,item.reason]);
  const next=map(r.rows[0]);
  const reuse=item.reuse;
  // Project goals and hypothetical/simulated results never become cross-project experience.
  if(item.status==='active'&&['experiment','failure','decision'].includes(item.category)&&['user-confirmed','literature'].includes(item.evidenceType)
    &&reuse?.summary&&reuse.applicability.length&&reuse.nonApplicability.length&&reuse.counterexamples.length
    &&!JSON.stringify(reuse).includes(p.id)&&!JSON.stringify(reuse).includes(memoryId)
    &&!(p.name.length>=3&&JSON.stringify(reuse).includes(p.name))) {
    await client.query(`INSERT INTO research_program_chat_experiences(id,program_id,origin_project_id,memory_version_id,summary,applicability,non_applicability,counterexamples)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb)`,[id('PCE'),p.program_id,p.id,next.id,reuse.summary,JSON.stringify(reuse.applicability),JSON.stringify(reuse.nonApplicability),JSON.stringify(reuse.counterexamples)]);
  }
  return next;
}

// Called within the same lease-checked transaction that publishes the chat answer.
export async function applyChatMemoryUpdates(client,job,updates=[]) {
  if(!updates.length)return {written:0,conflicts:0};
  await lock(client,job.projectId);
  const p=await project(client,job.projectId,true);
  const rows=await client.query(latestSql,[p.id]);
  const current=rows.rows.map(map);let written=0,conflicts=0;
  for(const item of updates.slice(0,20)) {
    const old=item.memoryId?current.find(m=>m.memoryId===item.memoryId):null;
    if(item.memoryId&&(!old||old.version!==item.expectedVersion)) {conflicts++;continue;}
    if(old?.sourceJobId) {
      const origin=await client.query('SELECT sequence FROM research_chat_jobs WHERE id=$1',[old.sourceJobId]);
      if(Number(origin.rows[0]?.sequence)>job.sequence){conflicts++;continue;}
    }
    if(old?.createdBy==='researcher'&&job.createdAt&&old.createdAt>job.createdAt){conflicts++;continue;}
    if(current.some(m=>m.status==='retracted'&&m.content===item.content)){conflicts++;continue;}
    const duplicate=current.find(m=>m.category===item.category&&m.content===item.content&&m.status===item.status);
    if(duplicate && (duplicate.evidenceType===item.evidenceType||duplicate.evidenceType==='user-confirmed'))continue;
    const next=await appendVersion(client,p,item,old,{jobId:job.id});
    if(old?.sourceRefs.some(s=>s.kind==='project-brief-field')&&!item.sourceRefs.some(s=>s.kind==='project-brief-field'))await syncIntakeFromMemory(client,p.id,old,next);
    if(old)current.splice(current.indexOf(old),1);
    current.push(next);written++;
  }
  return {written,conflicts};
}
export async function reviseProjectMemory(projectId,memoryId,input) {
  if(!scanForSensitiveData(input).safe)throw new Error('Remove credentials from memory');
  return withTransaction(async client=>{
    await lock(client,projectId);
    const p=await project(client,projectId,true);
    const r=await client.query('SELECT * FROM research_project_memory_versions WHERE project_id=$1 AND memory_id=$2 ORDER BY version DESC LIMIT 1',[projectId,memoryId]);
    if(!r.rowCount)throw new Error('Memory not found in this project');
    const old=map(r.rows[0]);
    if(input.expectedVersion!==old.version)throw new Error('Memory changed. Refresh and review the latest version.');
    let next;
    if(input.action==='confirm') {
      if(old.evidenceType!=='user-reported'||old.status!=='active')throw new Error('Only an active reported observation can be confirmed');
      next={...old,evidenceType:'user-confirmed',reason:clean(input.reason,500)||'Researcher confirmed this observation'};
    } else {
      if(!['edit','retract'].includes(input.action))throw new Error('Unknown memory action');
      const content=input.action==='retract'?old.content:clean(input.content);
      const category=input.category||old.category,evidenceType=input.evidenceType||old.evidenceType;
      const status=input.action==='retract'?'retracted':input.status||'active';
      if(content.length<3||!MEMORY_CATEGORIES.includes(category)||!MEMORY_TYPES.includes(evidenceType)||!['active','resolved'].includes(status)&&status!=='retracted')throw new Error('Invalid memory edit');
      // Keep the original source in the previous version; a manual correction has its own provenance.
      next={category,evidenceType,status,content,reuse:null,sourceRefs:[{kind:'researcher-correction',id:old.id,quote:content,url:null,title:'Researcher correction'},...old.sourceRefs.filter(s=>s.kind==='project-brief-field')],reason:clean(input.reason,500)||'Researcher updated project memory'};
    }
    const saved=await appendVersion(client,p,next,old,{createdBy:'researcher'});
    await syncIntakeFromMemory(client,projectId,old,saved);
    return saved;
  });
}

export async function retrieveSharedChatContext(job,excludeJobIds=[]) {
  const board=await getProjectMemory(job.projectId),terms=memorySearchTerms(job.message);
  const [history,files,legacy]=await Promise.all([
    terms.length?query(`SELECT *, (SELECT COUNT(*) FROM unnest($4::text[]) term WHERE strpos(lower(message||' '||COALESCE(result->>'answer','')),term)>0) AS score
      FROM research_chat_jobs WHERE project_id=$1 AND sequence<$2 AND state='completed' AND NOT(id=ANY($3::text[]))
      AND (to_tsvector('simple',message||' '||COALESCE(result->>'answer','')) @@ plainto_tsquery('simple',$5)
        OR EXISTS(SELECT 1 FROM unnest($4::text[]) term WHERE strpos(lower(message||' '||COALESCE(result->>'answer','')),term)>0))
      ORDER BY score DESC,sequence DESC LIMIT 8`,[job.projectId,job.sequence,excludeJobIds,terms,job.message]):{rows:[]},
    terms.length?query(`SELECT id,filename FROM research_chat_files WHERE project_id=$1 AND NOT archived
      AND EXISTS(SELECT 1 FROM unnest($2::text[]) term WHERE strpos(lower(filename||' '||search_text),term)>0)
      ORDER BY (SELECT COUNT(*) FROM unnest($2::text[]) term WHERE strpos(lower(filename||' '||search_text),term)>0) DESC,created_at DESC LIMIT 12`,[job.projectId,terms]):{rows:[]},
    terms.length?query(`SELECT m.*,s.id AS session_id,(SELECT COUNT(*) FROM unnest($2::text[]) term WHERE strpos(lower(m.content),term)>0) AS score
      FROM agent_conversation_messages m JOIN research_chat_sessions s ON s.project_id=m.project_id AND s.includes_legacy
      WHERE m.project_id=$1 AND m.message_type IN ('request','supervisor-request','supervisor-response')
      AND EXISTS(SELECT 1 FROM unnest($2::text[]) term WHERE strpos(lower(m.content),term)>0)
      ORDER BY score DESC,m.created_at DESC LIMIT 4`,[job.projectId,terms]):{rows:[]},
  ]);
  const relatedHistory=[...history.rows,...legacy.rows.map(r=>({...r,message:r.role==='researcher'?r.content:'',result:{answer:r.role==='harness'?r.content:''},attachment_ids:[]}))]
    .sort((a,b)=>Number(b.score)-Number(a.score)).slice(0,8)
    .map(r=>({id:r.id,sessionId:r.session_id,message:excerpt(r.message,terms,1200),answer:excerpt(r.result?.answer,terms,1800),attachmentIds:r.attachment_ids,createdAt:r.created_at.toISOString(),url:`/v2/workspace?projectId=${encodeURIComponent(job.projectId)}&programId=${encodeURIComponent(board.programId)}&sessionId=${encodeURIComponent(r.session_id)}#chat-${encodeURIComponent(r.id)}`}));
  return {
    projectMemory:selectProjectMemories(board.items,job.message),
    projectConstraintBinding:protectedProjectMemoryBinding(board.items),
    retractedNotes:board.items.filter(m=>m.status==='retracted').sort((a,b)=>relevance(b.content,terms)-relevance(a.content,terms)).slice(0,10).map(m=>({memoryId:m.memoryId,content:m.content.slice(0,500)})),
    relatedHistory,
    relatedFileIds:[...new Set([...files.rows.map(f=>f.id),...relatedHistory.flatMap(h=>h.attachmentIds)])],
    programExperiences:selectProgramExperiences(board.experiences,job.projectId,job.message)
      // Cross-project context carries generalized lessons and public literature refs, never raw chats.
      .map(({sourceRefs,...e})=>({...e,sourceRefs:sourceRefs.filter(s=>s.kind==='full-text').map(({quote,...s})=>s)})),
    totalMemoryItems:board.items.filter(m=>m.status!=='retracted').length,
  };
}
export async function verifyProjectMemoryConstraints(projectId,binding,client={query},{lockSource=false}={}){
 if(!binding)return;
 if(lockSource)await lock(client,projectId);
 const current=protectedProjectMemoryBinding((await client.query(latestSql,[projectId])).rows.map(map));
 if(binding.version!==current.version||binding.count!==current.count||binding.hash!==current.hash)throw Object.assign(new Error('项目目标或约束已更新，请重试后按当前记忆重新生成回答。'),{code:'PROJECT_MEMORY_CHANGED'});
}
export async function getProtectedProjectMemory(projectId,client={query}){
 await project(client,projectId);
 const items=(await client.query(latestSql,[projectId])).rows.map(map).filter(m=>m.status==='active'&&['goal','constraint'].includes(m.category));
 return {items:items.map(({id,memoryId,version,category,evidenceType,status,content})=>({id,memoryId,version,category,evidenceType,status,content})),binding:protectedProjectMemoryBinding(items)};
}
export async function verifyProgramChatExperiences(projectId,references,client={query},{lockSources=false}={}){
 if(!references?.length)return;
 if(lockSources){
  const origins=(await client.query('SELECT DISTINCT origin_project_id FROM research_program_chat_experiences WHERE id=ANY($1::text[])',[references.map(r=>r.id)])).rows.map(r=>r.origin_project_id);
  for(const id of [...new Set([projectId,...origins])].sort())await lock(client,id);
  await client.query('SELECT id FROM projects WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE',[[projectId,...origins]]);
 }
 const board=await getProjectMemory(projectId,client);
 for(const ref of references){const current=board.experiences.find(e=>e.id===ref.id&&e.originProjectId!==projectId);if(!current?.available||current.version!==ref.version||current.sourceFingerprint!==ref.sourceFingerprint)throw Object.assign(new Error('跨项目经验的原记忆或来源已变化，请重试并重新读取当前经验。'),{code:'PROGRAM_EXPERIENCE_CHANGED'});}
}
