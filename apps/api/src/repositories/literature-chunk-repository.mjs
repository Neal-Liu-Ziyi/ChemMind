import {query,withTransaction,boundedReadQuery} from './database.mjs';
import {authorizeStructure,getDocumentStructure} from './literature-structure-repository.mjs';
import {buildLiteratureChunks,CHUNK_PROFILE} from '../services/literature-chunk-policy.mjs';
import {structureHash} from '../services/literature-structure-policy.mjs';
import {localQueryTerms,classifyResearchChunk,prioritizeResearchChunks} from '../services/literature-retrieval-policy.mjs';
import {buildKnowledgeCard} from '../services/paper-query-policy.mjs';

export async function retrieveProjectChunks(projectId,{queries=[],documentIds=[],excludeIds=[],includeDiagnostics=false,preferSections=false,perDocumentLimit=6,signal}={}){
  if(!Array.isArray(documentIds)||documentIds.length>200||documentIds.some(id=>typeof id!=='string'))throw new Error('Invalid document selection');
  if(!Number.isInteger(perDocumentLimit)||perDocumentLimit<1||perDocumentLimit>128)throw new Error('Invalid per-document candidate limit');
  const terms=localQueryTerms(queries);
  if(!terms.length)throw Object.assign(new Error('Local literature retrieval requires meaningful keywords'),{code:'LOCAL_QUERY_REQUIRED'});
  const search=terms.map(term=>'"'+term+'"').join(' OR ');
  // These are alternative search terms, not a proximity query. Cover-density
  // ranking can take minutes for broad OR queries over repetitive chemistry text.
  const result=await boundedReadQuery(`SELECT d.id AS document_id,d.title,d.doi,e.id AS extraction_id,s.id AS chunk_set_id,c.* FROM literature_documents d
    JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1
    JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
    LEFT JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND state='completed' AND source_sha256=d.sha256 ORDER BY created_at DESC LIMIT 1) e ON TRUE
    LEFT JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC LIMIT 1) s ON TRUE
    LEFT JOIN LATERAL (SELECT c.*,ts_rank(to_tsvector('english',c.retrieval_text),websearch_to_tsquery('english',$2)) AS rank
      FROM literature_chunks c WHERE c.set_id=s.id AND c.eligible AND NOT(c.id=ANY($4::text[]))
      ORDER BY rank DESC,CHAR_LENGTH(c.retrieval_text) DESC,c.ordinal LIMIT 128) c ON TRUE
    WHERE d.lifecycle_status='active' AND d.id=ANY($3::text[]) ORDER BY c.rank DESC,d.id,c.ordinal`,[projectId,search,documentIds,excludeIds],{signal});
  const groups=new Map();for(const row of result.rows){if(!groups.has(row.document_id))groups.set(row.document_id,[]);groups.get(row.document_id).push(row);}
  const rows=[],documents=[];
  for(const [documentId,group] of groups){const candidates=group.filter(r=>r.id),ranked=prioritizeResearchChunks(candidates,{preferSections}),first=group[0];
    rows.push(...ranked.slice(0,perDocumentLimit));documents.push({documentId,hasStructure:!!first.extraction_id,hasChunks:!!first.chunk_set_id,candidates:candidates.length,usable:ranked.length,filtered:candidates.filter(r=>classifyResearchChunk(r).role!=='research').length,reason:!first.extraction_id?'needs-structure':!first.chunk_set_id?'needs-chunks':!ranked.length?'no-usable-excerpts':ranked[0].rank>0?'keyword-match':'body-fallback'});
  }
  return includeDiagnostics?{rows,documents}:rows;
}

export async function prepareLiteratureChunks(projectId,documentId,extractionId){
  const doc=await authorizeStructure(projectId,documentId,undefined,true);
  const extraction=await getDocumentStructure(projectId,documentId,extractionId);
  if(extraction.state!=='completed')throw new Error('Complete structure parsing before chunk preparation');
  const baseProfile=extraction.metadata?{...CHUNK_PROFILE,enrichmentHash:structureHash({metadata:extraction.metadata,removed:extraction.removedBlocks})}:CHUNK_PROFILE;
  const profile=extraction.tableRepairs?.some(r=>r.state==='accepted')?{...baseProfile,tableRepairHash:extraction.tableRepairHash}:baseProfile;
  const existing=await query('SELECT id,summary FROM literature_chunk_sets WHERE extraction_id=$1 AND profile_hash=$2',[extractionId,structureHash(profile)]);
  if(existing.rows[0])return existing.rows[0];
  const model=buildLiteratureChunks({...extraction,documentId,sourceHash:doc.sha256},{profile});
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
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,[c.id,model.id,c.ordinal,c.kind,JSON.stringify(c.sectionPath),c.retrievalText,c.textHash,c.tokenCount,JSON.stringify(c.members),JSON.stringify(c.contextMembers),JSON.stringify(c.segments),{blockIds:c.sourceBlockIds,locators:c.locators,assets:c.assets,visualTextMembers:c.visualMembers,visualReferences:c.visualReferences,tableRepair:c.tableRepair},JSON.stringify(c.issues),c.eligible]);
    const card=buildKnowledgeCard(doc,extractionId,model.id,model.chunks.map(c=>({id:c.id,ordinal:c.ordinal,kind:c.kind,eligible:c.eligible,retrieval_text:c.retrievalText,section_path:c.sectionPath,segments:c.segments,members:c.members,context_members:c.contextMembers,source_objects:{locators:c.locators}})),{structure:extraction});
    await client.query('INSERT INTO literature_knowledge_cards(chunk_set_id,document_id,extraction_id,version,card) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[model.id,documentId,extractionId,card.version,card]);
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
