import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {workspaceExperimentMaterialState} from './workspace-experiment-repository.mjs';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
export const sourceReviewRelationsComplete=hypotheses=>hypotheses.every(h=>Number(h.unavailableEvidenceRelations||0)===0&&Number(h.omittedEvidenceRelations||0)===0&&Object.values(h.evidenceRelationCounts||{}).reduce((a,b)=>a+b,0)<=(h.evidenceRelations||[]).length);

async function view(client,projectId,versionId){
 const material=await workspaceExperimentMaterialState(client,projectId,versionId,{includeContext:true});
 if(!material.context)throw new Error('当前项目没有这份已批准方案。');
 const ids=material.records.experiments.map(e=>e.experimentId);
 const labels=(await client.query('SELECT id,title FROM evidence_records WHERE project_id=$1 AND id=ANY($2::text[])',[projectId,material.context.sourceRecords.map(s=>s.id)])).rows;
 const recorded=(await client.query('SELECT COUNT(*)::int AS n FROM experiment_result_records WHERE project_id=$1 AND experiment_id=ANY($2::text[])',[projectId,ids])).rows[0].n;
 const incompleteRelations=!sourceReviewRelationsComplete(material.context.hypotheses);
 const eligible=ids.length>0&&!material.sourceReview&&recorded===0&&material.sourcesAvailable&&material.changes.length>0&&material.changes.every(c=>c.previousBindingMissing&&c.knownContentChanged===false)&&!incompleteRelations;
 return {versionId,contextHash:material.hash,eligible,recordedResults:recorded,planned:ids.length,receipt:material.sourceReview,sources:material.context.sourceRecords.map(s=>({...s,title:labels.find(l=>l.id===s.id)?.title||s.id})),hypotheses:material.context.hypotheses.map(h=>({id:h.id,title:h.title,statement:h.statement,relations:h.evidenceRelations||[]})),reason:material.sourceReview?'该批次已有补审凭证。':recorded?'该批次已有结果，不能追溯补审。':eligible?'仅补充旧记录缺失的绑定；需要确认实验尚未执行。':'来源、原有内容或关联已有变化或未完整核对，请审阅新的实验方案。',context:material.context};
}
export async function getExperimentSourceReview(projectId,versionId){const {context,...result}=await view({query},projectId,versionId);return result;}
export async function confirmExperimentSourceReview(projectId,versionId,input){
 if(!input||Object.keys(input).some(k=>!['contextHash','requestId','reason','researcherConfirmed','unexecutedConfirmed'].includes(k))||input.researcherConfirmed!==true||input.unexecutedConfirmed!==true||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>2000||typeof input.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId||'')||!scanForSensitiveData(input).safe)throw new Error('请核对来源、填写说明并确认该批次尚未执行。');
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  if(!(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rowCount)throw new Error('请先选择活动研究项目。');
  const old=(await client.query('SELECT * FROM research_experiment_source_reviews WHERE project_id=$1 AND (request_id=$2 OR version_id=$3)',[projectId,input.requestId,versionId])).rows[0];
  if(old){if(old.version_id!==versionId||old.request_hash!==experimentHash(input))throw new Error('该补审已记录或请求内容已改变。');return;}
  const current=await view(client,projectId,versionId);
  if(!current.eligible||current.contextHash!==input.contextHash)throw new Error(current.eligible?'来源已变化，请刷新并重新核对。':current.reason);
  await client.query('INSERT INTO research_experiment_source_reviews(id,project_id,version_id,context_hash,source_context,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[`ESR-${crypto.randomUUID()}`,projectId,versionId,current.contextHash,current.context,input.reason.trim(),input.requestId,experimentHash(input)]);
 });
 return getExperimentSourceReview(projectId,versionId);
}
