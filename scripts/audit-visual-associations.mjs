import {query,closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {listDocumentStructures,getDocumentStructure} from '../apps/api/src/repositories/literature-structure-repository.mjs';
import {buildLiteratureChunks} from '../apps/api/src/services/literature-chunk-policy.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Usage: node --env-file-if-exists=.env scripts/audit-visual-associations.mjs PROJECT_ID');
try{
 const rows=await listDocumentStructures(projectId),totals={papers:0,captions:0,changed:0,unresolved:0,references:0,resolvedReferences:0,invalid:0},samples=[];
 for(const doc of rows.filter(r=>r.state==='completed')){
  const structure=await getDocumentStructure(projectId,doc.document_id,doc.id),model=buildLiteratureChunks({...structure,documentId:doc.document_id}),reps=new Map(model.representations.map(r=>[r.id,r]));
  const old=doc.chunk_set_id?(await query('SELECT members,context_members FROM literature_chunks WHERE set_id=$1',[doc.chunk_set_id])).rows:[];
  for(const chunk of old)for(const m of [...chunk.members,...chunk.context_members])if(reps.get(m.representationId)?.text.slice(m.startUtf16,m.endUtf16)!==m.exactText)totals.invalid++;
  totals.papers++;totals.captions+=structure.visualAssociations.resolutions.length;totals.changed+=structure.visualAssociations.changed;totals.unresolved+=structure.visualAssociations.unresolved;
  for(const c of model.chunks)for(const ref of c.visualReferences){totals.references++;if(ref.status==='resolved')totals.resolvedReferences++;
   const source=structure.blocks.find(b=>b.id===ref.sourceBlockId);if(!source||source.content.text.slice(ref.startUtf16,ref.endUtf16)!==ref.mention)totals.invalid++;
   if(ref.status==='resolved'&&!structure.blocks.some(b=>b.id===ref.targetId))totals.invalid++;
   if(ref.status!=='resolved'&&(ref.assets.length||ref.targetId))totals.invalid++;
  }
  if(structure.visualAssociations.changed)samples.push({title:doc.title,changes:structure.visualAssociations.resolutions.filter(r=>r.changed).map(r=>({label:r.label,basis:r.basis,target:r.targetId,caption:structure.blocks.find(b=>b.id===r.captionId)?.content.text.slice(0,120)}))});
 }
 console.log(JSON.stringify({totals,samples}));if(totals.invalid)process.exitCode=1;
}finally{await closeDatabase();}
