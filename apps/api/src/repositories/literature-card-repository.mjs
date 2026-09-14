import {query} from './database.mjs';
import {CHEMICAL_ENTITY_VERSION} from '../services/chemical-entity-policy.mjs';
import {buildKnowledgeCard,KNOWLEDGE_CARD_VERSION} from '../services/paper-query-policy.mjs';
import {SEMANTIC_CARD_VERSION} from '../services/literature-semantic-policy.mjs';
import {applyExperimentReviews,EXPERIMENT_BINDING_VERSION} from '../services/literature-experiment-policy.mjs';
import {getDocumentStructure} from './literature-structure-repository.mjs';
import {extractLiteratureStructures,literatureStructureProfile} from '../services/literature-structure-candidates.mjs';
import {molecularImageResults} from './molecular-image-repository.mjs';
import {refreshMolecularExperimentLinks} from '../services/molecular-source-context.mjs';
export async function getProjectKnowledgeCards(projectId,documentIds=[]){
  const structureProfile=await literatureStructureProfile();
  const rows=(await query(`SELECT d.id,d.title,e.id AS extraction_id,s.id AS set_id,k.card FROM literature_documents d
    JOIN project_literature_links l ON l.document_id=d.id AND l.project_id=$1 JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
    LEFT JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
    LEFT JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
    LEFT JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id WHERE d.lifecycle_status='active' AND ($2::text[]='{}' OR d.id=ANY($2)) ORDER BY d.id`,[projectId,documentIds])).rows;
  const cards=[],pending=[];
  for(const row of rows){
    if(!row.set_id){pending.push({documentId:row.id,title:row.title});continue;}
    if(row.card?.version===KNOWLEDGE_CARD_VERSION&&row.card.entityVersion===CHEMICAL_ENTITY_VERSION&&row.card.observations?.version===SEMANTIC_CARD_VERSION&&row.card.observations.bindingVersion===EXPERIMENT_BINDING_VERSION&&row.card.excerpts?.every(e=>Number.isInteger(e.ordinal)&&Array.isArray(e.segments))&&row.card.structureCandidates?.profile?.hash===structureProfile.hash){cards.push(row.card);continue;}
    const chunks=(await query('SELECT * FROM literature_chunks WHERE set_id=$1 ORDER BY ordinal',[row.set_id])).rows;
    const structure=await getDocumentStructure(projectId,row.id,row.extraction_id);
    const card=buildKnowledgeCard(row,row.extraction_id,row.set_id,chunks,{structure});
    card.structureCandidates=await extractLiteratureStructures(card,structure,{profile:structureProfile});
    await query('INSERT INTO literature_knowledge_cards(chunk_set_id,document_id,extraction_id,version,card) VALUES($1,$2,$3,$4,$5) ON CONFLICT(chunk_set_id) DO UPDATE SET version=EXCLUDED.version,card=EXCLUDED.card WHERE literature_knowledge_cards.version<>EXCLUDED.version OR literature_knowledge_cards.card IS DISTINCT FROM EXCLUDED.card',[row.set_id,row.id,row.extraction_id,card.version,card]);cards.push(card);
  }
  const reviews=cards.length?(await query('SELECT * FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) ORDER BY version',[projectId,cards.map(c=>c.documentId)])).rows:[];
  const images=cards.length?await molecularImageResults(projectId,cards.map(c=>c.documentId)):[];
  return {cards:cards.map(c=>{const card=applyExperimentReviews(c,reviews.filter(r=>r.document_id===c.documentId));return {...card,structureCandidates:{...card.structureCandidates,imageRegions:card.structureCandidates.imageRegions.map(i=>({...i,sourceContext:refreshMolecularExperimentLinks(card,i.sourceContext),recognition:images.find(r=>r.image_id===i.id&&r.asset_hash===i.assetHash&&r.chunk_set_id===card.setId)||null}))}};}),pending};
}
export async function readCardAssessments(setIds,queryHash){return (await query('SELECT chunk_set_id,result FROM literature_card_assessments WHERE chunk_set_id=ANY($1::text[]) AND query_hash=$2',[setIds,queryHash])).rows;}
export async function saveCardAssessment(setId,queryHash,result){await query('INSERT INTO literature_card_assessments(chunk_set_id,query_hash,result) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[setId,queryHash,result]);}
