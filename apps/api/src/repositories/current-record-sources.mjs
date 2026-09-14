import {researchProposalSources} from './research-proposal-repository.mjs';
import {managedEvidenceDocument} from './managed-evidence-source.mjs';
import {readExperimentRawFile} from '../services/experiment-raw-files.mjs';
import {progressHash} from '../services/research-progress-policy.mjs';
export async function currentRecordSources(client,projectId,evidenceIds,{cache=new Map(),trail=[],walk={remaining:512},signal}={}){
 signal?.throwIfAborted();
 evidenceIds=[...new Set(evidenceIds)];
 const records=(await client.query(`SELECT e.*,EXISTS(SELECT 1 FROM current_experiment_results r WHERE r.project_id=e.project_id AND r.evidence_id=e.id AND r.researcher_confirmed) AS internal_result
  FROM evidence_records e WHERE e.project_id=$1 AND e.id=ANY($2::text[]) AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id) ORDER BY e.id`,[projectId,evidenceIds])).rows;
 signal?.throwIfAborted();
 const checks=[],documentIds=new Set();
 const spans=(await client.query('SELECT * FROM literature_evidence_spans WHERE project_id=$1 AND evidence_id=ANY($2::text[])',[projectId,evidenceIds])).rows;
 for(const e of records){
  signal?.throwIfAborted();
  if(trail.includes(e.id)||trail.length>=32){checks.push({id:e.id,label:e.title,sourceAvailable:false,reason:trail.includes(e.id)?'source-chain-cycle':'source-chain-limit',verification:'managed-source-unavailable',sourceFingerprint:progressHash([e.id,'source-chain-unresolved'])});continue;}
  const recordKey=`evidence:${projectId}:${e.id}`;
  if(cache.has(recordKey)){const checked=cache.get(recordKey);checks.push(checked);for(const id of checked.documentIds||[checked.documentId].filter(Boolean))documentIds.add(id);continue;}
  let verified=null,locator=e.source_locator||'',sourceAvailable=true,reason='record-current',proof=null;
  const recordDocuments=new Set(),nested={cache,trail:[...trail,e.id],walk,signal};
  const span=spans.find(s=>s.evidence_id===e.id),p=e.provenance||{};
  const source=p.source?.documentId?p.source:p.documentId||span?{sourceId:e.id,documentId:p.documentId||span.document_id,quote:p.quote||span?.quoted_text,pages:[p.pageNumber||span?.page_number],title:e.source_title,extractionSource:p.extractionSource,ocrRunId:p.ocrRunId,ocrDecisionId:p.ocrDecisionId}:null;
  if(source){
   documentIds.add(source.documentId);
   recordDocuments.add(source.documentId);
   proof=await managedEvidenceDocument(client,projectId,source.documentId,cache,{signal});signal?.throwIfAborted();
   sourceAvailable=proof.available&&(!p.documentSha256||proof.sha256===p.documentSha256);
   reason=!proof.available?proof.reason:!sourceAvailable?'source-version-changed':'source-current';
   if(sourceAvailable){verified=await researchProposalSources(client,projectId,p.jobId||e.id,{hypotheses:[{evidence:[source]}]},nested);if(!verified){sourceAvailable=false;reason='source-quote-or-version-changed';}}
  }
  if(p.recordContract==='planned-reaction-v1'){
   const evidence=p.originalCandidate?.evidence,snapshot=p.sourceSnapshot?.sources;
   const receipt=(await client.query("SELECT id,source_snapshot FROM reaction_candidate_reviews WHERE project_id=$1 AND job_id=$2 AND candidate_id=$3 AND records->>'evidenceId'=$4",[projectId,p.jobId,p.candidateId,e.id])).rows[0];
   signal?.throwIfAborted();
   if(walk.remaining--<=0){sourceAvailable=false;reason='source-chain-limit';}
   else if(!receipt||progressHash(receipt.source_snapshot)!==progressHash(p.sourceSnapshot)){
    sourceAvailable=false;reason='derived-review-receipt-missing';
   }else if(!Array.isArray(evidence)||!Array.isArray(snapshot)||evidence.length>5||evidence.some(s=>!s.source)){
    sourceAvailable=false;reason='derived-source-binding-missing';
   }else{
    const originals=evidence.map(s=>s.source);
    verified=originals.length?await researchProposalSources(client,projectId,p.jobId||e.id,{hypotheses:[{evidence:originals}]},nested):[];
    sourceAvailable=verified!==null&&verified.length===snapshot.length&&snapshot.every(s=>verified.some(v=>v.sourceId===s.sourceId&&(!s.sourceFingerprint||v.sourceFingerprint===s.sourceFingerprint)));
    reason=sourceAvailable?originals.length?'derived-sources-current':'planned-target-no-external-evidence':'derived-source-changed';
    proof={recordContract:p.recordContract,reviewReceiptId:receipt.id,sourceCount:originals.length,dependencyEvidenceIds:[...new Set(originals.map(s=>s.evidenceId).filter(Boolean))]};
    for(const ref of snapshot)for(const id of ref.documentId?[ref.documentId]:ref.documentIds||[])recordDocuments.add(id);
    for(const source of originals){if(source.documentId)recordDocuments.add(source.documentId);const parent=source.evidenceId&&cache.get(`evidence:${projectId}:${source.evidenceId}`);for(const id of parent?.documentIds||[])recordDocuments.add(id);}
    for(const ref of verified||[])for(const id of ref.documentId?[ref.documentId]:ref.documentIds||[])recordDocuments.add(id);
   }
  }
  if(p.recordContract==='measurement-result-v1'){
   const files=Array.isArray(p.files)?p.files:[];
   if(!files.length){sourceAvailable=false;reason='original-measurement-files-missing';}
   for(const file of files){
    signal?.throwIfAborted();
    try{const key=`raw:${projectId}:${file.fileId}`;if(!cache.has(key))cache.set(key,readExperimentRawFile(projectId,file.fileId,{signal}).then(({contents,...metadata})=>metadata));const raw=await cache.get(key);if(raw.sha256!==file.sha256){sourceAvailable=false;reason='original-measurement-file-changed';}}
    catch(error){if(error.code&& !['ENOENT','EACCES','EPERM','ENOTDIR'].includes(error.code))throw error;sourceAvailable=false;reason='original-measurement-file-unavailable';}
    signal?.throwIfAborted();
   }
  }
  signal?.throwIfAborted();
  if(e.provenance?.files?.[0]?.fileId)locator=`/api/projects/${encodeURIComponent(projectId)}/experiment-raw-files/${encodeURIComponent(e.provenance.files[0].fileId)}`;
  for(const id of recordDocuments)documentIds.add(id);
  checks.push({id:e.id,label:e.title,basis:e.evidence_basis,sourceType:e.source_type,quote:e.summary,url:verified?.[0]?.url||(/^(?:\/api\/projects\/|https?:\/\/)/.test(locator)?locator:''),locator:e.source_locator||'',verification:!sourceAvailable?'managed-source-unavailable':p.recordContract==='planned-reaction-v1'?reason:verified?'managed-source-current':e.source_type==='literature'?'external-reference-unverified':'current-formal-record',sourceAvailable,reason,documentId:source?.documentId||null,documentIds:[...recordDocuments].sort(),sourceFingerprint:progressHash([e.id,sourceAvailable,reason,proof,verified?.map(s=>s.sourceFingerprint||null)||null]),measurementChecks:e.provenance?.measurementChecks||null});
  if(reason!=='source-chain-limit'&&(sourceAvailable||p.recordContract!=='planned-reaction-v1'))cache.set(recordKey,checks.at(-1));
 }
 for(const id of evidenceIds)if(!records.some(e=>e.id===id))checks.push({id,sourceAvailable:false,reason:'record-missing-or-superseded',verification:'managed-source-unavailable',sourceFingerprint:progressHash([id,'record-missing-or-superseded'])});
 signal?.throwIfAborted();return {records,checks,documentIds:[...documentIds],available:evidenceIds.length>0&&checks.every(c=>c.sourceAvailable)};
}
