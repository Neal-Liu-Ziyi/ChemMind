import crypto from 'node:crypto';
import {query,withTransaction,boundedReadQuery} from './database.mjs';
export async function currentProjectChunks(projectId,{documentIds=null,excludeIds=[]}={},client={query:boundedReadQuery}){
 const p=(await client.query('SELECT p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
 if(!p)throw new Error('Project not found');
 if(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox')return [];
 return (await client.query(`SELECT c.*,d.id AS document_id,d.title,d.doi,e.id AS extraction_id,s.id AS chunk_set_id FROM projects p
 JOIN project_literature_links l ON l.project_id=p.id JOIN literature_documents d ON d.id=l.document_id AND d.program_id=p.program_id AND d.lifecycle_status='active'
 JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
 JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
 JOIN literature_chunks c ON c.set_id=s.id WHERE p.id=$1 AND ($2::text[] IS NULL OR d.id=ANY($2)) AND NOT(c.id=ANY($3::text[])) ORDER BY d.id,c.ordinal`,[projectId,documentIds,excludeIds])).rows;
}
export async function currentChunkVectors(rows,profileHash){
 if(!rows.length)return [];
 return (await boundedReadQuery('SELECT chunk_id,input_hash,vector FROM literature_chunk_vectors WHERE chunk_id=ANY($1::text[]) AND profile_hash=$2',[rows.map(r=>r.id),profileHash])).rows;
}
export async function claimChunkIndex(projectId=null){return withTransaction(async client=>{
 await client.query("INSERT INTO literature_chunk_index_state(project_id) SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' ON CONFLICT DO NOTHING");
 const row=(await client.query("SELECT s.* FROM literature_chunk_index_state s JOIN projects p ON p.id=s.project_id JOIN research_programs g ON g.id=p.program_id WHERE s.retry_at<=NOW() AND (s.lease_until IS NULL OR s.lease_until<NOW()) AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND ($1::text IS NULL OR s.project_id=$1) ORDER BY s.retry_at,s.project_id FOR UPDATE OF s SKIP LOCKED LIMIT 1",[projectId])).rows[0];
 if(!row)return null;
 const token=crypto.randomUUID();await client.query("UPDATE literature_chunk_index_state SET lease_token=$2,lease_until=NOW()+INTERVAL '120 seconds',state='building' WHERE project_id=$1",[row.project_id,token]);return {...row,lease_token:token};
 });}
export async function saveChunkVectorBatch(job,profile,batch,vectors){return withTransaction(async client=>{
 const locked=(await client.query('SELECT project_id FROM literature_chunk_index_state WHERE project_id=$1 AND lease_token=$2 AND lease_until>NOW() FOR UPDATE',[job.project_id,job.lease_token])).rows[0];if(!locked)throw new Error('Chunk index lease expired');
 const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[job.project_id])).rowCount;if(!active)throw new Error('Project no longer eligible for indexing');
 for(let i=0;i<batch.length;i++)await client.query('INSERT INTO literature_chunk_vectors(chunk_id,profile_hash,input_hash,dimensions,vector) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[batch[i].row.id,profile.hash,batch[i].input.hash,profile.dimensions,vectors[i]]);
 await client.query("UPDATE literature_chunk_index_state SET lease_until=NOW()+INTERVAL '120 seconds',profile=$3,profile_hash=$4,updated_at=NOW() WHERE project_id=$1 AND lease_token=$2",[job.project_id,job.lease_token,profile,profile.hash]);
 });}
export async function updateChunkIndexProgress(job,profile,{total,indexed,skipped}){const r=await query("UPDATE literature_chunk_index_state SET profile=$3,profile_hash=$4,total=$5,indexed=$6,skipped=$7,lease_until=NOW()+INTERVAL '120 seconds',updated_at=NOW() WHERE project_id=$1 AND lease_token=$2 AND lease_until>NOW()",[job.project_id,job.lease_token,profile,profile.hash,total,indexed,skipped]);if(!r.rowCount)throw new Error('Chunk index lease expired');}
export async function finishChunkIndex(job,{profile,state,total=0,indexed=0,skipped=0,errorCode=null}){
 await query("UPDATE literature_chunk_index_state SET profile=COALESCE($3,profile),profile_hash=COALESCE($4,profile_hash),state=$5,total=$6,indexed=$7,skipped=$8,error_code=$9,lease_token=NULL,lease_until=NULL,retry_at=NOW()+INTERVAL '30 seconds',updated_at=NOW() WHERE project_id=$1 AND lease_token=$2",[job.project_id,job.lease_token,profile||null,profile?.hash||null,state,total,indexed,skipped,errorCode]);
}
export async function chunkIndexState(projectId){return (await query('SELECT state,total,indexed,skipped,error_code,profile,updated_at FROM literature_chunk_index_state WHERE project_id=$1',[projectId])).rows[0]||null;}
