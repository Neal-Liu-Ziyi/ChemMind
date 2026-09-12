import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {getProjectKnowledgeCards} from './literature-card-repository.mjs';
import {loadPaperEvaluationSuite} from '../services/paper-evaluation-inputs.mjs';
import {checkPaperQuality,paperQualityFingerprint,PAPER_QUALITY_VERSION} from '../services/paper-quality-policy.mjs';
import {getChunkDenseStatus} from '../services/chunk-dense-service.mjs';
import {getMolecularQualityStatus} from '../services/molecular-quality-status.mjs';
async function assertProject(projectId,client={query},writable=false){const p=(await client.query('SELECT p.id,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];if(!p)throw new Error('Project not found');if(writable&&(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox'))throw new Error('Select an active research project');return p;}
async function inputs(projectId){const library=await getProjectKnowledgeCards(projectId);let suite;try{suite=await loadPaperEvaluationSuite();}catch(error){if(error.code!=='ENOENT')throw error;suite={version:'development-cases-unavailable',cases:[]};}return {library,suite,inputHash:paperQualityFingerprint(library,suite)};}
export async function getPaperQuality(projectId){
 const project=await assertProject(projectId);
 const {library,inputHash}=await inputs(projectId);
 const rows=(await query('SELECT id,input_hash,policy_version,report,created_at FROM paper_quality_checks WHERE project_id=$1 ORDER BY created_at DESC,id DESC LIMIT 20',[projectId])).rows;
 const current=rows.find(r=>r.input_hash===inputHash&&r.policy_version===PAPER_QUALITY_VERSION)||(await query('SELECT id,input_hash,policy_version,report,created_at FROM paper_quality_checks WHERE project_id=$1 AND input_hash=$2 AND policy_version=$3',[projectId,inputHash,PAPER_QUALITY_VERSION])).rows[0]||null;
 const runtimeStages=await getRuntimeStages(projectId,library);
 return {projectId,inputHash,editable:project.status==='active'&&project.program_status==='active'&&project.mode!=='public-sandbox',preparation:{total:library.cards.length+library.pending.length,ready:library.cards.length,pending:library.pending.length},runtimeStages,denseIndex:await getChunkDenseStatus(projectId),molecularEvaluation:await getMolecularQualityStatus(),current,history:rows.map(({report,...r})=>({...r,status:report.status}))};
}
async function getRuntimeStages(projectId,library){
 const docs=(await query("SELECT DISTINCT ON(d.id) d.id,d.lifecycle_status,d.status,e.state AS extraction_state,s.id AS set_id,k.chunk_set_id FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1 LEFT JOIN LATERAL(SELECT state FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 ORDER BY created_at DESC LIMIT 1)e ON TRUE LEFT JOIN LATERAL(SELECT id FROM literature_chunk_sets WHERE extraction_id=(SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC LIMIT 1) ORDER BY created_at DESC LIMIT 1)s ON TRUE LEFT JOIN literature_knowledge_cards k ON k.document_id=d.id WHERE d.lifecycle_status='active' ORDER BY d.id",[projectId])).rows;
 const imported=docs.length,parsed=docs.filter(d=>d.extraction_state==='completed').length,chunked=docs.filter(d=>d.set_id).length,cards=docs.filter(d=>d.chunk_set_id).length;
 return {version:'runtime-stages-v1',stages:{import:{status:imported?'completed':'empty',total:imported,ready:imported,pending:0},parsing:{status:parsed===imported?'completed':parsed?'partial':imported?'pending':'empty',total:imported,ready:parsed,pending:imported-parsed},chunking:{status:chunked===imported?'completed':chunked?'partial':imported?'pending':'empty',total:imported,ready:chunked,pending:imported-chunked},knowledgeCards:{status:cards===imported?'completed':cards?'partial':imported?'pending':'empty',total:imported,ready:cards,pending:imported-cards},relationshipChecks:{status:cards?'completed':'not-run',documents:cards,scope:'bounded source observations and candidate entries; scientific relation validation remains pending'},vectorIndex:{status:'reported-separately'},currentReading:{status:'not-running',sourceUnits:0,tokens:0,channels:[],reason:'No current source-reading action is executing'}},scope:'Operational stage visibility only; stage completion does not imply literature completeness or scientific correctness.'};
}
export async function runPaperQuality(projectId,expectedHash){
 await assertProject(projectId,{query},true);
 const input=await inputs(projectId);
 if(expectedHash!==input.inputHash)throw new Error('文献已更新，请刷新后重新检查。');
 const report=await checkPaperQuality(input.library,input.suite);
 return withTransaction(async client=>{
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
  await assertProject(projectId,client,true);
  const fresh=await inputs(projectId);if(fresh.inputHash!==input.inputHash)throw new Error('检查期间文献已更新，请重新检查。');
  const id=`PQC-${crypto.randomUUID()}`;
  const added=await client.query('INSERT INTO paper_quality_checks(id,project_id,input_hash,policy_version,report) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id,input_hash,policy_version) DO NOTHING RETURNING *',[id,projectId,input.inputHash,PAPER_QUALITY_VERSION,report]);
  return added.rows[0]||(await client.query('SELECT * FROM paper_quality_checks WHERE project_id=$1 AND input_hash=$2 AND policy_version=$3',[projectId,input.inputHash,PAPER_QUALITY_VERSION])).rows[0];
 });
}
