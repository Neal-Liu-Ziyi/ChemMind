import {tokenSize} from './literature-analysis-policy.mjs';
import {query} from '../repositories/database.mjs';
import {constraintLanguage as correction,memorySentences as sentences,protectedResearchStatements,CONSTRAINT_POLICY_VERSION} from './chat-constraint-policy.mjs';
const VERSION='extractive-context-v2';
const terms=text=>[...new Set(String(text).toLowerCase().match(/[a-z0-9_-]{3,}|[\u4e00-\u9fff]{2,4}/g)||[])];

// Extractive memory: preserve original user wording and source IDs. Stored
// assistant notes remain fallible navigation aids, never literature evidence.
export function buildChatContextMemory(prior,question,previous={entries:[]}){
  const entries=new Map((previous.entries||[]).map(e=>[e.sourceId,e]));
  for(const j of prior){
    entries.set(`${j.id}:user`,{sourceId:`${j.id}:user`,jobId:j.id,sequence:j.sequence,role:'researcher',content:j.message,kind:correction.test(j.message)?'constraint-or-correction':'request',state:j.state});
    if(j.result?.answer)entries.set(`${j.id}:assistant`,{sourceId:`${j.id}:assistant`,jobId:j.id,sequence:j.sequence,role:'assistant',content:j.result.answer,kind:['failed','cancelled','running','queued'].includes(j.state)?'incomplete-answer':'previous-answer',state:j.state});
    else entries.delete(`${j.id}:assistant`);
  }
  const all=[...entries.values()].sort((a,b)=>a.sequence-b.sequence||(a.role===b.role?a.sourceId.localeCompare(b.sourceId):a.role==='researcher'?-1:1));
  const recent=[];let used=0;
  for(const e of [...all].reverse()){
    const cost=tokenSize(e);if(used+cost>3500)continue;
    recent.unshift(e);used+=cost;if(recent.length>=8)break;
  }
  const recentIds=new Set(recent.map(e=>e.sourceId)),older=all.filter(e=>!recentIds.has(e.sourceId));
  const protectedStatements=protectedResearchStatements(all);
  if(tokenSize(protectedStatements)>4500)throw new Error('历史约束超过当前上下文限额，请先在项目简报中整理最新约束；系统未静默丢弃这些要求。');
  const keys=terms(question),ranked=older.map(e=>({...e,score:keys.reduce((n,k)=>n+Number(e.content.toLowerCase().includes(k)),0)})).sort((a,b)=>b.score-a.score||b.sequence-a.sequence);
  const summary=[];let summaryTokens=0;
  for(const e of ranked){
    const parts=sentences(e.content);const excerpt=parts.find(s=>keys.some(k=>s.toLowerCase().includes(k)))||parts[0]||'';
    const item={sourceId:e.sourceId,role:e.role,state:e.state,excerpt,partial:excerpt!==e.content};
    const cost=tokenSize(item);if(summaryTokens+cost>1800)continue;summary.push(item);summaryTokens+=cost;if(summary.length>=12)break;
  }
  const pendingRequests=[];let pendingTokens=0;
  const pending=all.filter(e=>e.role==='researcher'&&['failed','cancelled','running','queued'].includes(e.state));
  for(const e of [...pending].reverse()){
    const excerpt=(e.pendingExcerpt||e.content).slice(0,500),item={sourceId:e.sourceId,jobId:e.jobId,state:e.state,excerpt,partial:e.partial===true||excerpt!==e.content,resumePolicy:e.state==='cancelled'?'requires-new-user-request':'check-current-job-before-resuming'};
    const cost=tokenSize(item);if(pendingRequests.length>=20||pendingTokens+cost>1200)continue;pendingRequests.unshift(item);pendingTokens+=cost;
  }
  return {version:VERSION,entries:all,throughSequence:Math.max(0,...all.map(e=>e.sequence)),context:{version:VERSION,constraintPolicy:CONSTRAINT_POLICY_VERSION,summaryKind:'extractive-source-linked',authority:'navigation-only; user constraints retain their original scope; assistant text is not scientific evidence. Only superseded means the entire statement was replaced. For partially-superseded statements, only the listed exact clauses changed; preserve the remainder. Proposals and temporary request scopes are not permanent configuration changes. Unsupported co-reference must be resolved from original messages. Pending requests describe job execution, not scientific progress or permission to resume a cancelled request.',protectedStatements,pendingRequests,omittedPendingRequests:pending.length-pendingRequests.length,recentMessages:recent.map(({role,sourceId,content,state,kind,partial})=>({role,sourceId,content,state,kind,partial:partial===true||kind==='incomplete-answer'})),olderSummary:summary,omittedEntries:older.length-summary.length,originalMessagesRetained:true},metrics:{historyTokens:tokenSize(all),selectedTokens:tokenSize({recent,protectedStatements,summary,pendingRequests}),olderEntries:older.length}};
}

