import {query,withTransaction} from './database.mjs';
import {encodeMolecule,depictMolecule} from '@auto-r/chemistry';
import {scanForSensitiveData} from '@auto-r/agent';
import {currentMolecularRegions,molecularImageResults} from './molecular-image-repository.mjs';
import {molecularCandidateHash,reviewedMolecularCandidates} from '../services/molecular-candidate-review-policy.mjs';
import {scientificGraphHash} from '../services/scientific-graph-policy.mjs';
export async function reviewMolecularCandidate(projectId,documentId,input){
 if(!input||!['correct','exclude','restore'].includes(input.action)||!Number.isInteger(input.candidateIndex)||input.candidateIndex<0||input.candidateIndex>15||!Number.isInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.sourceHash!=='string'||typeof input.imageTaskId!=='string'||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>1000||!/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId||'')||!scanForSensitiveData(input).safe)throw new Error('请选择候选并说明纠正或排除的原因。');
 let payload={};if(input.action==='correct'){
  if(typeof input.smiles!=='string'||!input.smiles.trim()||input.smiles.length>2000||/[*>]/.test(input.smiles)||input.smiles.includes('<'))throw new Error('请提供完整具体的分子 SMILES；扩展式仍保留待核查。');
  const encoded=await encodeMolecule(input.smiles);if(encoded.status!=='validated')throw new Error('纠正后的 SMILES 无法解析。');payload={smiles:input.smiles,canonicalSmiles:encoded.canonicalSmiles,svg:await depictMolecule(encoded.canonicalSmiles)};
 }
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rows[0];if(!active)throw new Error('Select an active research project');
  const row=(await client.query("SELECT * FROM literature_molecular_images WHERE id=$1 AND project_id=$2 AND document_id=$3 AND state='completed' FOR UPDATE",[input.imageTaskId,projectId,documentId])).rows[0];if(!row?.result?.molecules[input.candidateIndex])throw new Error('当前项目没有这项图像候选。');
  if(!(await currentMolecularRegions(client,projectId,documentId)).some(r=>r.chunk_set_id===row.chunk_set_id&&r.region.id===row.image_id&&r.region.assetHash===row.asset_hash))throw new Error('原图或文献版本已变化，不能修改旧候选。');
  const hash=scientificGraphHash(input),prior=(await client.query('SELECT request_hash FROM literature_molecular_candidate_reviews WHERE project_id=$1 AND request_id=$2',[projectId,input.requestId])).rows[0];if(prior){if(prior.request_hash!==hash)throw new Error('同一请求不能改变内容。');return;}
  if(molecularCandidateHash(row,input.candidateIndex)!==input.sourceHash)throw new Error('原图候选绑定已变化，请重新核对。');
  const history=(await client.query('SELECT * FROM literature_molecular_candidate_reviews WHERE image_task_id=$1 AND candidate_index=$2 ORDER BY version',[row.id,input.candidateIndex])).rows,current=reviewedMolecularCandidates(row,history)[input.candidateIndex];
  if(current.reviewVersion!==input.expectedVersion)throw new Error('候选已有较新反馈，请刷新后核对。');
  if(input.action==='restore'&&!current.excluded||input.action==='exclude'&&current.excluded)throw new Error('候选状态已变化，请刷新后核对。');
  await client.query('INSERT INTO literature_molecular_candidate_reviews(project_id,image_task_id,candidate_index,version,source_hash,action,payload,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[projectId,row.id,input.candidateIndex,current.reviewVersion+1,input.sourceHash,input.action,payload,input.reason.trim(),input.requestId,hash]);
 });return {images:await molecularImageResults(projectId,[documentId]),formalRecordsWritten:false};
}
