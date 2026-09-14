import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {query,closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {buildKnowledgeCard} from '../apps/api/src/services/paper-query-policy.mjs';
import {getDocumentStructure} from '../apps/api/src/repositories/literature-structure-repository.mjs';
const projectId=process.argv[2],refresh=process.argv.includes('--refresh');
if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/audit-semantic-cards.mjs PROJECT_ID [--refresh]');
try{
 const library=await getProjectKnowledgeCards(projectId),totals={papers:library.cards.length,records:0,tables:0,experiments:0,bindings:{},origins:{},invalid:0,omitted:0};
 for(const saved of library.cards){
  const chunks=(await query('SELECT * FROM literature_chunks WHERE set_id=$1 ORDER BY ordinal',[saved.setId])).rows;
  const structure=await getDocumentStructure(projectId,saved.documentId,saved.extractionId);
  const card=buildKnowledgeCard({id:saved.documentId,title:saved.title},saved.extractionId,saved.setId,chunks,{structure});
  for(const r of card.observations.records){
   totals.records++;if(r.tableRows)totals.tables++;totals.origins[r.origin]=(totals.origins[r.origin]||0)+1;
   const e=card.excerpts.find(e=>e.chunkId===r.evidence.chunkId);
   if(!e||e.text.slice(r.evidence.startUtf16,r.evidence.endUtf16)!==r.evidence.quote||!r.evidence.pages.length||!r.evidence.pages.every(p=>e.pages.includes(p))||r.experimentId!==null||r.reviewStatus!=='unreviewed')totals.invalid++;
   for(const row of r.tableRows||[])for(const cell of row.cells)if(!e.members.some(m=>m.cellId===cell.cellId&&m.row===row.row&&m.blockId===row.blockId&&m.exactText===cell.quote))totals.invalid++;
  }
  totals.omitted+=card.observations.coverage.omittedRecords;
  for(const entry of card.observations.experiments){totals.experiments++;totals.bindings[entry.binding]=(totals.bindings[entry.binding]||0)+1;
   const record=card.observations.records.find(r=>r.id===entry.observationId);if(!record||entry.formalExperiment!==false)totals.invalid++;
   for(const field of entry.fields){const fieldRecord=field.source.observationId?card.observations.records.find(r=>r.id===field.source.observationId):record;if(field.source.cellId){if(!fieldRecord?.tableRows?.some(row=>row.blockId===field.source.blockId&&row.row===field.source.row&&row.cells.some(c=>c.cellId===field.source.cellId&&c.quote===field.raw)))totals.invalid++;}else if(fieldRecord?.evidence.quote.slice(field.source.startUtf16,field.source.endUtf16)!==field.raw)totals.invalid++;}
   for(const unit of entry.evidenceUnits||[entry.evidence]){const e=card.excerpts.find(e=>e.chunkId===unit.chunkId);if(!e||e.text.slice(unit.startUtf16,unit.endUtf16)!==unit.quote)totals.invalid++;}
  }
  for(const item of [...card.observations.compoundReferences.definitions,...card.observations.compoundReferences.references]){const e=card.excerpts.find(e=>e.chunkId===item.evidence.chunkId);if(!e||e.text.slice(item.evidence.startUtf16,item.evidence.endUtf16)!==item.evidence.quote||!item.evidence.pages.every(p=>e.pages.includes(p)))totals.invalid++;}
  if(refresh){if(totals.invalid)throw new Error('Source validation failed; no invalid card is published');await query('UPDATE literature_knowledge_cards SET version=$2,card=$3 WHERE chunk_set_id=$1',[card.setId,card.version,card]);}
 }
 console.log(JSON.stringify({...totals,explicitRefresh:refresh,automaticCardUpgradeEnabled:true,externalModelCalls:0,scope:'Exact source fields and row mapping only; card loading may upgrade derived caches, scientific interpretation remains unreviewed'}));if(totals.invalid)process.exitCode=1;
}finally{await closeDatabase();}
