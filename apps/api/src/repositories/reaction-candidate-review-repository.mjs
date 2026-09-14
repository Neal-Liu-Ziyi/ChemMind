import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {getResearchProgress} from './research-progress-repository.mjs';
import {researchProposalSources} from './research-proposal-repository.mjs';
import {progressHash} from '../services/research-progress-policy.mjs';
import {REACTION_REVIEW_VERSION,reactionCandidateHash,reactionReviewDraft,validateReactionCandidateReview} from '../services/reaction-candidate-review-policy.mjs';
import {recordReviewedReactionCandidateWithClient} from './research-state-repository.mjs';
import {hypothesisRelationDependencies} from './hypothesis-relation-dependencies.mjs';
const receipt=r=>r?{id:r.id,records:r.records,reviewedContent:r.reviewed_content,createdAt:r.created_at}:null;
async function candidateRow(client,projectId,jobId,candidateId){
 const job=(await client.query("SELECT result FROM research_chat_jobs WHERE project_id=$1 AND id=$2 AND state='completed'",[projectId,jobId])).rows[0];
 const candidate=job?.result?.reactionCandidates?.find(c=>c.id===candidateId);
 if(!candidate)throw new Error('当前项目没有这张反应候选卡。');
 return {candidate,binding:job.result.reactionCandidateContext};
}
async function reviewContext(client,projectId,jobId,candidateId){
 const row=await candidateRow(client,projectId,jobId,candidateId),progress=await getResearchProgress(projectId);
 const hypotheses=(await client.query("SELECT id,title,statement,current_version AS version,status FROM hypotheses WHERE project_id=$1 AND status<>'retired' ORDER BY updated_at DESC,id LIMIT 100",[projectId])).rows;
 const relations=await hypothesisRelationDependencies(client,projectId,hypotheses.map(h=>h.id));
 for(const h of hypotheses)h.evidenceRelationHash=relations.get(h.id)?.evidenceRelationHash||null;
 const evidence=row.candidate.evidence||[];
 const sources=evidence.every(e=>e.source)?evidence.length?await researchProposalSources(client,projectId,jobId,{hypotheses:[{evidence:evidence.map(e=>e.source)}]}):[]:null;
 const active=progress.context.project.status==='active'&&progress.context.project.program_status==='active'&&progress.context.project.mode!=='public-sandbox';
 const bound=row.binding?.version===REACTION_REVIEW_VERSION&&row.binding.briefHash===progressHash(progress.context.brief)&&row.binding.planGoal===progress.state.stageQuestion;
 const snapshot={candidateHash:reactionCandidateHash(row.candidate),brief:progress.context.brief,stageQuestion:progress.state.stageQuestion,hypotheses,sources};
 return {...row,hypotheses,sources,snapshot,contextHash:reactionCandidateHash(snapshot),candidateHash:snapshot.candidateHash,canReview:active&&bound&&sources!==null,reason:!active?'项目当前不可编辑。':!bound?'候选未绑定当前研究目标，请重新生成候选。':sources===null?'候选来源已变化或缺少可核查的本地来源。':null};
}
export async function getReactionCandidateReview(projectId,jobId,candidateId){
 const context=await reviewContext({query},projectId,jobId,candidateId),prior=(await query('SELECT * FROM reaction_candidate_reviews WHERE project_id=$1 AND job_id=$2 AND candidate_id=$3',[projectId,jobId,candidateId])).rows[0];
 return {...context,snapshot:undefined,sources:undefined,binding:undefined,review:reactionReviewDraft(context.candidate),canReview:context.canReview&&!prior,receipt:receipt(prior)};
}
export async function acceptReactionCandidate(projectId,jobId,candidateId,input){
 if(!input||Object.keys(input).some(k=>!['candidateHash','contextHash','requestId','researcherConfirmed','review'].includes(k))||typeof input.candidateHash!=='string'||typeof input.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId||''))throw new Error('Invalid candidate review binding');
 const requestHash=reactionCandidateHash(input);
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  if(!(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rowCount)throw new Error('请先选择活动研究项目。');
  const prior=(await client.query('SELECT * FROM reaction_candidate_reviews WHERE project_id=$1 AND (request_id=$2 OR (job_id=$3 AND candidate_id=$4))',[projectId,input.requestId,jobId,candidateId])).rows[0];
  if(prior){if(prior.request_hash!==requestHash||prior.job_id!==jobId||prior.candidate_id!==candidateId)throw new Error('该候选已记录或请求内容已改变，请查看已保存记录。');return receipt(prior);}
  const validated=await validateReactionCandidateReview(input);
  const context=await reviewContext(client,projectId,jobId,candidateId);
  if(!context.canReview||context.candidateHash!==input.candidateHash||context.contextHash!==input.contextHash)throw new Error(context.reason||'研究目标、假设或来源已有变化，请保留修改并重新核对。');
  const hypotheses=validated.review.hypothesisIds.map(id=>context.hypotheses.find(h=>h.id===id));if(hypotheses.some(h=>!h))throw new Error('所选假设不属于当前项目或已经撤回。');
  const records=await recordReviewedReactionCandidateWithClient(client,projectId,{...validated,hypotheses,candidate:context.candidate,jobId,candidateId,sourceSnapshot:context.snapshot});
  const row=(await client.query('INSERT INTO reaction_candidate_reviews(id,project_id,job_id,candidate_id,request_id,request_hash,candidate_hash,source_snapshot,reviewed_content,records) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[`RCREV-${crypto.randomUUID()}`,projectId,jobId,candidateId,input.requestId,requestHash,input.candidateHash,context.snapshot,validated.review,records])).rows[0];return receipt(row);
 });
}
