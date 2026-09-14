import crypto from 'node:crypto';
import {currentRecordSources} from './current-record-sources.mjs';
const emptyHash=crypto.createHash('sha256').update('[]').digest('hex');

export async function hypothesisRelationDependencies(client,projectId,hypothesisIds,{excludeApprovalVersionId=null,cache=new Map()}={}){
 const result=await client.query(`WITH linked AS (
   SELECT l.id,l.hypothesis_id,l.evidence_id,l.relationship,l.rationale,e.title,
     ROW_NUMBER() OVER(PARTITION BY l.hypothesis_id,l.relationship ORDER BY l.created_at,l.id) AS relation_position
   FROM current_hypothesis_evidence_links l JOIN evidence_records e ON e.id=l.evidence_id AND e.project_id=l.project_id
   WHERE l.project_id=$1 AND l.hypothesis_id=ANY($2::text[])
     AND ($3::text IS NULL OR NOT EXISTS (
       SELECT 1 FROM experiment_result_revisions v
       JOIN experiment_result_records r ON r.id=v.result_id AND r.project_id=v.project_id
       JOIN research_experiment_approvals a ON a.project_id=r.project_id AND a.version_id=$3
       CROSS JOIN LATERAL jsonb_array_elements(a.records->'experiments') x
       WHERE v.evidence_id=l.evidence_id AND v.project_id=l.project_id AND r.experiment_id=x->>'experimentId'
     ))
 ), ranked AS (
   SELECT *,ROW_NUMBER() OVER(PARTITION BY hypothesis_id ORDER BY relation_position,relationship,id) AS position FROM linked
 ) SELECT hypothesis_id,COUNT(*)::int AS total,
   array_agg(evidence_id ORDER BY id) AS evidence_ids,
   encode(sha256(convert_to(string_agg(id,',' ORDER BY id),'UTF8')),'hex') AS relation_hash,
   jsonb_build_object('supporting',COUNT(*) FILTER(WHERE relationship='supporting'),'opposing',COUNT(*) FILTER(WHERE relationship='opposing'),'context',COUNT(*) FILTER(WHERE relationship='context')) AS counts,
   jsonb_agg(jsonb_build_object('linkId',id,'evidenceId',evidence_id,'relationship',relationship,'rationale',rationale,'title',title) ORDER BY position) FILTER(WHERE position<=20) AS relations
   FROM ranked GROUP BY hypothesis_id`,[projectId,hypothesisIds,excludeApprovalVersionId]);
 const evidenceIds=[...new Set(result.rows.flatMap(r=>r.evidence_ids))];
 const lineage=evidenceIds.length?await currentRecordSources(client,projectId,evidenceIds,{cache}):{checks:[]};
 const byEvidence=new Map(lineage.checks.map(c=>[c.id,c]));
 return new Map(hypothesisIds.map(id=>{
   const links=result.rows.find(r=>r.hypothesis_id===id),relations=links?.relations||[];
   const binding=(links?.evidence_ids||[]).map(eid=>[eid,byEvidence.get(eid)?.sourceFingerprint||null]);
   const fingerprint=links?crypto.createHash('sha256').update(JSON.stringify([links.relation_hash,binding])).digest('hex'):emptyHash;
   return [id,{evidenceRelationHash:fingerprint,evidenceRelations:relations.map(r=>({...r,sourceAvailable:byEvidence.get(r.evidenceId)?.sourceAvailable!==false,sourceReason:byEvidence.get(r.evidenceId)?.reason})),evidenceRelationCounts:links?.counts||{supporting:0,opposing:0,context:0},unavailableEvidenceRelations:(links?.evidence_ids||[]).filter(eid=>byEvidence.get(eid)?.sourceAvailable===false).length,omittedEvidenceRelations:Math.max(0,(links?.total||0)-relations.length)}];
 }));
}
