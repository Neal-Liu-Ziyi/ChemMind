import crypto from 'node:crypto';
import {query,withTransaction} from '../repositories/database.mjs';
import {getWorkspaceExperimentPlan,saveWorkspaceExperimentDraft} from '../repositories/workspace-experiment-repository.mjs';
import {generateWithConversationSupervisorModel} from './model-adapter-service.mjs';
import {tokenSize} from './literature-analysis-policy.mjs';
import {experimentHash} from './workspace-experiment-policy.mjs';
import {autofillContext,autofillSchema,validateAutofill} from './experiment-autofill-policy.mjs';

function assertPlan(plan,payload){
 if(plan.pending||!plan.editable||!plan.context.sourcesAvailable||['stopped','blocked'].includes(plan.context.researchStatus))throw new Error('当前目标或来源不可用，暂不能自动填写。');
 if(plan.requiresReview)throw new Error('请先核对当前依据并保存草稿，再生成建议。');
 if(plan.version!==payload.expectedVersion||plan.context.hash!==payload.contextHash)throw new Error('草稿或依据已变化，请先保存并重新读取。');
 if(plan.approval&&!payload.nextBatch)throw new Error('已批准方案请先选择起草下一批。');
}
const publicResult=(row,plan)=>row?{id:row.id,state:row.state,error:row.error_code,usage:row.usage,suggestion:row.suggestion,stale:row.version_id!==plan.versionId||row.context_hash!==plan.context.hash||!plan.context.sourcesAvailable}:null;
export async function getExperimentAutofill(projectId,reviewId){
 const plan=await getWorkspaceExperimentPlan(projectId,reviewId);if(plan.pending)return null;
 await query("UPDATE research_experiment_suggestions SET state='failed',error_code='生成中断，用量可能未返回；可重新生成。',finished_at=NOW() WHERE project_id=$1 AND plan_id=$2 AND state='running' AND created_at<=NOW()-INTERVAL '3 minutes'",[projectId,plan.planId]);
 const row=(await query('SELECT * FROM research_experiment_suggestions WHERE project_id=$1 AND plan_id=$2 ORDER BY created_at DESC LIMIT 1',[projectId,plan.planId])).rows[0];
 return publicResult(row,plan);
}
export async function generateExperimentAutofill(projectId,reviewId,payload,deps={}){
 if(!payload||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||!Number.isInteger(payload.expectedVersion)||typeof payload.contextHash!=='string'||typeof payload.nextBatch!=='boolean')throw new Error('Invalid autofill request');
 const getPlan=deps.getPlan||getWorkspaceExperimentPlan,plan=await getPlan(projectId,reviewId);assertPlan(plan,payload);
 const context=autofillContext(plan),maxOutputTokens=6500,maxTotalTokens=tokenSize({context,schema:autofillSchema})+maxOutputTokens+4500;
 if(maxTotalTokens>32000)throw new Error('当前来源超出自动填写的上下文额度，请缩小选择范围。');
 const requestHash=experimentHash({reviewId,payload}),id=`ESUG-${crypto.randomUUID()}`;
 const receipt=await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`experiment-autofill:${plan.planId}`]);
  const old=(await client.query('SELECT * FROM research_experiment_suggestions WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];
  if(old){if(old.request_hash!==requestHash)throw new Error('同一自动填写请求不能更改内容。');return {row:old,reused:true};}
  const active=(await client.query("SELECT id FROM research_experiment_suggestions WHERE plan_id=$1 AND state='running' AND created_at>NOW()-INTERVAL '3 minutes'",[plan.planId])).rows[0];
  if(active)throw new Error('已有自动填写任务正在运行。');
  await client.query("UPDATE research_experiment_suggestions SET state='failed',error_code='生成中断，用量可能未返回；可重新生成。',finished_at=NOW() WHERE plan_id=$1 AND state='running'",[plan.planId]);
  return {row:(await client.query("INSERT INTO research_experiment_suggestions(id,project_id,plan_id,version_id,request_id,request_hash,context_hash,state) VALUES($1,$2,$3,$4,$5,$6,$7,'running') RETURNING *",[id,projectId,plan.planId,plan.versionId,payload.requestId,requestHash,plan.context.hash])).rows[0],reused:false};
 });
 if(receipt.reused)return publicResult(receipt.row,plan);
 let usage=null;
 try{
  const result=await(deps.generate||generateWithConversationSupervisorModel)({projectId,routingResearchMode:plan.input.researchMode,operation:'research-chat',context,outputSchema:autofillSchema,maxOutputTokens,maxTotalTokens,reasoningEffort:'low',signal:deps.signal?AbortSignal.any([deps.signal,AbortSignal.timeout(120000)]):AbortSignal.timeout(120000),metadata:{experimentSuggestionId:id}});
  usage=result.usage||null;
  const suggestion=validateAutofill(result.output,plan,context),fresh=await getPlan(projectId,reviewId);assertPlan(fresh,payload);
  if(experimentHash(fresh.input)!==suggestion.baseInputHash)throw new Error('生成期间草稿已修改，建议未覆盖你的内容。');
  const row=(await query("UPDATE research_experiment_suggestions SET state='completed',suggestion=$2,usage=$3,finished_at=NOW() WHERE id=$1 AND state='running' RETURNING *",[id,suggestion,usage])).rows[0];
  return publicResult(row||(await query('SELECT * FROM research_experiment_suggestions WHERE id=$1',[id])).rows[0],fresh);
 }catch(error){
  const row=(await query("UPDATE research_experiment_suggestions SET state='failed',usage=$2,error_code=$3,finished_at=NOW() WHERE id=$1 AND state='running' RETURNING *",[id,usage,String(error.code||error.message||'生成失败').slice(0,300)])).rows[0];
  return publicResult(row||(await query('SELECT * FROM research_experiment_suggestions WHERE id=$1',[id])).rows[0],await getPlan(projectId,reviewId));
 }
}
export async function applyExperimentAutofill(projectId,reviewId,payload){
 const plan=await getWorkspaceExperimentPlan(projectId,reviewId);
 const row=(await query("SELECT * FROM research_experiment_suggestions WHERE id=$1 AND project_id=$2 AND plan_id=$3 AND state='completed'",[payload.suggestionId,projectId,plan.planId])).rows[0];
 if(!row)throw new Error('当前项目没有这份已完成的建议。');
 const savePayload={expectedVersion:payload.expectedVersion,contextHash:payload.contextHash,requestId:payload.requestId,input:row.suggestion.input,acknowledgeContextChange:false,reason:`采用自动填写建议 ${row.id}；仍为待核对草稿，未批准实验。`};
 const prior=(await query('SELECT request_hash FROM research_experiment_plan_versions WHERE plan_id=$1 AND request_id=$2',[plan.planId,payload.requestId])).rows[0];
 if(prior){if(prior.request_hash!==experimentHash(savePayload))throw new Error('同一采用请求不能修改内容。');return plan;}
 assertPlan(plan,payload);
 if(!row||row.version_id!==plan.versionId||row.context_hash!==plan.context.hash||row.suggestion.baseInputHash!==experimentHash(plan.input))throw new Error('建议已过期，请根据当前草稿重新生成。');
 return saveWorkspaceExperimentDraft(projectId,reviewId,savePayload);
}
