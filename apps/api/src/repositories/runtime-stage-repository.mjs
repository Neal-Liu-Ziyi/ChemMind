import {query} from './database.mjs';
import {buildRuntimeStages} from '../services/runtime-stage-policy.mjs';
export async function getRuntimeStages(projectId){
 const docs=(await query(`SELECT d.id,d.lifecycle_status,d.uploaded_at AS imported_at,
  e.state AS extraction_state,e.lease_until AS extraction_lease_until,e.started_at AS extraction_started_at,GREATEST(ep.updated_at,e.completed_at) AS extraction_updated_at,
  done.id AS completed_extraction_id,s.id AS set_id,s.created_at AS chunk_created_at,k.chunk_set_id AS card_set_id,k.updated_at AS card_updated_at
  FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1
  JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
  LEFT JOIN LATERAL(SELECT * FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 ORDER BY created_at DESC,id DESC LIMIT 1)e ON TRUE
  LEFT JOIN literature_extraction_progress ep ON ep.extraction_id=e.id
  LEFT JOIN LATERAL(SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1)done ON TRUE
  LEFT JOIN LATERAL(SELECT id,created_at FROM literature_chunk_sets WHERE extraction_id=done.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON TRUE
  LEFT JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id AND k.document_id=d.id
  WHERE d.lifecycle_status='active' ORDER BY d.id`,[projectId])).rows;
 const actions=(await query(`SELECT a.id,'source-action' AS kind,a.state,'reading' AS phase,a.attempts AS attempt,a.lease_until,
  (SELECT MAX(created_at) FROM research_action_events WHERE action_id=a.id AND state='running') AS started_at,a.updated_at,
  CASE WHEN jsonb_typeof(a.resume_state->'rounds')='array' THEN (SELECT COALESCE(SUM(CASE WHEN jsonb_typeof(r->'rows')='array' THEN jsonb_array_length(r->'rows') END),0) FROM jsonb_array_elements(a.resume_state->'rounds') r) END AS source_units,
  a.resume_state#>'{rounds,-1,assessment,cumulativeBudget,tokens}' AS source_tokens,
  (SELECT COALESCE(jsonb_agg(DISTINCT ch.key),'[]'::jsonb) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.resume_state->'rounds')='array' THEN a.resume_state->'rounds' ELSE '[]'::jsonb END) r
   CROSS JOIN LATERAL jsonb_each(COALESCE(r#>'{retrievalTrace,fusion,channels}','{}'::jsonb)) ch WHERE ch.value->>'status'='completed') AS channels
  FROM research_action_runs a JOIN projects p ON p.id=a.project_id JOIN research_programs g ON g.id=p.program_id
  WHERE a.project_id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND a.kind='read-source' AND a.state IN ('queued','running') ORDER BY a.created_at,a.id`,[projectId])).rows;
 const chats=(await query(`SELECT id,'paper-chat' AS kind,state,phase,activity_attempt AS attempt,lease_until,execution_started_at AS started_at,updated_at,
  progress->'chunks' AS source_units,progress->'sourceTokens' AS source_tokens,'[]'::jsonb AS channels
  FROM research_chat_jobs WHERE project_id=$1 AND EXISTS(SELECT 1 FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox') AND state IN ('queued','running','awaiting-budget')
  AND (progress?'analysisStage' OR progress->>'mode'='imported' OR progress?'literatureAcquisition') ORDER BY sequence`,[projectId])).rows;
 return buildRuntimeStages(docs,[...actions,...chats]);
}
