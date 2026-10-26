import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {collectReactionCandidates,collectionScoringCandidates} from '../services/reaction-candidate-collection.mjs';
import {priorityHash} from '../services/recommendation-policy.mjs';

export async function loadReactionRecommendationJobs(projectId,sessionId,beforeSequence,{scope='conversation'}={}){
 await assertChatProject(projectId);
 // No recent-history LIMIT: summaries must cover every saved structured recommendation.
 const result=await query(`SELECT id,sequence,session_id,message,state,result->'reactionCandidates' AS cards,result->'paperScope' AS paper_scope FROM research_chat_jobs
  WHERE project_id=$1 AND ($4 OR session_id IS NOT DISTINCT FROM $2) AND sequence<$3 AND state='completed' AND NOT cancel_requested
  AND jsonb_typeof(result->'reactionCandidates')='array' ORDER BY sequence`,[projectId,sessionId,beforeSequence,scope==='project']);
 return result.rows.map(r=>({id:r.id,sequence:Number(r.sequence),sessionId:r.session_id,message:r.message,state:r.state,result:{reactionCandidates:r.cards,paperScope:r.paper_scope}}));
}
export async function getReactionCollection(projectId,anchorId,{scope='conversation'}={}){
 if(!['conversation','project'].includes(scope))throw new Error('推荐范围无效。');
 await assertChatProject(projectId);
 const anchor=(await query('SELECT id,sequence,session_id,message,created_at,online_allowed,source_mode FROM research_chat_jobs WHERE id=$1 AND project_id=$2',[anchorId,projectId])).rows[0];
 if(!anchor)throw new Error('推荐清单不属于当前项目。');
 const jobs=await loadReactionRecommendationJobs(projectId,anchor.session_id,Number(anchor.sequence)+1,{scope}),collection=collectReactionCandidates(jobs);
 const bindings=(await query('SELECT branch_record_id,target_record_id FROM recommendation_context_bindings WHERE project_id=$1',[projectId])).rows;
 const scoringCandidates=await collectionScoringCandidates(collection,bindings);
 collection.scope=scope;
 collection.snapshotHash=priorityHash({projectId,anchorId,scope,records:collection.records});
 collection.cutoff=anchor.created_at;
 collection.requestMessage=anchor.message;
 const documentIds=[...new Set(jobs.flatMap(j=>[...(j.result.paperScope?.documentIds||[]),...j.result.reactionCandidates.flatMap(c=>(c.evidence||[]).map(e=>e.source?.documentId).filter(Boolean))]))];
 return {...collection,anchorId,sessionId:anchor.session_id,scoringCandidates,contract:{goal:`比较${scope==='project'?'当前项目历史对话':'本对话'}已推荐的可变底物在各自固定反应体系中的优先验证价值；保留各条历史研究目的与限制，不是成功概率。`,language:'zh',sourceScope:'project',documentIds,inputKind:'recommendation-collection',categories:[],variableComponent:'各候选标明的可变底物',constraints:['不同固定组分下的分数有不同适用范围，不能解释为化合物的通用质量。']}};
}

export async function bindRecommendationContext(projectId,anchorId,{scope='project',snapshotHash,branchRecordId,targetRecordId}){
 return withTransaction(async client=>{
  await assertChatProject(projectId,client,true);
  if(!(await client.query("SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId])).rowCount)throw new Error('研究计划已停用。');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`recommendation-context:${projectId}`]);
  const collection=await getReactionCollection(projectId,anchorId,{scope});
  if(collection.snapshotHash!==snapshotHash)throw new Error('推荐清单已变化，请刷新后重新选择反应背景。');
  const branch=collection.researchBranches.find(r=>r.id===branchRecordId);
  if(!branch||!branch.contextLink.options.some(o=>o.recordIds.includes(targetRecordId)))throw new Error('所选背景不属于当前清单中的兼容反应，不能关联。');
  await client.query(`INSERT INTO recommendation_context_bindings(project_id,branch_record_id,target_record_id,anchor_id) VALUES($1,$2,$3,$4)
   ON CONFLICT(project_id,branch_record_id) DO UPDATE SET target_record_id=EXCLUDED.target_record_id,anchor_id=EXCLUDED.anchor_id,updated_at=NOW()`,[projectId,branchRecordId,targetRecordId,anchorId]);
  return {linked:true};
 });
}
