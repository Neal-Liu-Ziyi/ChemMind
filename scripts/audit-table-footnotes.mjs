import {query,closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {buildSemanticObservations} from '../apps/api/src/services/literature-semantic-policy.mjs';
import {getDocumentStructure} from '../apps/api/src/repositories/literature-structure-repository.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/audit-table-footnotes.mjs PROJECT_ID');
try{
 const cards=(await query(`SELECT k.card FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id JOIN projects p ON p.id=l.project_id AND p.program_id=d.program_id
 JOIN LATERAL (SELECT id FROM literature_extractions WHERE document_id=d.id AND source_sha256=d.sha256 AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 1) e ON TRUE
 JOIN LATERAL (SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE JOIN literature_knowledge_cards k ON k.chunk_set_id=s.id WHERE p.id=$1 AND d.lifecycle_status='active'`,[projectId])).rows.map(r=>r.card);
 const totals={papers:cards.length,entries:0,entriesWithNotes:0,scopedLinks:0,isolatedYieldFields:0,citedEntries:0,reuseEntries:0,unresolved:0,invalid:0},samples=[];
 for(const c of cards){const structure=await getDocumentStructure(projectId,c.documentId,c.extractionId),observations=buildSemanticObservations({...c,structure});
  for(const entry of observations.experiments){totals.entries++;const links=entry.footnoteLinks||[];totals.scopedLinks+=links.length;totals.unresolved+=(entry.unresolvedFootnotes||[]).length;if(links.length)totals.entriesWithNotes++;totals.isolatedYieldFields+=entry.fields.filter(f=>f.automaticRoleBeforeFootnote&&f.role==='isolated-yield').length;if(entry.origin==='cited-work')totals.citedEntries++;if(links.some(l=>l.reuse))totals.reuseEntries++;
   const record=observations.records.find(r=>r.id===entry.observationId);
   for(const l of links){const external=l.note.evidence&&c.excerpts.some(e=>e.chunkId===l.note.evidence.chunkId&&e.text.slice(l.note.evidence.startUtf16,l.note.evidence.endUtf16)===l.note.quote&&l.note.pages.every(p=>e.pages.includes(p)));
    if((!record.evidence.quote.includes(l.note.quote)||!record.tableContext.some(n=>n.blockId===l.note.blockId&&n.quote===l.note.quote&&l.note.pages.every(p=>n.pages.includes(p))))&&!external||l.fieldIds.some(id=>!entry.fields.some(f=>f.id===id)))totals.invalid++;
    const marker=l.headerId?record.tableContext.find(h=>h.cellId===l.headerId):l.captionId?record.tableContext.find(h=>h.blockId===l.captionId):record.tableRows.flatMap(r=>r.cells).find(cell=>cell.cellId===l.cellId);if(marker?.quote!==l.markerQuote)totals.invalid++;
   }
  }
  if(observations.experiments.some(e=>e.footnoteLinks?.length))samples.push({title:c.title,entries:observations.experiments.filter(e=>e.footnoteLinks?.length).map(e=>({row:e.fields[0].source.row,origin:e.origin,markers:e.footnoteLinks.map(l=>`${l.marker}:${l.scope}`),measurement:e.fields.filter(f=>f.automaticRoleBeforeFootnote).map(f=>({value:f.raw,basis:f.role}))}))});
 }
 console.log(JSON.stringify({totals,samples,scope:'Source marker and scope checks, not full scientific validation; repeated column notes count once per affected entry.'}));if(totals.invalid)process.exitCode=1;
}finally{await closeDatabase();}
