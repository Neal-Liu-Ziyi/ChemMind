import {currentProjectChunks} from './chunk-dense-repository.mjs';
import {progressHash} from '../services/research-progress-policy.mjs';
import {sourcePages} from '../services/evidence-context-policy.mjs';
import {currentProjectResultSource} from '../services/project-result-sources.mjs';
import {currentProjectStructureSource} from '../services/project-structure-search.mjs';

export async function currentResearchProposal(client,projectId,brief){
 const row=(await client.query("SELECT id,result->'researchProposal' AS proposal FROM research_chat_jobs WHERE project_id=$1 AND state='completed' AND result->'researchProposal'->>'version'='research-proposal-v1' ORDER BY sequence DESC LIMIT 1",[projectId])).rows[0];
 if(!row)return null;
 const proposal=row.proposal;
 // Never fall back to an older proposal when the latest one is obsolete.
 if(proposal.briefHash!==progressHash(brief))return null;
 const sources=await researchProposalSources(client,projectId,row.id,proposal);if(!sources)return null;
 const review=(await client.query('SELECT id,records,reviewed_content FROM research_proposal_reviews WHERE project_id=$1 AND proposal_id=$2',[projectId,proposal.id])).rows[0]||null;
 return {jobId:row.id,proposal,sources,review};
}

export async function researchProposalSources(client,projectId,jobId,proposal){
 const evidence=proposal.hypotheses.flatMap(h=>h.evidence),documentIds=[...new Set(evidence.map(e=>e.documentId).filter(Boolean))];
 if(!evidence.length)return null; // Unsupported ideas remain visible drafts in chat.
 const chunks=documentIds.length?await currentProjectChunks(projectId,{documentIds},client):[],refs=new Map();
 for(const e of evidence){
  if(e.kind==='project-structure'){
   const current=await currentProjectStructureSource(client,projectId,e.componentId);if(!current||current.sourceHash!==e.sourceHash||!current.text.includes(e.quote))return null;
   refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'evidence',basis:current.evidenceBasis==='observed'?'observed':'unreviewed',jobId,sourceId:e.sourceId,recordId:current.evidenceId,label:current.title,quote:e.quote,pages:[],url:current.url});continue;
  }
  if(e.kind==='project-result'){
   const current=await currentProjectResultSource(client,projectId,e.resultId);
   if(!current||current.resultVersion!==e.resultVersion||current.evidenceId!==e.evidenceId||current.sourceHash!==e.sourceHash||!current.text.includes(e.quote))return null;
   refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'experiment-result',basis:current.usable?'observed':'unreviewed',jobId,sourceId:e.sourceId,recordId:current.resultId,resultVersion:current.resultVersion,evidenceId:current.evidenceId,experimentId:current.experimentId,label:current.title,quote:e.quote,pages:[],url:current.url,recordingMode:current.recordingMode});continue;
  }
  if(!e.documentId||!e.pages.length)return null;
  let valid=false;
  if(e.chunkId){
   const c=chunks.find(c=>c.id===e.chunkId&&c.chunk_set_id===e.setId&&c.document_id===e.documentId);
   valid=!!c&&c.retrieval_text.includes(e.quote)&&e.pages.every(p=>sourcePages(c).includes(p));
  }else{
   const pages=(await client.query(`SELECT p.page_number,p.text_content FROM literature_pages p JOIN literature_documents d ON d.id=p.document_id JOIN project_literature_links l ON l.document_id=d.id JOIN projects pr ON pr.id=l.project_id JOIN research_programs g ON g.id=pr.program_id WHERE l.project_id=$1 AND d.id=$2 AND d.program_id=pr.program_id AND d.lifecycle_status='active' AND pr.status='active' AND pr.mode<>'public-sandbox' AND g.status='active' AND p.page_number=ANY($3::int[]) ORDER BY p.page_number`,[projectId,e.documentId,e.pages])).rows;
   valid=pages.length===e.pages.length&&pages.map(p=>p.text_content).join('\n\n').includes(e.quote);
  }
  if(!valid)return null;
  refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'literature-citation',basis:'literature',jobId,sourceId:e.sourceId,documentId:e.documentId,label:e.title,quote:e.quote,pages:e.pages,url:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(e.documentId)}/file#page=${e.pages[0]}`});
 }
 if(refs.size>20)return null;
 return [...refs.values()];
}
