import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {createWorkspaceExperimentDraftWithClient} from './workspace-experiment-repository.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
async function selectionContext(client,projectId){
 const project=(await client.query('SELECT p.id,p.name,p.objective,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];if(!project)throw new Error('Project not found');
 const hypotheses=(await client.query("SELECT id,title,statement,current_version AS version,status FROM hypotheses WHERE project_id=$1 AND status<>'retired' ORDER BY updated_at DESC,id LIMIT 100",[projectId])).rows;
 const evidence=(await client.query('SELECT e.id,e.title,e.summary,e.source_type,e.evidence_basis,e.provenance,e.available_to_system_at FROM evidence_records e WHERE e.project_id=$1 AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id) ORDER BY e.recorded_at DESC,e.id LIMIT 300',[projectId])).rows;
 const lineage=await currentRecordSources(client,projectId,evidence.map(e=>e.id));
 for(const e of evidence){const checked=lineage.checks.find(c=>c.id===e.id);e.sourceAvailable=checked?.sourceAvailable!==false;e.sourceVerification=checked?.verification;e.sourceReason=checked?.reason;e.sourceFingerprint=checked?.sourceFingerprint;}
 const links=(await client.query('SELECT hypothesis_id,evidence_id,relationship FROM current_hypothesis_evidence_links WHERE project_id=$1 ORDER BY hypothesis_id,evidence_id,relationship',[projectId])).rows;
 const goal=(await client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[projectId])).rows[0]||null;
 return {project,hypotheses,evidence,links,goal,contextHash:experimentHash({project,hypotheses,evidence,links,goal}),editable:project.status==='active'&&project.program_status==='active'&&project.mode!=='public-sandbox'};
}
export async function getResearchRecordSelection(projectId){
 const c=await selectionContext({query},projectId),plans=(await query("SELECT r.id AS selection_id,p.id AS plan_id,r.reviewed_content->>'objective' AS objective,r.created_at FROM research_proposal_reviews r JOIN research_experiment_plans p ON p.review_id=r.id WHERE r.project_id=$1 AND r.origin='record-selection' ORDER BY r.created_at DESC LIMIT 30",[projectId])).rows;
 return {...c,plans};
}
export async function prepareRecordDrivenPlan(projectId,payload){
 const validIds=(v,max)=>Array.isArray(v)&&v.length>0&&v.length<=max&&new Set(v).size===v.length&&v.every(s=>typeof s==='string'&&s.length>0&&s.length<=200);
 if(!payload||!validIds(payload.hypothesisIds,4)||!validIds(payload.evidenceIds,24)||typeof payload.objective!=='string'||!payload.objective.trim()||payload.objective.length>2000||typeof payload.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||!scanForSensitiveData(payload).safe)throw new Error('请选择当前假设和依据，并明确本轮要解决的问题。');
 const selectionId=await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const p=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rows[0];if(!p)throw new Error('Select an active research project');
  const prior=(await client.query('SELECT * FROM research_proposal_reviews WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(prior){if(prior.request_hash!==experimentHash(payload))throw new Error('同一整理请求不能改变内容。');return prior.id;}
  const c=await selectionContext(client,projectId);if(c.contextHash!==payload.contextHash)throw new Error('项目记录已变化，请刷新并核对选择。');
  const hypotheses=[...payload.hypothesisIds].sort().map(id=>c.hypotheses.find(h=>h.id===id)),evidence=[...payload.evidenceIds].sort().map(id=>c.evidence.find(e=>e.id===id));
  if(hypotheses.some(h=>!h)||evidence.some(e=>!e))throw new Error('选择的记录不属于当前项目，或已被替代。');
  if(evidence.some(e=>!e.sourceAvailable))throw new Error('所选依据的原始来源已失效，请先恢复或重新核对来源。历史记录仍保留。');
  const objective=payload.objective.trim(),selection={objective,hypotheses,evidence,goal:c.goal};
  const proposalId=`RECORDS-${experimentHash(selection)}`,existing=(await client.query('SELECT id FROM research_proposal_reviews WHERE project_id=$1 AND proposal_id=$2',[projectId,proposalId])).rows[0];if(existing)return existing.id;
  const result=(await client.query('SELECT provenance FROM current_experiment_results WHERE project_id=$1 AND evidence_id=ANY($2::text[]) ORDER BY recorded_at DESC LIMIT 1',[projectId,payload.evidenceIds])).rows[0];
  const methods=result?.provenance.measurementInput?.metrics||[],metrics=methods.map(m=>{const checked=result.provenance.measurementAnalysis.checks.find(c=>c.metricName===m.name);return {name:m.name,basis:checked?.basis||'other',unit:m.unit,method:checked?.usable?m.method:'',calibration:checked?.usable?m.calibration:'',goal:'discriminate',target:''};});
  const experiment={objective,strategy:'conceptual',strategyRationale:'根据已选正式假设与依据整理下一批草稿；具体设计尚需核对。',researchMode:'undetermined',modeRationale:'',design:null,controls:[],metrics,decisionCriteria:hypotheses.map(h=>({hypothesisId:h.id,observation:'',interpretation:'inconclusive',reason:''})),prerequisites:['补全可区分解释的观察、试验组、对照与停止条件。'],stopConditions:[],safetyBoundaries:[]};
  const row=(await client.query("INSERT INTO research_proposal_reviews(id,project_id,job_id,proposal_id,request_id,request_hash,source_snapshot,reviewed_content,records,reason,origin) VALUES($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,'record-selection') RETURNING *",[`RSEL-${crypto.randomUUID()}`,projectId,proposalId,payload.requestId,experimentHash(payload),{origin:'formal-records',selection,proposal:{experiment,hypotheses:[]}}, {objective,authority:'existing formal records selected for planning; no new scientific approval'}, {hypotheses:hypotheses.map(h=>({draftId:h.id,recordId:h.id})),evidence:evidence.map(e=>({recordId:e.id}))},'从现有正式记录整理实验草稿，未新建科学结论或批准实验。'])).rows[0];
  await createWorkspaceExperimentDraftWithClient(client,row);return row.id;
 });
 return {selectionId,...await getResearchRecordSelection(projectId)};
}
