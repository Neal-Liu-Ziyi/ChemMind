import {query} from '../repositories/database.mjs';
import {currentMolecularRegions} from '../repositories/molecular-image-repository.mjs';
import {reviewedMolecularCandidates} from './molecular-candidate-review-policy.mjs';
import {MOLECULAR_IMAGE_PROFILE} from './molecular-image-policy.mjs';
import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {encodeMolecule,matchSmarts,rankMorganFingerprints} from '@auto-r/chemistry';
import {applyExperimentReviews} from './literature-experiment-policy.mjs';
import {refreshMolecularExperimentLinks} from './molecular-source-context.mjs';
export async function currentImageStructureLeads(projectId,client={query}){
 const regions=await currentMolecularRegions(client,projectId);if(!regions.length)return [];
 const rows=(await client.query("SELECT m.*,d.title FROM literature_molecular_images m JOIN literature_documents d ON d.id=m.document_id WHERE m.project_id=$1 AND m.state='completed' AND m.profile=$2 ORDER BY m.created_at",[projectId,MOLECULAR_IMAGE_PROFILE])).rows;
 const reviews=rows.length?(await client.query('SELECT * FROM literature_molecular_candidate_reviews WHERE project_id=$1 AND image_task_id=ANY($2::text[]) ORDER BY version',[projectId,rows.map(r=>r.id)])).rows:[];
 const cards=rows.length?(await client.query('SELECT chunk_set_id,card FROM literature_knowledge_cards WHERE chunk_set_id=ANY($1::text[])',[rows.map(r=>r.chunk_set_id)])).rows:[];
 const experimentReviews=rows.length?(await client.query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) ORDER BY version',[projectId,rows.map(r=>r.document_id)])).rows:[];
 return rows.flatMap(row=>{const region=regions.find(r=>r.chunk_set_id===row.chunk_set_id&&r.region.id===row.image_id&&r.region.assetHash===row.asset_hash);if(!region)return [];
  const card=cards.find(c=>c.chunk_set_id===row.chunk_set_id)?.card;const sourceContext=card?refreshMolecularExperimentLinks(applyExperimentReviews(card,experimentReviews.filter(r=>r.document_id===row.document_id)),region.region.sourceContext):null;
  return reviewedMolecularCandidates(row,reviews).filter(m=>m.canonicalSmiles&&!m.excluded&&(m.status==='parsed-candidate'||m.reviewStatus==='researcher-corrected-unverified')).map(m=>{const identity={contextHash:sourceContext?.hash||null,imageTaskId:row.id,candidateIndex:m.candidateIndex,reviewVersion:m.reviewVersion,sourceHash:m.sourceHash,canonicalSmiles:m.canonicalSmiles,assetHash:row.asset_hash,setId:row.chunk_set_id};return {id:`${row.id}:${m.candidateIndex}`,bindingHash:scientificGraphHash(identity),...identity,documentId:row.document_id,title:row.title,pages:region.region.pages,caption:region.region.caption,sourceContext,bbox:m.bbox,svg:m.svg,reviewStatus:m.reviewStatus,experimentalRole:'unresolved',imageUrl:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(row.document_id)}/structure/${encodeURIComponent(row.extraction_id)}/assets/${encodeURIComponent(row.input.filename)}`,url:`/api/projects/${encodeURIComponent(projectId)}/literature/${encodeURIComponent(row.document_id)}/file#page=${region.region.pages[0]}`,authority:'unverified image-derived lead; not original text or confirmed chemical evidence'};});});
}
export async function findImageStructureLeads(projectId,parsed,{signal,read=currentImageStructureLeads}={}){
 const all=await read(projectId),pool=all.slice(0,100),matches=[];
 if(parsed.type==='smiles'){const query=await encodeMolecule(parsed.value);if(query.status!=='validated')return {leads:[],examined:0};const encoded=[];for(const c of pool){signal?.throwIfAborted();const e=await encodeMolecule(c.canonicalSmiles);if(e.status==='validated')encoded.push({...c,morganFingerprint:e.morganFingerprint});}matches.push(...rankMorganFingerprints({queryFingerprint:query.morganFingerprint,candidates:encoded,maxResults:5,minScore:.2}));}
 else for(const c of pool){signal?.throwIfAborted();const m=await matchSmarts(c.canonicalSmiles,parsed.value);if(m.status==='validated'&&m.matched)matches.push({...c,score:1});}
 const leads=matches.slice(0,5).map(({morganFingerprint,...c})=>({...c,matchType:parsed.type==='smiles'?'candidate-morgan-tanimoto':'candidate-substructure'}));await verifyImageStructureLeads(projectId,leads,undefined,read);
 return {leads,examined:pool.length,coverageLimited:all.length>100};
}
export async function verifyImageStructureLeads(projectId,leads,client,read=currentImageStructureLeads){if(!leads?.length)return;const current=await read(projectId,client),byId=new Map(current.map(c=>[c.id,c]));if(leads.some(c=>byId.get(c.id)?.bindingHash!==c.bindingHash))throw Object.assign(new Error('图像候选已有更新，请重试以读取当前线索。'),{code:'PROJECT_IMAGE_LEAD_CHANGED'});}