export async function loadChatContextMemory(job,prior){
  const previous=(await query('SELECT summary FROM chat_context_summaries WHERE project_id=$1 AND session_id=$2 AND through_sequence<$3 ORDER BY through_sequence DESC,id DESC LIMIT 1',[job.projectId,job.sessionId,job.sequence])).rows[0]?.summary;
  const unfinishedIds=[...new Set((previous?.entries||[]).filter(e=>e.role==='researcher'&&['failed','cancelled','running','queued'].includes(e.state)).map(e=>e.jobId).filter(id=>!prior.some(j=>j.id===id)))].slice(-200);
  const refreshed=unfinishedIds.length?(await query('SELECT id,sequence,state,message,result FROM research_chat_jobs WHERE project_id=$1 AND session_id=$2 AND id=ANY($3::text[]) AND sequence<$4',[job.projectId,job.sessionId,unfinishedIds,job.sequence])).rows:[];
  const pendingSet=new Set(unfinishedIds),refreshedSet=new Set(refreshed.map(j=>j.id));
  const preserved=previous?{...previous,entries:previous.entries.filter(e=>!pendingSet.has(e.jobId)||refreshedSet.has(e.jobId))}:previous;
  const result=buildChatContextMemory([...refreshed,...prior],job.message,preserved);
  if(result.metrics.olderEntries&&(result.throughSequence>(previous?.throughSequence||0)||previous?.version!==VERSION)){
    // Full transcripts already live in research_chat_jobs. The rolling index
    // keeps bounded excerpts plus all explicit constraints, not another copy of
    // every large answer. Older original messages remain searchable on demand.
    const pinnedIds=new Set(result.context.protectedStatements.map(s=>s.sourceId)),pendingIds=new Set(result.context.pendingRequests.map(s=>s.sourceId));
    const retained=result.entries.filter((e,i)=>i>=result.entries.length-80||pinnedIds.has(e.sourceId)||pendingIds.has(e.sourceId)).map(e=>{
      if(pinnedIds.has(e.sourceId))return {...e,content:result.context.protectedStatements.filter(s=>s.sourceId===e.sourceId).map(s=>s.content).join('\n'),...(pendingIds.has(e.sourceId)?{pendingExcerpt:result.context.pendingRequests.find(p=>p.sourceId===e.sourceId).excerpt}:{}),partial:true};
      const parts=sentences(e.content),chosen=[];for(const part of parts){if(tokenSize([...chosen,part])>400)break;chosen.push(part);}
      return {...e,content:chosen.join('\n'),...(pendingIds.has(e.sourceId)?{pendingExcerpt:result.context.pendingRequests.find(p=>p.sourceId===e.sourceId).excerpt}:{}),partial:chosen.join('\n')!==e.content};
    });
    await query('INSERT INTO chat_context_summaries(project_id,session_id,through_sequence,version,summary) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[job.projectId,job.sessionId,result.throughSequence,VERSION,{...result,entries:retained}]);
  }
  return result;
}
