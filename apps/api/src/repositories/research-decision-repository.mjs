import {researchProposalSources} from './research-proposal-repository.mjs';
import {researchDecisionRecordHash,researchDecisionQuestionHash,researchDecisionSourceId} from '../services/research-decision-policy.mjs';
export async function currentResearchDecision(client,projectId,context,state){
 const row=(await client.query("SELECT id,result->'researchDecision' AS decision FROM research_chat_jobs WHERE project_id=$1 AND state='completed' AND result->'researchDecision'->>'version'='research-decision-v1' ORDER BY sequence DESC LIMIT 1",[projectId])).rows[0];if(!row)return null;
 const d=row.decision;
 const cycle=(await client.query('SELECT c.state FROM research_cycle_rounds r JOIN research_cycles c ON c.id=r.cycle_id WHERE r.job_id=$1',[row.id])).rows[0];if(cycle&&cycle.state!=='active')return null;
 if(d.planGoal!==state?.stageQuestion||d.recordContextHash!==researchDecisionRecordHash(context)||!state.questions.some(q=>q.id===d.questionId&&q.status==='open'&&researchDecisionQuestionHash(q)===d.questionHash))return null;
 const refs=d.evidence.length?await researchProposalSources(client,projectId,row.id,{hypotheses:[{evidence:d.evidence}]}):[];if(!refs)return null;
 const sources=refs.map(ref=>{
  const bound=d.evidence.find(e=>e.sourceId===ref.sourceId);
  if(bound.kind==='project-result')return context.sourceOptions.find(s=>s.id===`result:${bound.resultId}:v${bound.resultVersion}`);
  if(bound.kind==='project-structure')return context.sourceOptions.find(s=>s.id===`evidence:${bound.evidenceId}`);
  const matching=context.sourceOptions.filter(s=>s.kind==='literature-entry'&&s.documentId===bound.documentId&&s.quote&&(s.quote.includes(bound.quote)||bound.quote.includes(s.quote)));
  if(matching.length===1)return matching[0];
  return {...ref,id:researchDecisionSourceId(bound),currentSetId:bound.setId||null};
 });
 if(sources.some(s=>!s))return null;
 return {jobId:row.id,decision:d,sources:[...new Map(sources.map(s=>[s.id,s])).values()]};
}
