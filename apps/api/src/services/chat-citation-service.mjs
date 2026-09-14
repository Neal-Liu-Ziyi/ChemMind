import {query} from '../repositories/database.mjs';
import {assertChatProject} from '../repositories/research-chat-repository.mjs';
import {currentProjectResultSource} from './project-result-sources.mjs';
import {currentProjectStructureSource} from './project-structure-search.mjs';
import {depictMolecule} from '@auto-r/chemistry';
import {currentRecordSources} from '../repositories/current-record-sources.mjs';
export function citationEvidence(result,sourceId){
  const source=[...(result?.citations||[]),...(result?.structureMatches||[])].find(c=>c.id===sourceId);if(!source)throw new Error('Citation not found in this answer');
  const entries=[...(result.analysisNotebook?.facts||[]),...(result.researchDecision?.evidence||[]).map(e=>({...e,claim:result.researchDecision.rationale,stance:'action-context',conditions:result.researchDecision.decisionRule})),...(result.researchProposal?.hypotheses||[]).flatMap(h=>h.evidence.map(e=>({...e,claim:h.statement,stance:e.relationship,conditions:e.rationale}))),...(result.analysisNotebook?.paperReviews||[]).map(r=>({...r,claim:r.reason,conditions:(r.nextSections||[]).join('、'),stance:'relevance'}))];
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
  const result=citationEvidence(row.result,sourceId);
  if(result.citation.kind==='project-result'){
    const current=await currentProjectResultSource({query},projectId,result.citation.resultId);
    const recordCurrent=!!current&&current.sourceHash===result.citation.sourceHash,lineage=recordCurrent?await currentRecordSources({query},projectId,[current.evidenceId]):null;
    result.resultStatus={current:recordCurrent&&lineage.available,recordCurrent,sourceAvailable:lineage?.available??null,sourceReason:lineage?.checks.find(c=>!c.sourceAvailable)?.reason||null,currentVersion:current?.resultVersion||null,citedVersion:result.citation.resultVersion};
    const revision=(await query('SELECT input,analysis FROM experiment_result_revisions WHERE project_id=$1 AND result_id=$2 AND version=$3',[projectId,result.citation.resultId,result.citation.resultVersion])).rows[0];
    result.measurement=revision||null;
  }
  if(result.citation.kind==='project-structure'){
    const current=await currentProjectStructureSource({query},projectId,result.citation.componentId);
    const recordCurrent=!!current&&current.sourceHash===result.citation.sourceHash,lineage=recordCurrent?await currentRecordSources({query},projectId,[current.evidenceId]):null;
    result.structureRecord={...JSON.parse(result.citation.text),current:recordCurrent&&lineage.available,recordCurrent,sourceAvailable:lineage?.available??null,sourceReason:lineage?.checks.find(c=>!c.sourceAvailable)?.reason||null,svg:await depictMolecule(result.citation.canonicalSmiles)};
  }
  return result;
}
