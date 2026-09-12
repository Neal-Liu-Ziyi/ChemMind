import {getProjectKnowledgeCards} from './literature-card-repository.mjs';
import {query} from './database.mjs';
export async function listLiteratureStructureCandidates({projectId,documentIds=[],limit=1000}){
 const p=(await query('SELECT p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];if(!p||p.status!=='active'||p.mode==='public-sandbox'||p.program_status!=='active')return {candidates:[],pendingImages:0,unparsedDocuments:0};
 const library=await getProjectKnowledgeCards(projectId,documentIds),candidates=[];let pendingImages=0,omitted=0,unreviewedImageCandidates=0;
 for(const card of library.cards){const c=card.structureCandidates;unreviewedImageCandidates+=c.imageRegions.reduce((n,i)=>n+(i.recognition?.result?.molecules.length||0),0);pendingImages+=c.imageRegions.filter(i=>i.recognition?.state!=='completed').length;omitted+=c.omitted;for(const e of c.entries){if(e.status!=='parsed')continue;if(candidates.length>=limit){omitted++;continue;}candidates.push({id:e.id,encodingId:c.profile.hash,...c.profile,canonicalSmiles:e.canonicalSmiles,morganFingerprint:e.morganFingerprint,documentId:card.documentId,title:card.title,source:e.source,role:'unresolved',evidenceBasis:'reported',origin:'literal-literature-smiles'});}}
 return {candidates,pendingImages,unreviewedImageCandidates,omitted,unparsedDocuments:library.pending.length};
}
