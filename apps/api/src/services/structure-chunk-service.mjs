import {parseStructureQuery} from './structure-query-policy.mjs';
import {searchProjectStructures,verifyProjectStructureSources} from './project-structure-search.mjs';
import {listLiteratureStructureCandidates} from '../repositories/literature-structure-candidate-repository.mjs';
import {currentImageStructureLeads,verifyImageStructureLeads} from './image-structure-leads.mjs';

function imageContextRows(lead,rows){
 if(!lead.sourceContext)return [];
 return rows.filter(row=>row.document_id===lead.documentId&&(row.chunk_set_id||row.set_id)===lead.setId&&(lead.sourceContext.references||[]).some(ref=>{
  if(typeof ref.mention!=='string'||!ref.mention||!Number.isInteger(ref.mentionStartUtf16)||!Number.isInteger(ref.mentionEndUtf16)||ref.mentionEndUtf16<=ref.mentionStartUtf16)return false;
  return (row.segments||[]).some(s=>{const m=s.member;if(m?.blockId!==ref.blockId||!Number.isInteger(m.startUtf16)||!Number.isInteger(m.endUtf16)||ref.mentionStartUtf16<m.startUtf16||ref.mentionEndUtf16>m.endUtf16)return false;const start=s.startUtf16+ref.mentionStartUtf16-m.startUtf16,end=s.startUtf16+ref.mentionEndUtf16-m.startUtf16;return row.retrieval_text.slice(start,end)===ref.mention;});
 }));
}

export async function retrieveStructureChunks(projectId,{queryText,rows,signal},deps={}){
 let parsed;try{parsed=parseStructureQuery(queryText);}catch(error){return {rows:[],reason:error.code||'invalid-structure-query'};}
 if(!parsed)return {rows:[],reason:'no-explicit-structure'};
 if(!rows.length)return {rows:[],reason:'empty-scope'};
 const documentIds=[...new Set(rows.map(r=>r.document_id))],allowed=new Set(documentIds);
 const found=await(deps.search||searchProjectStructures)(projectId,queryText,{signal,candidates:async()=>[],paperCandidates:async()=>{const result=await(deps.paperCandidates||listLiteratureStructureCandidates)({projectId,documentIds,limit:1001});return {...result,candidates:result.candidates.filter(c=>rows.some(r=>r.id===c.source.chunkId&&r.document_id===c.documentId&&(r.chunk_set_id||r.set_id)===c.source.setId))};},imageLeads:async()=>(await(deps.imageLeads||currentImageStructureLeads)(projectId)).filter(l=>allowed.has(l.documentId)&&imageContextRows(l,rows).length)});
 if(found.trace?.status==='invalid-query')return {rows:[],reason:'invalid-structure-query'};
 const matched=new Map();
 const add=(row,score,binding)=>{if(!matched.has(row.id))matched.set(row.id,{...row,structureScore:score,structureBindings:[]});const item=matched.get(row.id);item.structureScore=Math.max(item.structureScore,score);item.structureBindings.push(binding);};
 for(const source of found.sources||[]){
  if(source.structureOrigin!=='literal-literature-smiles'||!allowed.has(source.documentId))continue;
  const row=rows.find(r=>r.id===source.chunkId&&r.document_id===source.documentId&&(r.chunk_set_id||r.set_id)===source.setId&&r.retrieval_text.includes(source.text));
  if(row)add(row,source.score||0,{origin:'literal-smiles',source});
 }
 for(const lead of found.imageLeads||[]){
  if(!allowed.has(lead.documentId)||!lead.sourceContext)continue;
  for(const row of imageContextRows(lead,rows))add(row,lead.score||0,{origin:'unverified-image-context',lead:{id:lead.id,bindingHash:lead.bindingHash},figurePurpose:lead.sourceContext.kind});
 }
 signal?.throwIfAborted();const selected=[...matched.values()].sort((a,b)=>b.structureScore-a.structureScore||a.id.localeCompare(b.id)).slice(0,100).map((r,i)=>({...r,structureRank:i+1}));
 await(deps.verify||verifyStructureChunkBindings)(projectId,selected);signal?.throwIfAborted();
 return {rows:selected,trace:{queryType:parsed.type,query:parsed.value,examined:found.trace?.examined||0,tentativeExamined:found.trace?.tentativeExamined||0,literalMatches:(found.sources||[]).length,imageMatches:(found.imageLeads||[]).length,coverageLimited:!!found.trace?.coverageLimited||!!found.trace?.tentativeCoverageLimited,scope:'Current scoped paper chunks located by literal SMILES or unverified image-to-body references. Figure membership and similarity do not establish molecule identity, roles or a same-experiment pair.'}};
}

export async function verifyStructureChunkBindings(projectId,rows){
 const bindings=rows.flatMap(r=>r.structureBindings||[]);if(!bindings.length)return;
 try{await verifyProjectStructureSources(projectId,bindings.filter(b=>b.origin==='literal-smiles').map(b=>b.source));await verifyImageStructureLeads(projectId,bindings.filter(b=>b.origin==='unverified-image-context').map(b=>b.lead));}
 catch(error){throw Object.assign(new Error('结构候选或图像来源已变化，请重新检索当前文献。'),{code:'PAPER_SOURCE_CHANGED',cause:error});}
}
