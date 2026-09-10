import {query} from '../repositories/database.mjs';
import {assertChatProject} from '../repositories/research-chat-repository.mjs';
export function citationEvidence(result,sourceId){
  const source=(result?.citations||[]).find(c=>c.id===sourceId);if(!source)throw new Error('Citation not found in this answer');
  const entries=[...(result.analysisNotebook?.facts||[]),...(result.analysisNotebook?.paperReviews||[]).map(r=>({...r,claim:r.reason,conditions:(r.nextSections||[]).join('、'),stance:'relevance'}))];
  const quotes=entries.filter(f=>f.sourceId===sourceId&&f.quote&&String(source.text||'').includes(f.quote)).map(f=>{
    const locators=(source.members||[]).filter(m=>String(m.exactText||'').includes(f.quote)).flatMap(m=>m.locators||[]);
    return {quote:f.quote,claim:f.claim,conditions:f.conditions,stance:f.stance,dimension:f.dimension,pages:f.pages||[source.pageNumber],regions:locators};
  });
  const {members,...citation}=source;
  return {citation,quotes,context:source.text||'',precision:quotes.length?'exact-excerpt':'saved-context',regions:[...new Map(quotes.flatMap(q=>q.regions).map(r=>[`${r.pageNumber}:${r.bbox?.join(',')}`,r])).values()]};
}
export async function getChatCitationEvidence(projectId,jobId,sourceId){
  await assertChatProject(projectId);
  const row=(await query('SELECT result FROM research_chat_jobs WHERE id=$1 AND project_id=$2',[jobId,projectId])).rows[0];
  if(!row)throw new Error('Answer not found in this project');
  return citationEvidence(row.result,sourceId);
}
