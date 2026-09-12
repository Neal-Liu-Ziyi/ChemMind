import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {MOLECULAR_IMAGE_PROFILE} from '../services/molecular-image-policy.mjs';
import {authorizeStructure} from './literature-structure-repository.mjs';
const regionsSQL=`SELECT p.id AS project_id,d.id AS document_id,e.id AS extraction_id,s.id AS chunk_set_id,r AS region FROM projects p JOIN research_programs g ON g.id=p.program_id JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id JOIN LATERAL(SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1)e ON TRUE JOIN LATERAL(SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON TRUE JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id CROSS JOIN LATERAL jsonb_array_elements(COALESCE(k.card->'structureCandidates'->'imageRegions','[]'))r WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND d.lifecycle_status='active'`;
export async function currentMolecularRegions(client={query},projectId=null,documentId=null){return(await client.query(regionsSQL+' AND ($1::text IS NULL OR p.id=$1) AND ($2::text IS NULL OR d.id=$2) ORDER BY p.id,d.id',[projectId,documentId])).rows;}
export async function queueMolecularImages(projectId=null,documentId=null){const regions=await currentMolecularRegions({query},projectId,documentId);let count=0;for(const r of regions){const result=await query("INSERT INTO literature_molecular_images(id,project_id,document_id,extraction_id,chunk_set_id,image_id,asset_hash,profile,input,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued') ON CONFLICT DO NOTHING",[`MIMG-${crypto.randomUUID()}`,r.project_id,r.document_id,r.extraction_id,r.chunk_set_id,r.region.id,r.region.assetHash,MOLECULAR_IMAGE_PROFILE,r.region]);count+=result.rowCount;}return {queued:count};}
export async function claimMolecularImage(){return withTransaction(async client=>{
 await client.query("UPDATE literature_molecular_images SET state='failed',error_code='ATTEMPTS_EXHAUSTED',lease_token=NULL,lease_until=NULL WHERE state='running' AND lease_until<NOW() AND attempts>=3");
 const row=(await client.query("SELECT m.id FROM literature_molecular_images m JOIN projects p ON p.id=m.project_id JOIN research_programs g ON g.id=p.program_id WHERE p.status='active' AND g.status='active' AND m.attempts<3 AND (m.state='queued' OR m.state='running' AND m.lease_until<NOW()) ORDER BY m.created_at FOR UPDATE OF m SKIP LOCKED LIMIT 1")).rows[0];if(!row)return null;
 return(await client.query("UPDATE literature_molecular_images SET state='running',attempts=attempts+1,lease_token=$2,lease_until=NOW()+INTERVAL '2 minutes',updated_at=NOW() WHERE id=$1 RETURNING *",[row.id,crypto.randomUUID()])).rows[0];
});}
export async function finishMolecularImage(job,state,result=null,error=null){return withTransaction(async client=>{
 if(!['completed','failed'].includes(state))throw new Error('Invalid molecular image outcome');
 const current=(await currentMolecularRegions(client,job.project_id,job.document_id)).find(r=>r.chunk_set_id===job.chunk_set_id&&r.region.id===job.image_id&&r.region.assetHash===job.asset_hash);
 if(!current){state='stale';result=null;error='MOLECULAR_SOURCE_CHANGED';}
 return!!(await client.query("UPDATE literature_molecular_images SET state=$3,result=$4,error_code=$5,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() RETURNING id",[job.id,job.lease_token,state,result,error])).rowCount;
});}
export async function molecularImageResults(projectId,documentIds){return(await query('SELECT id,image_id,chunk_set_id,asset_hash,state,result,error_code,updated_at FROM literature_molecular_images WHERE project_id=$1 AND document_id=ANY($2::text[]) AND profile=$3 ORDER BY created_at',[projectId,documentIds,MOLECULAR_IMAGE_PROFILE])).rows;}
export async function molecularImageAlive(job){return !!(await query("SELECT id FROM literature_molecular_images WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW()",[job.id,job.lease_token])).rowCount;}
export async function controlMolecularImages(projectId,documentId,action){
 await authorizeStructure(projectId,documentId,undefined,true);if(!['retry','cancel'].includes(action))throw new Error('Unknown molecular image action');
 if(action==='retry'){await queueMolecularImages(projectId,documentId);await query("UPDATE literature_molecular_images SET state='queued',attempts=0,error_code=NULL,result=NULL,updated_at=NOW() WHERE project_id=$1 AND document_id=$2 AND profile=$3 AND state IN ('failed','cancelled')",[projectId,documentId,MOLECULAR_IMAGE_PROFILE]);}
 else await query("UPDATE literature_molecular_images SET state='cancelled',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE project_id=$1 AND document_id=$2 AND state IN ('queued','running')",[projectId,documentId]);
 return {images:await molecularImageResults(projectId,[documentId])};
}
