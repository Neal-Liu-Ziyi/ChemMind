import {query,withTransaction} from './database.mjs';
import {authorizeStructure,getDocumentStructure} from './literature-structure-repository.mjs';
import {buildLiteratureChunks,CHUNK_PROFILE} from '../services/literature-chunk-policy.mjs';
import {structureHash} from '../services/literature-structure-policy.mjs';

export async function prepareLiteratureChunks(projectId,documentId,extractionId){
  const doc=await authorizeStructure(projectId,documentId,undefined,true);
  const extraction=await getDocumentStructure(projectId,documentId,extractionId);
  if(extraction.state!=='completed')throw new Error('Complete structure parsing before chunk preparation');
  const existing=await query('SELECT id,summary FROM literature_chunk_sets WHERE extraction_id=$1 AND profile_hash=$2',[extractionId,structureHash(CHUNK_PROFILE)]);
  if(existing.rows[0])return existing.rows[0];
  const model=buildLiteratureChunks({...extraction,documentId,sourceHash:doc.sha256});
  return withTransaction(async client=>{
    const current=await authorizeStructure(projectId,documentId,client,true);
    if(current.sha256!==doc.sha256)throw new Error('Document changed');
    // Publication is atomic; concurrent requests wait for the same set's commit.
    const inserted=await client.query(`INSERT INTO literature_chunk_sets(id,extraction_id,profile,profile_hash,source_hash,summary)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(extraction_id,profile_hash) DO NOTHING RETURNING id,summary`,[model.id,extractionId,model.profile,model.profileHash,model.sourceHash,model.summary]);
    if(!inserted.rowCount)return (await client.query('SELECT id,summary FROM literature_chunk_sets WHERE extraction_id=$1 AND profile_hash=$2',[extractionId,model.profileHash])).rows[0];
    for(const rep of model.representations)await client.query(`INSERT INTO literature_text_representations(id,extraction_id,block_id,annotation_id,cell_id,kind,text_content,text_hash,locators,provenance)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO NOTHING`,[rep.id,extractionId,rep.blockId,rep.annotationId,rep.cellId,rep.kind,rep.text,rep.textHash,JSON.stringify(rep.locators),rep.provenance]);
    for(const c of model.chunks)await client.query(`INSERT INTO literature_chunks(id,set_id,ordinal,kind,section_path,retrieval_text,text_hash,token_count,members,context_members,segments,source_objects,issues,eligible)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,[c.id,model.id,c.ordinal,c.kind,JSON.stringify(c.sectionPath),c.retrievalText,c.textHash,c.tokenCount,JSON.stringify(c.members),JSON.stringify(c.contextMembers),JSON.stringify(c.segments),{blockIds:c.sourceBlockIds,locators:c.locators,assets:c.assets},JSON.stringify(c.issues),c.eligible]);
    return inserted.rows[0];
  });
}
export async function getLiteratureChunks(projectId,documentId,extractionId){
  await authorizeStructure(projectId,documentId);
  const sets=await query(`SELECT s.* FROM literature_chunk_sets s JOIN literature_extractions e ON e.id=s.extraction_id WHERE e.document_id=$1 AND e.id=$2 ORDER BY s.created_at DESC`,[documentId,extractionId]);
  if(!sets.rows.length)return {sets:[],chunks:[]};
  const rows=await query('SELECT * FROM literature_chunks WHERE set_id=$1 ORDER BY ordinal',[sets.rows[0].id]);
  return {sets:sets.rows,chunks:rows.rows};
}
export async function getChunkSource(projectId,documentId,extractionId,representationId){
  await authorizeStructure(projectId,documentId);
  const result=await query(`SELECT r.* FROM literature_text_representations r JOIN literature_extractions e ON e.id=r.extraction_id
    WHERE e.document_id=$1 AND e.id=$2 AND r.id=$3`,[documentId,extractionId,representationId]);
  if(!result.rows[0])throw new Error('Source representation not available in this document');return result.rows[0];
}
