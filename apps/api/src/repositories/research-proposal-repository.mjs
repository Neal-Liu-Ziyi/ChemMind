import {currentProjectChunks} from './chunk-dense-repository.mjs';
import {progressHash} from '../services/research-progress-policy.mjs';
import {sourcePages,quoteSourceLocations} from '../services/evidence-context-policy.mjs';
import {currentProjectResultSource} from '../services/project-result-sources.mjs';
import {currentProjectStructureSource} from '../services/project-structure-search.mjs';
import {managedEvidenceDocument} from './managed-evidence-source.mjs';
import {currentRecordSources} from './current-record-sources.mjs';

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

export async function researchProposalSources(client,projectId,jobId,proposal,{cache=new Map(),trail=[],walk={remaining:512},signal}={}){
 signal?.throwIfAborted();
 const evidence=proposal.hypotheses.flatMap(h=>h.evidence),documentIds=[...new Set(evidence.map(e=>e.documentId).filter(Boolean))];
 if(!evidence.length)return null; // Unsupported ideas remain visible drafts in chat.
 const chunks=documentIds.length&&evidence.some(e=>e.chunkId)?await currentProjectChunks(projectId,{documentIds},client):[],refs=new Map();
 for(const e of evidence){
  signal?.throwIfAborted();
  if(e.kind==='project-structure'){
   const current=await currentProjectStructureSource(client,projectId,e.componentId);signal?.throwIfAborted();if(!current||current.sourceHash!==e.sourceHash||!current.text.includes(e.quote))return null;
   if(e.evidenceId&&e.evidenceId!==current.evidenceId)return null;
   const lineage=await currentRecordSources(client,projectId,[current.evidenceId],{cache,trail,walk,signal});if(!lineage.available)return null;
   refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'evidence',basis:current.evidenceBasis==='observed'?'observed':'unreviewed',jobId,sourceId:e.sourceId,recordId:current.evidenceId,label:current.title,quote:e.quote,pages:[],url:current.url,documentIds:lineage.documentIds,sourceFingerprint:progressHash([current.sourceHash,lineage.checks[0].sourceFingerprint])});continue;
  }
  if(e.kind==='project-result'){
   const current=await currentProjectResultSource(client,projectId,e.resultId);
   signal?.throwIfAborted();
   if(!current||current.resultVersion!==e.resultVersion||current.evidenceId!==e.evidenceId||current.sourceHash!==e.sourceHash||!current.text.includes(e.quote))return null;
   const lineage=await currentRecordSources(client,projectId,[current.evidenceId],{cache,trail,walk,signal});if(!lineage.available)return null;
   refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'experiment-result',basis:current.usable?'observed':'unreviewed',jobId,sourceId:e.sourceId,recordId:current.resultId,resultVersion:current.resultVersion,evidenceId:current.evidenceId,experimentId:current.experimentId,label:current.title,quote:e.quote,pages:[],url:current.url,recordingMode:current.recordingMode,sourceFingerprint:progressHash([current.sourceHash,lineage.checks[0].sourceFingerprint])});continue;
  }
  if(!e.documentId||!Array.isArray(e.pages)||!e.pages.length||!e.pages.every(p=>Number.isInteger(p)&&p>0)||typeof e.quote!=='string')return null;
  const original=await managedEvidenceDocument(client,projectId,e.documentId,cache,{signal});signal?.throwIfAborted();
  if(!original.available||e.documentSha256&&e.documentSha256!==original.sha256)return null;
  let valid=false;
  let sourceFingerprint=null;
  let quotePages=e.pages;
  if(e.chunkId){
   const c=chunks.find(c=>c.id===e.chunkId&&c.chunk_set_id===e.setId&&c.document_id===e.documentId);
   const located=c&&e.pages.every(p=>sourcePages(c).includes(p))?quoteSourceLocations(c,e.quote).filter(m=>m.pages.every(p=>e.pages.includes(p))):[];
   valid=located.length>0;if(valid)quotePages=[...new Set(located.flatMap(m=>m.pages))].sort((a,b)=>a-b);
   if(valid)sourceFingerprint=progressHash([original.sha256,c.id,c.chunk_set_id,c.retrieval_text]);
  }else{
   const pages=(await client.query(`SELECT p.page_number,COALESCE(NULLIF(p.text_content,''),ocr.text_content,'') AS text_content,
     CASE WHEN NULLIF(p.text_content,'') IS NOT NULL THEN 'pdfjs-text-layer' ELSE 'paddleocr-approved' END AS extraction_source,
     CASE WHEN NULLIF(p.text_content,'') IS NULL THEN ocr.ocr_run_id END AS ocr_run_id,
     CASE WHEN NULLIF(p.text_content,'') IS NULL THEN ocr.source_decision_id END AS ocr_decision_id
     FROM literature_pages p JOIN literature_documents d ON d.id=p.document_id
     LEFT JOIN active_literature_ocr_pages ocr ON ocr.document_id=p.document_id AND ocr.page_number=p.page_number
     JOIN project_literature_links l ON l.document_id=d.id JOIN projects pr ON pr.id=l.project_id JOIN research_programs g ON g.id=pr.program_id WHERE l.project_id=$1 AND d.id=$2 AND d.program_id=pr.program_id AND d.lifecycle_status='active' AND pr.status='active' AND pr.mode<>'public-sandbox' AND g.status='active' AND p.page_number=ANY($3::int[]) ORDER BY p.page_number`,[projectId,e.documentId,e.pages])).rows;
   signal?.throwIfAborted();
   // PDF evidence is created using whitespace-normalized page text. Recheck
   // with the same rule; keep all document, lifecycle and page boundaries.
   const whitespace=s=>String(s||'').replace(/\s+/g,' ').trim();
   let normalized='';const segments=[];for(const p of pages){if(normalized)normalized+=' ';const startUtf16=normalized.length;normalized+=whitespace(p.text_content);segments.push({startUtf16,endUtf16:normalized.length,member:{locators:[{pageNumber:p.page_number}]}});}
   const located=quoteSourceLocations({text:normalized,segments},whitespace(e.quote)).filter(m=>m.pages.every((p,i)=>!i||p===m.pages[i-1]+1));
   valid=pages.length===e.pages.length&&located.length>0&&pages.every(p=>(!e.extractionSource||p.extraction_source===e.extractionSource)&&(!e.ocrRunId||p.ocr_run_id===e.ocrRunId)&&(!e.ocrDecisionId||p.ocr_decision_id===e.ocrDecisionId));
   if(valid)quotePages=[...new Set(located.flatMap(m=>m.pages))].sort((a,b)=>a-b);
   if(valid)sourceFingerprint=progressHash([original.sha256,pages.map(p=>[p.page_number,p.text_content,p.extraction_source,p.ocr_run_id||null,p.ocr_decision_id||null])]);
  }
  if(!valid)return null;
  refs.set(e.sourceId,{id:`proposal:${jobId}:${e.sourceId}`,kind:'literature-citation',basis:'literature',jobId,sourceId:e.sourceId,documentId:e.documentId,label:e.title,quote:e.quote,pages:quotePages,sourceFingerprint,url:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(e.documentId)}/file#page=${quotePages[0]}`});
 }
 signal?.throwIfAborted();if(refs.size>20)return null;
 return [...refs.values()];
}
