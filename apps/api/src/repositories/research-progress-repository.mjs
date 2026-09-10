import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {RESEARCH_PROGRESS_CONTRACT,progressHash,validateResearchProgress,presentResearchProgress,researchProgressSourceIds} from '../services/research-progress-policy.mjs';
async function context(client,projectId,writable=false,sourceIds=[]){
  const p=(await client.query('SELECT p.id,p.name,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
  if(!p)throw new Error('Project not found');if(writable&&(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox'))throw new Error('Select an active research project');
  const selected=kind=>sourceIds.filter(id=>id.startsWith(kind+':')).map(id=>id.split(':')[1]).slice(0,100);
  const intake=await client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[projectId]);
  const canonical=await client.query('SELECT id,current_version,objective,scope,exclusions,success_criteria,research_mode FROM research_briefs WHERE project_id=$1',[projectId]);
  const evidence=await client.query('SELECT id,to_jsonb(e) AS record FROM evidence_records e WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,recorded_at DESC,id LIMIT 100',[projectId,selected('evidence')]);
  const hypotheses=await client.query('SELECT id,title,statement,status,current_version FROM hypotheses WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,updated_at DESC,id LIMIT 100',[projectId,selected('hypothesis')]);
  const results=await client.query('SELECT id,experiment_id,summary,hypothesis_outcome,recorded_at FROM experiment_result_records WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,recorded_at DESC,id LIMIT 100',[projectId,selected('result')]);
  const jobs=await client.query("SELECT id,result->'citations' AS citations,result->'analysisNotebook'->'facts' AS facts FROM research_chat_jobs WHERE project_id=$1 AND state='completed' AND result IS NOT NULL ORDER BY (id=ANY($2::text[])) DESC,sequence DESC LIMIT 100",[projectId,selected('citation')]);
  const counts=await client.query('SELECT (SELECT COUNT(*)::int FROM evidence_records WHERE project_id=$1) AS evidence,(SELECT COUNT(*)::int FROM hypotheses WHERE project_id=$1) AS hypotheses,(SELECT COUNT(*)::int FROM experiment_result_records WHERE project_id=$1) AS "experimentResults"',[projectId]);
  const linked=new Set((await client.query("SELECT d.id FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id WHERE l.project_id=$1 AND d.lifecycle_status='active'",[projectId])).rows.map(d=>d.id));
  const sourceOptions=[...evidence.rows.map(e=>({id:`evidence:${e.id}`,kind:'evidence',recordId:e.id,basis:e.record.evidence_basis==='observed'?'observed':e.record.source_type==='literature'?'literature':'unreviewed',label:e.record.title||e.record.summary||e.id})),...hypotheses.rows.filter(h=>h.status!=='retired').map(h=>({id:`hypothesis:${h.id}`,kind:'formal-hypothesis',recordId:h.id,basis:'hypothesis',label:h.title,version:h.current_version})),...results.rows.map(r=>({id:`result:${r.id}`,kind:'experiment-result',recordId:r.id,basis:'observed',label:r.summary,experimentId:r.experiment_id}))];
  for(const job of jobs.rows)for(const c of job.citations||[]){if(!linked.has(c.documentId))continue;const fact=(job.facts||[]).find(f=>f.sourceId===c.id&&f.quote&&c.text?.includes(f.quote));if(!fact)continue;sourceOptions.push({id:`citation:${job.id}:${c.id}`,kind:'literature-citation',basis:'literature',jobId:job.id,sourceId:c.id,documentId:c.documentId,label:c.title,quote:fact.quote,pages:fact.pages||c.pages,url:`/api/projects/${projectId}/literature/${c.documentId}/file#page=${(fact.pages||c.pages||[c.pageNumber])[0]}`});}
  const formal=canonical.rows[0];
  const fallback=formal?Object.fromEntries(Object.entries({question:formal.objective,objects:formal.scope.join('\n'),constraints:formal.exclusions.join('\n'),successCriteria:formal.success_criteria.join('\n')}).map(([key,value])=>[key,{value,basis:'research-brief'}])):{};
  const brief={version:intake.rows[0]?.version||0,formalVersion:formal?.current_version||0,fields:intake.rows[0]?.fields||fallback};
  const contextHash=progressHash({briefVersion:brief.version,formalBrief:formal||null,fields:brief.fields,counts:counts.rows[0],evidence:evidence.rows.map(e=>e.id).sort(),hypotheses:hypotheses.rows.map(h=>[h.id,h.current_version,h.status]).sort(),results:results.rows.map(r=>r.id).sort()});
  return {project:p,brief,contextHash,sourceOptions,formalRecords:counts.rows[0]};
}
export async function getResearchProgress(projectId){const row=(await query('SELECT * FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0];const c=await context({query},projectId,false,researchProgressSourceIds(row?.state));return presentResearchProgress(row,c);}
export async function getResearchProgressHistory(projectId){await context({query},projectId);return {versions:(await query('SELECT version,contract_version,context_hash,state,change_reason,actor,created_at FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 50',[projectId])).rows};}
export async function saveResearchProgress(projectId,input){
  if(JSON.stringify(input||{}).length>120000||!scanForSensitiveData(input).safe)throw new Error('Research-state input is too large or contains credentials');
  if(!input||!Number.isInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.contextHash!=='string'||typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>1000)throw new Error('Invalid research-state revision');
  return withTransaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
    const c=await context(client,projectId,true,researchProgressSourceIds(input.state)),requestHash=progressHash(input);
    const previous=(await client.query('SELECT * FROM research_progress_versions WHERE project_id=$1 AND request_id=$2',[projectId,input.requestId])).rows[0];
    if(previous){if(previous.request_hash!==requestHash)throw new Error('Revision request key already used for different content');return presentResearchProgress(previous,c);}
    const current=(await client.query('SELECT * FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0];
    if((current?.version||0)!==input.expectedVersion)throw new Error('Research state changed; reload before saving');
    if(c.contextHash!==input.contextHash)throw new Error('Brief or scientific records changed; review current context before saving');
    const state=validateResearchProgress(input.state,c.sourceOptions);
    const row=(await client.query('INSERT INTO research_progress_versions(project_id,version,contract_version,context_hash,state,change_reason,actor,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[projectId,input.expectedVersion+1,RESEARCH_PROGRESS_CONTRACT,c.contextHash,state,input.reason.trim(),'researcher',input.requestId,requestHash])).rows[0];
    return presentResearchProgress(row,c);
  });
}
