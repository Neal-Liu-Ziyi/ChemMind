import {tokenSize} from './literature-analysis-policy.mjs';
import {query} from '../repositories/database.mjs';
const VERSION='extractive-context-v1';
const correction=/不要|禁止|仅限|只使用|只用|仅用|必须|不能|不使用|改为|更正|纠正|不再|排除|must not|do not|don't|never use|only use|instead of|correction|exclude/i;
const revision=/改为|更正|纠正|instead of|rather than|replace|supersed|correction/i;
const terms=text=>[...new Set(String(text).toLowerCase().match(/[a-z0-9_-]{3,}|[\u4e00-\u9fff]{2,4}/g)||[])];
const sentences=text=>String(text||'').match(/[^。！？\n]+[。！？]?|[^\n]+/g)||[];

// Extractive memory: preserve original user wording and source IDs. Stored
// assistant notes remain fallible navigation aids, never literature evidence.
export function buildChatContextMemory(prior,question,previous={entries:[]}){
  const entries=new Map((previous.entries||[]).map(e=>[e.sourceId,e]));
  for(const j of prior){
    entries.set(`${j.id}:user`,{sourceId:`${j.id}:user`,jobId:j.id,sequence:j.sequence,role:'researcher',content:j.message,kind:correction.test(j.message)?'constraint-or-correction':'request',state:j.state});
    if(j.result?.answer)entries.set(`${j.id}:assistant`,{sourceId:`${j.id}:assistant`,jobId:j.id,sequence:j.sequence,role:'assistant',content:j.result.answer,kind:'previous-answer',state:j.state});
  }
  const all=[...entries.values()].sort((a,b)=>a.sequence-b.sequence||(a.role==='researcher'?-1:1));
  const recent=[];let used=0;
  for(const e of [...all].reverse()){
    const cost=tokenSize(e);if(used+cost>3500)continue;
    recent.unshift(e);used+=cost;if(recent.length>=8)break;
  }
  const recentIds=new Set(recent.map(e=>e.sourceId)),older=all.filter(e=>!recentIds.has(e.sourceId));
  const protectedStatements=[...new Map(all.filter(e=>e.role==='researcher').flatMap(e=>sentences(e.content).filter(s=>correction.test(s)).map(content=>({sourceId:e.sourceId,sequence:e.sequence,content}))).map(e=>[e.content.trim(),e])).values()].sort((a,b)=>a.sequence-b.sequence);
  const revisedTerms=new Map();
  for(const statement of protectedStatements){if(!revision.test(statement.content))continue;for(const word of terms(statement.content).filter(w=>w.length>=3))revisedTerms.set(word,statement.sequence);}
  for(const statement of protectedStatements){const words=terms(statement.content).filter(w=>w.length>=3),later=words.some(w=>(revisedTerms.get(w)||-1)>statement.sequence);statement.status=later?'superseded':'active';statement.supersededBy=later?protectedStatements.find(candidate=>candidate.sequence===Math.max(...words.map(w=>revisedTerms.get(w)||-1)))?.sourceId:null;}
  if(tokenSize(protectedStatements)>4500)throw new Error('历史约束超过当前上下文限额，请先在项目简报中整理最新约束；系统未静默丢弃这些要求。');
  const keys=terms(question),ranked=older.map(e=>({...e,score:keys.reduce((n,k)=>n+Number(e.content.toLowerCase().includes(k)),0)})).sort((a,b)=>b.score-a.score||b.sequence-a.sequence);
  const summary=[];let summaryTokens=0;
  for(const e of ranked){
    const parts=sentences(e.content);const excerpt=parts.find(s=>keys.some(k=>s.toLowerCase().includes(k)))||parts[0]||'';
    const item={sourceId:e.sourceId,role:e.role,state:e.state,excerpt,partial:excerpt!==e.content};
    const cost=tokenSize(item);if(summaryTokens+cost>1800)continue;summary.push(item);summaryTokens+=cost;if(summary.length>=12)break;
  }
  return {version:VERSION,entries:all,throughSequence:Math.max(0,...all.map(e=>e.sequence)),context:{version:VERSION,summaryKind:'extractive-source-linked',authority:'navigation-only; user constraints retain their original scope; assistant text is not scientific evidence',protectedStatements,recentMessages:recent.map(({role,sourceId,content})=>({role,sourceId,content})),olderSummary:summary,omittedEntries:older.length-summary.length,originalMessagesRetained:true},metrics:{historyTokens:tokenSize(all),selectedTokens:tokenSize({recent,protectedStatements,summary}),olderEntries:older.length}};
}

export async function loadChatContextMemory(job,prior){
  const previous=(await query('SELECT summary FROM chat_context_summaries WHERE project_id=$1 AND session_id=$2 AND through_sequence<$3 ORDER BY through_sequence DESC LIMIT 1',[job.projectId,job.sessionId,job.sequence])).rows[0]?.summary;
  const result=buildChatContextMemory(prior,job.message,previous);
  if(result.metrics.olderEntries&&result.throughSequence>(previous?.throughSequence||0)){
    // Full transcripts already live in research_chat_jobs. The rolling index
    // keeps bounded excerpts plus all explicit constraints, not another copy of
    // every large answer. Older original messages remain searchable on demand.
    const pinnedIds=new Set(result.context.protectedStatements.map(s=>s.sourceId));
    const retained=result.entries.filter((e,i)=>i>=result.entries.length-80||pinnedIds.has(e.sourceId)).map(e=>{
      if(pinnedIds.has(e.sourceId))return {...e,content:result.context.protectedStatements.filter(s=>s.sourceId===e.sourceId).map(s=>s.content).join('\n'),partial:true};
      const parts=sentences(e.content),chosen=[];for(const part of parts){if(tokenSize([...chosen,part])>400)break;chosen.push(part);}
      return {...e,content:chosen.join('\n'),partial:chosen.join('\n')!==e.content};
    });
    await query('INSERT INTO chat_context_summaries(project_id,session_id,through_sequence,version,summary) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[job.projectId,job.sessionId,result.throughSequence,VERSION,{...result,entries:retained}]);
  }
  return result;
}
