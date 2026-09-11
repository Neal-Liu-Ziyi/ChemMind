import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {STRUCTURE_PROFILE,structureHash} from '../services/literature-structure-policy.mjs';
import {applyDocumentEnrichment} from '../services/document-enrichment-policy.mjs';
import {repairVisualAssociations} from '../services/visual-association-policy.mjs';
import {applyTableRepairs,TABLE_REPAIR_VERSION} from '../services/table-repair-policy.mjs';

export async function authorizeStructure(projectId,documentId,client={query},writable=false){
  const result=await client.query(`SELECT d.*,p.status AS project_status,p.mode AS project_mode FROM literature_documents d
    JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1
    JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
    WHERE d.id=$2 AND d.lifecycle_status='active'`,[projectId,documentId]);
  const doc=result.rows[0];if(!doc)throw new Error('Document not available in this project');
  if(writable&&(doc.project_status!=='active'||doc.project_mode==='public-sandbox'))throw new Error('Select an active research project');
  return doc;
}
export async function queueDocumentStructure(projectId,documentId){
  return withTransaction(async client=>{
    const doc=await authorizeStructure(projectId,documentId,client,true);
    if(doc.status==='processing')throw new Error('PDF ingestion is still processing');
    // Acceleration policy changes must not reparse already-completed documents.
    const compatible=await client.query(`SELECT id,state FROM literature_extractions WHERE document_id=$1 AND source_sha256=$2 AND state='completed'
      AND (profile-'device'-'devicePolicy'-'formula')=($3::jsonb-'device'-'devicePolicy'-'formula')
      AND ($3::jsonb->>'formula'='false' OR profile->>'formula'='true') ORDER BY created_at DESC LIMIT 1`,[documentId,doc.sha256,STRUCTURE_PROFILE]);
    if(compatible.rows[0])return compatible.rows[0];
    const result=await client.query(`INSERT INTO literature_extractions(id,document_id,requested_project_id,source_sha256,profile,profile_hash,state)
      VALUES($1,$2,$3,$4,$5,$6,'queued') ON CONFLICT(document_id,source_sha256,profile_hash)
      DO UPDATE SET state='queued',requested_project_id=EXCLUDED.requested_project_id,error_message=NULL,failure_code=NULL,started_at=NULL
      WHERE literature_extractions.state IN ('failed','cancelled') RETURNING id,state`,
    [`EXT-${crypto.randomUUID()}`,documentId,projectId,doc.sha256,STRUCTURE_PROFILE,structureHash(STRUCTURE_PROFILE)]);
    return result.rows[0]||(await client.query('SELECT id,state FROM literature_extractions WHERE document_id=$1 AND source_sha256=$2 AND profile_hash=$3',[documentId,doc.sha256,structureHash(STRUCTURE_PROFILE)])).rows[0];
  });
}
export async function claimDocumentStructure(){
  const token=crypto.randomUUID();
  const result=await query(`UPDATE literature_extractions SET state='running',lease_token=$1,lease_until=NOW()+INTERVAL '20 minutes',error_message=NULL,failure_code=NULL,started_at=NOW()
    WHERE id=(SELECT e.id FROM literature_extractions e JOIN literature_documents d ON d.id=e.document_id
    JOIN projects p ON p.id=e.requested_project_id
    JOIN project_literature_links l ON l.project_id=p.id AND l.document_id=d.id
    WHERE d.lifecycle_status='active' AND p.status='active' AND p.mode<>'public-sandbox'
    AND (e.state='queued' OR (e.state='running' AND e.lease_until<NOW())) ORDER BY e.created_at FOR UPDATE OF e SKIP LOCKED LIMIT 1)
    RETURNING *`,[token]);return result.rows[0]||null;
}
export async function cancelDocumentStructures(projectId,documentIds=null){
  if(documentIds!==null&&(!Array.isArray(documentIds)||!documentIds.length||documentIds.length>200||documentIds.some(id=>typeof id!=='string')))throw new Error('Select between 1 and 200 documents');
  return withTransaction(async client=>{
    const project=(await client.query("SELECT status,mode FROM projects WHERE id=$1",[projectId])).rows[0];
    if(!project||project.status!=='active'||project.mode==='public-sandbox')throw new Error('Select an active research project');
    if(documentIds)for(const id of documentIds)await authorizeStructure(projectId,id,client,true);
    const result=await client.query(`UPDATE literature_extractions SET state='cancelled',lease_token=NULL,lease_until=NULL,error_message=NULL,failure_code='user-cancelled'
      WHERE requested_project_id=$1 AND state IN ('queued','running') AND ($2::text[] IS NULL OR document_id=ANY($2)) RETURNING id,document_id`,[projectId,documentIds]);
    return {cancelled:result.rows};
  });
}
export async function structureLeaseActive(job){
  return (await query("SELECT id FROM literature_extractions WHERE id=$1 AND state='running' AND lease_token=$2 AND lease_until>NOW()",[job.id,job.lease_token])).rowCount===1;
}
export async function queueDocumentStructures(projectId,documentIds){
  if(!Array.isArray(documentIds)||!documentIds.length||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))throw new Error('Select between 1 and 200 documents');
  const ids=[...new Set(documentIds)];
  // Validate all targets before dispatching any work, including cross-project IDs.
  for(const id of ids)await authorizeStructure(projectId,id,undefined,true);
  const results=[];
  for(const id of ids)try{results.push({documentId:id,...await queueDocumentStructure(projectId,id)});}catch(error){results.push({documentId:id,state:'failed-to-queue',error:error.message});}
  return {results};
}
export async function updateStructureProgress(job,phase,completedPages=null,totalPages=null,runtime={}){
  if(!['preparing','device-selection','cpu-fallback','parsing','extracting-regions','saving','chunking','completed','chunks-failed','failed'].includes(phase))return;
  const safeRuntime={};
  if(['cpu','cuda','mps'].includes(runtime.selectedDevice))safeRuntime.selectedDevice=runtime.selectedDevice;
  if(['gpu-memory-exhausted','gpu-operation-unsupported','gpu-probe-failed'].includes(runtime.fallbackReason))safeRuntime.fallbackReason=runtime.fallbackReason;
  if(runtime.stageDevices&&typeof runtime.stageDevices==='object')safeRuntime.stageDevices=Object.fromEntries(Object.entries(runtime.stageDevices).filter(([key,value])=>['layout','table','formula'].includes(key)&&typeof value==='string'&&/^(cpu|mps|cuda)(:\d+)?$/.test(value)));
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=200;
  if(totalPages!==null&&!valid(totalPages))return;
  if(completedPages!==null&&(!valid(completedPages)||!valid(totalPages)||completedPages>totalPages))return;
  await query(`INSERT INTO literature_extraction_progress(extraction_id,phase,completed_pages,total_pages,runtime)
    SELECT id,$3,$4,$5,$6 FROM literature_extractions WHERE id=$1 AND
    ((state='running' AND lease_token=$2) OR (state='completed' AND $3 IN ('chunking','completed','chunks-failed')))
    ON CONFLICT(extraction_id) DO UPDATE SET phase=EXCLUDED.phase,completed_pages=EXCLUDED.completed_pages,total_pages=EXCLUDED.total_pages,runtime=CASE WHEN EXCLUDED.phase='preparing' THEN EXCLUDED.runtime ELSE literature_extraction_progress.runtime||EXCLUDED.runtime END,updated_at=NOW()`,
  [job.id,job.lease_token,phase,completedPages,totalPages,safeRuntime]);
}
export async function publishDocumentStructure(job,model,storagePath,outputHash){
  return withTransaction(async client=>{
    const owned=await client.query(`SELECT id FROM literature_extractions WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() FOR UPDATE`,[job.id,job.lease_token]);
    if(!owned.rowCount)return false;
    const doc=await authorizeStructure(job.requested_project_id,job.document_id,client,true);
    if(doc.sha256!==job.source_sha256)throw new Error('Source document changed');
    for(const block of model.blocks)await client.query(`INSERT INTO literature_content_blocks(id,extraction_id,source_ref,ordinal,kind,parent_id,section_path,content,locators,annotations,content_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[block.id,job.id,block.sourceRef,block.ordinal,block.kind,block.parentId,JSON.stringify(block.sectionPath),block.content,JSON.stringify(block.locators),JSON.stringify(block.annotations),block.contentHash]);
    for(const link of model.links)await client.query(`INSERT INTO literature_block_links(id,extraction_id,from_block_id,to_block_id,relation,status,mention,candidates)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[link.id,job.id,link.fromBlockId,link.toBlockId,link.relation,link.status,link.mention,JSON.stringify(link.candidates)]);
    await client.query(`UPDATE literature_extractions SET state='completed',quality_state=$3,summary=$4,issues=$5,storage_path=$6,output_hash=$7,
      completed_at=NOW(),lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2`,[job.id,job.lease_token,model.qualityState,model.summary,JSON.stringify(model.issues),storagePath,outputHash]);
    return true;
  });
}
export async function failDocumentStructure(job,error,code='parser-failed'){
  await query(`UPDATE literature_extractions SET state='failed',error_message=$3,failure_code=$4,lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2 AND state='running'`,[job.id,job.lease_token,String(error).slice(0,800),code]);
}
export async function listDocumentStructures(projectId){
  const result=await query(`SELECT d.id AS document_id,d.title,d.doi,d.original_filename,d.page_count,d.extracted_page_count,d.status AS file_status,
    (SELECT COUNT(*)::int FROM project_literature_links WHERE document_id=d.id) AS linked_project_count,
    (SELECT COUNT(*)::int FROM literature_evidence_spans WHERE document_id=d.id) AS evidence_count,
    e.id,e.state,e.quality_state,e.summary,e.issues,e.error_message,e.failure_code,e.started_at,e.created_at,e.completed_at,
    enrichment.removed_blocks AS removed_decorations,COALESCE(jsonb_array_length(enrichment.metadata->'authors'),0)+COALESCE(jsonb_array_length(enrichment.metadata->'affiliations'),0) AS metadata_count,
    progress.phase AS progress_phase,progress.completed_pages,progress.total_pages,progress.updated_at AS progress_updated_at,progress.runtime AS device_runtime,
    chunks.id AS chunk_set_id,chunks.summary AS chunk_summary
    FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1 JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
    LEFT JOIN LATERAL (SELECT * FROM literature_extractions WHERE document_id=d.id ORDER BY created_at DESC LIMIT 1) e ON TRUE
    LEFT JOIN literature_document_enrichments enrichment ON enrichment.extraction_id=e.id
    LEFT JOIN literature_extraction_progress progress ON progress.extraction_id=e.id
    LEFT JOIN LATERAL (SELECT id,summary FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC LIMIT 1) chunks ON TRUE
    WHERE d.lifecycle_status='active' ORDER BY d.uploaded_at DESC`,[projectId]);return result.rows.map(({removed_decorations,metadata_count,...row})=>{
      const removed=new Set((removed_decorations||[]).map(b=>b.blockId));
      return {...row,summary:row.summary?{...row.summary,filteredDecorations:removed.size,figures:Math.max(0,(row.summary.figures||0)-removed.size),blocks:Math.max(0,(row.summary.blocks||0)-removed.size-Number(metadata_count||0))}:row.summary,issues:(row.issues||[]).filter(i=>!removed.has(i.blockId))};
    });
}
export async function getDocumentStructure(projectId,documentId,extractionId){
  await authorizeStructure(projectId,documentId);
  const result=await query(`SELECT id,state,profile,quality_state,summary,issues,error_message,storage_path,output_hash FROM literature_extractions
    WHERE id=$1 AND document_id=$2`,[extractionId,documentId]);
  if(!result.rows[0])throw new Error('Extraction not found');
  const [blocks,links]=await Promise.all([query('SELECT * FROM literature_content_blocks WHERE extraction_id=$1 ORDER BY ordinal',[extractionId]),query('SELECT * FROM literature_block_links WHERE extraction_id=$1',[extractionId])]);
  const [enrichment,formulas]=await Promise.all([query('SELECT * FROM literature_document_enrichments WHERE extraction_id=$1',[extractionId]),query('SELECT * FROM literature_formula_transcriptions WHERE extraction_id=$1',[extractionId])]);
  for(const formula of formulas.rows){const b=blocks.rows.find(b=>b.id===formula.block_id);if(b)b.annotations=[...b.annotations,{id:`${b.id}-A-formula-region-v1`,kind:'latex-transcription',origin:'model',reviewStatus:'unreviewed',payload:formula.result}];}
  const repairs=(await query('SELECT * FROM literature_table_repairs WHERE extraction_id=$1 AND profile_version=$2',[extractionId,TABLE_REPAIR_VERSION])).rows;
  return repairVisualAssociations(applyTableRepairs(applyDocumentEnrichment({...result.rows[0],blocks:blocks.rows,links:links.rows},enrichment.rows[0]),repairs));
}
