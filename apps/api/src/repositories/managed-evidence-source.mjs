import crypto from 'node:crypto';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {realpath} from 'node:fs/promises';
import {getLiteratureStorageRoot} from '../services/literature-service.mjs';

// Per-context cache only: a later refresh must observe archive, unlink and file
// replacement even when the immutable Evidence row itself has not changed.
export async function managedEvidenceDocument(client,projectId,documentId,cache=new Map(),{signal}={}){
 signal?.throwIfAborted();
 const key=`document:${projectId}:${documentId}`;
 if(cache.has(key))return cache.get(key);
 const work=(async()=>{
  const document=(await client.query(`SELECT d.id,d.sha256,d.storage_path,d.lifecycle_status,
    EXISTS(SELECT 1 FROM project_literature_links l JOIN projects p ON p.id=l.project_id
      JOIN research_programs g ON g.id=p.program_id WHERE l.document_id=d.id AND l.project_id=$1
      AND p.program_id=d.program_id AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox') AS linked
    FROM literature_documents d WHERE d.id=$2`,[projectId,documentId])).rows[0];
  signal?.throwIfAborted();
  if(!document||!document.linked||document.lifecycle_status!=='active')return {available:false,reason:'source-not-active',documentId};
  try{
   const root=await realpath(getLiteratureStorageRoot()),candidate=path.resolve(path.dirname(getLiteratureStorageRoot()),document.storage_path),target=await realpath(candidate);
   if(!target.startsWith(root+path.sep))return {available:false,reason:'source-file-unavailable',documentId};
   const hash=crypto.createHash('sha256');for await(const bytes of createReadStream(target,{signal:signal||undefined})){signal?.throwIfAborted();hash.update(bytes);}
   signal?.throwIfAborted();
   const actualHash=hash.digest('hex');
   return {available:actualHash===document.sha256,reason:actualHash===document.sha256?'source-current':'source-file-changed',documentId,sha256:document.sha256,actualHash};
  }catch(error){if(!['ENOENT','EACCES','EPERM','EISDIR','ENOTDIR'].includes(error.code))throw error;return {available:false,reason:'source-file-unavailable',documentId};}
 })();cache.set(key,work);return work;
}
