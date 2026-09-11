import {researchProposalSources} from './research-proposal-repository.mjs';
export async function currentRecordSources(client,projectId,evidenceIds){
 const records=(await client.query(`SELECT e.*,EXISTS(SELECT 1 FROM current_experiment_results r WHERE r.project_id=e.project_id AND r.evidence_id=e.id AND r.researcher_confirmed) AS internal_result
  FROM evidence_records e WHERE e.project_id=$1 AND e.id=ANY($2::text[]) AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id) ORDER BY e.id`,[projectId,evidenceIds])).rows;
 const checks=[],documentIds=new Set();let available=records.length===evidenceIds.length&&records.length>0;
 for(const e of records){
  let verified=null,locator=e.source_locator||'';
  if(e.provenance?.source?.documentId){const source=e.provenance.source;documentIds.add(source.documentId);verified=await researchProposalSources(client,projectId,e.provenance.jobId||e.id,{hypotheses:[{evidence:[source]}]});if(!verified)available=false;}
  else if(e.source_type==='literature'){
   const span=(await client.query('SELECT * FROM literature_evidence_spans WHERE project_id=$1 AND evidence_id=$2',[projectId,e.id])).rows[0];
   if(span){documentIds.add(span.document_id);verified=await researchProposalSources(client,projectId,e.id,{hypotheses:[{evidence:[{sourceId:e.id,documentId:span.document_id,quote:span.quoted_text,pages:[span.page_number],title:e.source_title}]}]});if(!verified)available=false;}
  }
  if(e.provenance?.files?.[0]?.fileId)locator=`/api/projects/${encodeURIComponent(projectId)}/experiment-raw-files/${encodeURIComponent(e.provenance.files[0].fileId)}`;
  checks.push({id:e.id,label:e.title,basis:e.evidence_basis,sourceType:e.source_type,quote:e.summary,url:verified?.[0]?.url||(/^(?:\/api\/projects\/|https?:\/\/)/.test(locator)?locator:''),locator:e.source_locator||'',verification:verified?'managed-source-current':'current-formal-record',measurementChecks:e.provenance?.measurementChecks||null});
 }
 return {records,checks,documentIds:[...documentIds],available};
}
