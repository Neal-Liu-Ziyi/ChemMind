import path from 'node:path';
import crypto from 'node:crypto';
import {realpath} from 'node:fs/promises';
import {query,withTransaction} from './database.mjs';
import {authorizeStructure,getDocumentStructure} from './literature-structure-repository.mjs';
import {getProjectLiteratureFile,getLiteratureStorageRoot} from '../services/literature-service.mjs';
import {readStructureAsset} from '../services/literature-structure-service.mjs';
import {prepareLiteratureChunks} from './literature-chunk-repository.mjs';
import {TABLE_REPAIR_VERSION,suspectTable,tableRepairHash} from '../services/table-repair-policy.mjs';
import {inspectTableRegion} from '../services/table-repair-service.mjs';
let busy=false;
export async function repairOneTable(projectId,documentId,extractionId,blockId,{inspect=inspectTableRegion,signal}={}){
 const doc=await authorizeStructure(projectId,documentId,undefined,true),structure=await getDocumentStructure(projectId,documentId,extractionId),block=structure.blocks.find(b=>b.id===blockId);
 if(!block)throw new Error('Table source not found');
 const cached=(await query('SELECT * FROM literature_table_repairs WHERE extraction_id=$1 AND block_id=$2 AND profile_version=$3 AND source_block_hash=$4',[extractionId,blockId,TABLE_REPAIR_VERSION,block.content_hash])).rows[0];if(cached)return cached;
 if(!suspectTable(block))throw new Error('Table does not meet the bounded repair trigger');
 const {contents}=await getProjectLiteratureFile(projectId,documentId),asset=block.content.assets[0];await readStructureAsset(projectId,documentId,extractionId,asset.filename);
 if(crypto.createHash('sha256').update(contents).digest('hex')!==doc.sha256)throw new Error('Source PDF hash mismatch');
 const base=path.resolve(path.dirname(getLiteratureStorageRoot()),'structure'),filename=path.resolve(base,structure.storage_path,asset.filename);if(!filename.startsWith(base+path.sep)||await realpath(filename)!==filename)throw new Error('Invalid table image path');
 const result=process.platform==='darwin'||inspect!==inspectTableRegion?await inspect(block,contents,filename,{signal}):{state:'unavailable',reason:'local-image-check-requires-macos'};
 signal?.throwIfAborted();
 if(!['accepted','needs-review','unavailable'].includes(result?.state))throw new Error('Invalid table repair outcome');
 const row=await withTransaction(async client=>{
  const current=await authorizeStructure(projectId,documentId,client,true);if(current.sha256!==doc.sha256)throw new Error('Document changed during table repair');
  const program=(await client.query('SELECT status FROM research_programs WHERE id=$1 FOR SHARE',[current.program_id])).rows[0];if(program?.status!=='active')throw new Error('Research program is no longer active');
  const latest=(await client.query('SELECT id FROM literature_extractions WHERE document_id=$1 AND source_sha256=$2 AND state=$3 ORDER BY created_at DESC,id DESC LIMIT 1',[documentId,doc.sha256,'completed'])).rows[0];if(latest?.id!==extractionId)throw new Error('Extraction changed during repair');
  return (await client.query('INSERT INTO literature_table_repairs(extraction_id,block_id,profile_version,source_block_hash,state,result,result_hash) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING *',[extractionId,blockId,TABLE_REPAIR_VERSION,block.content_hash,result.state,result,tableRepairHash(result)])).rows[0]||(await client.query('SELECT * FROM literature_table_repairs WHERE extraction_id=$1 AND block_id=$2 AND profile_version=$3 AND source_block_hash=$4',[extractionId,blockId,TABLE_REPAIR_VERSION,block.content_hash])).rows[0];
 });
 if(row.state==='accepted')await prepareLiteratureChunks(projectId,documentId,extractionId);
 return row;
}
export async function pendingTableRepairs(){
 const rows=(await query(`SELECT DISTINCT ON(b.id) b.*,p.id AS project_id,d.id AS document_id FROM literature_content_blocks b
 JOIN literature_extractions e ON e.id=b.extraction_id JOIN literature_documents d ON d.id=e.document_id AND d.sha256=e.source_sha256
 JOIN project_literature_links l ON l.document_id=d.id JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
 JOIN research_programs g ON g.id=p.program_id
 WHERE b.kind='table' AND e.state='completed' AND d.lifecycle_status='active' AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
 AND e.id=(SELECT id FROM literature_extractions WHERE document_id=d.id AND state='completed' AND source_sha256=d.sha256 ORDER BY created_at DESC,id DESC LIMIT 1)
 AND NOT EXISTS(SELECT 1 FROM literature_table_repairs r WHERE r.block_id=b.id AND r.profile_version=$1 AND r.source_block_hash=b.content_hash)
 ORDER BY b.id,p.id`,[TABLE_REPAIR_VERSION])).rows;
 return rows.filter(suspectTable);
}
export function startTableRepairLoop(){
 const controller=new AbortController(),backoff=new Map();let stopped=false;
 const tick=async()=>{if(stopped||busy)return;busy=true;try{const row=(await pendingTableRepairs()).find(r=>(backoff.get(r.id)||0)<Date.now());if(row)try{await repairOneTable(row.project_id,row.document_id,row.extraction_id,row.id,{signal:controller.signal});}catch(error){backoff.set(row.id,Date.now()+120000);console.error('Table repair deferred:',error.code||error.name);}}catch(error){console.error('Table repair scan deferred:',error.code||error.name);}finally{busy=false;}};
 const timer=setInterval(tick,15000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);controller.abort();};
}
