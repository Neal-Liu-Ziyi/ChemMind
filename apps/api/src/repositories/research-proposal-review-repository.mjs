import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {getResearchProgress} from './research-progress-repository.mjs';
import {currentResearchProposal} from './research-proposal-repository.mjs';
import {researchProposalReviewDraft,validateResearchProposalReview} from '../services/research-proposal-policy.mjs';
import {recordReviewedProposalWithClient} from './research-state-repository.mjs';
import {createWorkspaceExperimentDraftWithClient} from './workspace-experiment-repository.mjs';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const publicReceipt=row=>row?{id:row.id,proposalId:row.proposal_id,records:row.records,reviewedContent:row.reviewed_content,createdAt:row.created_at,reason:row.reason}:null;

export async function getResearchProposalReview(projectId,jobId){
 const job=(await query("SELECT result->'researchProposal' AS proposal FROM research_chat_jobs WHERE id=$1 AND project_id=$2 AND state='completed'",[jobId,projectId])).rows[0];
 if(!job?.proposal)throw new Error('Research proposal not found in this project');
 const progress=await getResearchProgress(projectId),receipt=(await query('SELECT * FROM research_proposal_reviews WHERE project_id=$1 AND proposal_id=$2',[projectId,job.proposal.id])).rows[0];
 const active=progress.context.project.status==='active'&&progress.context.project.program_status==='active'&&progress.context.project.mode!=='public-sandbox';
 return {proposal:job.proposal,hypotheses:researchProposalReviewDraft(job.proposal),version:progress.version,contextHash:progress.context.contextHash,canReview:active&&!receipt&&progress.context.researchProposal?.jobId===jobId,receipt:publicReceipt(receipt)};
}

export async function acceptResearchProposal(projectId,jobId,input){
 if(!input||!Number.isInteger(input.expectedVersion)||typeof input.contextHash!=='string'||typeof input.proposalId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId||''))throw new Error('Invalid proposal review binding');
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rowCount;
  if(!active)throw new Error('Select an active research project');
  const prior=(await client.query('SELECT * FROM research_proposal_reviews WHERE project_id=$1 AND (request_id=$2 OR proposal_id=$3)',[projectId,input.requestId,input.proposalId])).rows[0];
  const job=(await client.query("SELECT result->'researchProposal' AS proposal FROM research_chat_jobs WHERE id=$1 AND project_id=$2 AND state='completed'",[jobId,projectId])).rows[0];
  if(!job?.proposal||job.proposal.id!==input.proposalId)throw new Error('Research proposal not found in this project');
  const review=validateResearchProposalReview(input,job.proposal);
  if(prior){
   if(prior.proposal_id!==input.proposalId||prior.request_id===input.requestId&&(prior.job_id!==jobId||prior.request_hash!==hash(input))||hash(prior.reviewed_content)!==hash(review))throw new Error('该候选已记录或请求内容已变化；请在正式假设中创建新版本。');
   return publicReceipt(prior);
  }
  const progress=await getResearchProgress(projectId);
  if(progress.version!==input.expectedVersion||progress.context.contextHash!==input.contextHash)throw new Error('研究计划或来源已变化，请重新打开候选审阅。');
  const candidate=await currentResearchProposal(client,projectId,progress.context.brief);
  if(candidate?.jobId!==jobId||candidate.proposal.id!==input.proposalId||candidate.proposal.planGoal!==progress.state.stageQuestion)throw new Error('候选的目标或来源已过期，请重新生成或核查。');
  const records=await recordReviewedProposalWithClient(client,projectId,{review,proposalId:input.proposalId,jobId});
  const row=(await client.query('INSERT INTO research_proposal_reviews(id,project_id,job_id,proposal_id,request_id,request_hash,source_snapshot,reviewed_content,records,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[`RREV-${crypto.randomUUID()}`,projectId,jobId,input.proposalId,input.requestId,hash(input),candidate,review,records,review.reason])).rows[0];
  await createWorkspaceExperimentDraftWithClient(client,row);
  return publicReceipt(row);
 });
}
