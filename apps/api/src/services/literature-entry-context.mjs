import {scientificGraphHash} from './scientific-graph-policy.mjs';
import {sourceUnit,evidenceSourceTokenSize} from './evidence-context-policy.mjs';
export const ENTRY_CONTEXT_VERSION='literature-entry-context-v1';
const entryHash=(node,edges)=>scientificGraphHash({node,edges:edges.filter(e=>e.source===node.id&&e.relationship==='has-source')});

export function linkedEntryContextRows(graph,anchors,rows,{maxUnits=24}={}){
 if(!Number.isInteger(maxUnits)||maxUnits<1||maxUnits>100)throw new Error('Invalid linked-context limit');
 const byId=new Map(rows.map(r=>[r.id,r])),nodes=new Map(graph.nodes.map(n=>[n.id,n])),selected=new Set(anchors.map(r=>r.id)),contexts=new Map();let omitted=0;
 for(const anchor of anchors){
  const current=byId.get(anchor.id);if(!current||current.retrieval_text!==anchor.retrieval_text||current.document_id!==anchor.document_id||(current.chunk_set_id||current.set_id)!==(anchor.chunk_set_id||anchor.set_id))continue;
  for(const edge of graph.edges.filter(e=>e.relationship==='has-source'&&e.target===`chunk:${anchor.id}`)){
   const entry=nodes.get(edge.source);if(entry?.kind!=='candidate-entry'||entry.properties.documentId!==anchor.document_id||entry.properties.setId!==(anchor.chunk_set_id||anchor.set_id))continue;
   for(const linked of graph.edges.filter(e=>e.relationship==='has-source'&&e.source===entry.id&&e.target!==edge.target)){
    const evidence=linked.evidence,row=byId.get(evidence.chunkId);if(!row||selected.has(row.id)||row.document_id!==anchor.document_id||(row.chunk_set_id||row.set_id)!==entry.properties.setId||row.retrieval_text.slice(evidence.startUtf16,evidence.endUtf16)!==evidence.quote)continue;
    const key=scientificGraphHash([row.id,evidence.startUtf16,evidence.endUtf16]);
    if(!contexts.has(key)){if(contexts.size>=maxUnits){omitted++;continue;}contexts.set(key,{...row,graphQuote:evidence.quote,graphContext:{version:ENTRY_CONTEXT_VERSION,bindings:[],scope:'Quoted context for the listed candidate entries only, not every row or experiment. rowIndex is a zero-based source-table row index, not an experimental entry number. Roles and scientific interpretation remain unreviewed.'}});}
    const binding={entryKey:entry.id,anchorChunkId:anchor.id,entryHash:entryHash(entry,graph.edges),rowScopes:entry.properties.rowScopes||[],origin:entry.properties.origin,reviewStatus:entry.properties.reviewStatus};
    const bindings=contexts.get(key).graphContext.bindings;if(!bindings.some(b=>b.entryKey===binding.entryKey&&b.anchorChunkId===binding.anchorChunkId))bindings.push(binding);
   }
  }
 }
 return {rows:[...contexts.values()],omitted,graphHash:graph.hash};
}

export function checkEntryContextBindings(graph,sources){
 const byId=new Map(graph.nodes.map(n=>[n.id,n]));
 for(const source of sources)for(const unit of source.evidenceUnits||[source]){
  const context=unit.graphContext;if(!context)continue;
  if(context.version!==ENTRY_CONTEXT_VERSION||!context.bindings?.length)throw new Error('Invalid linked-entry context');
  for(const binding of context.bindings){
   const entry=byId.get(binding.entryKey),edges=graph.edges.filter(e=>e.source===binding.entryKey&&e.relationship==='has-source');
   if(!entry||entryHash(entry,graph.edges)!==binding.entryHash||entry.properties.documentId!==source.documentId||entry.properties.setId!==source.setId||scientificGraphHash(binding.rowScopes)!==scientificGraphHash(entry.properties.rowScopes||[])||binding.origin!==entry.properties.origin||binding.reviewStatus!==entry.properties.reviewStatus||!edges.some(e=>e.target===`chunk:${binding.anchorChunkId}`)||!edges.some(e=>e.target===`chunk:${unit.chunkId}`&&e.evidence.quote===unit.text))throw new Error('Candidate-entry context changed');
  }
 }
}

export function augmentEntryContext(selection,contexts,{maxTokens=5500,maxUnits=3}={}){
 if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>48000||!Number.isInteger(maxUnits)||maxUnits<1||maxUnits>4)throw new Error('Invalid context budget');
 const sources=structuredClone(selection.sources);let included=0,covered=0,omitted=contexts.omitted||0,tokens=sources.reduce((n,s)=>n+evidenceSourceTokenSize(s),0);
 for(const row of contexts.rows){
  if(typeof row.graphQuote!=='string'||!row.graphQuote.trim()||!row.retrieval_text?.includes(row.graphQuote)){omitted++;continue;}
  const source=sources.find(s=>s.documentId===row.document_id&&s.setId===(row.chunk_set_id||row.set_id)&&row.graphContext?.bindings?.some(b=>b.anchorChunkId===s.chunkId));
  if(!source){omitted++;continue;}
  const paperSources=sources.filter(s=>s.documentId===source.documentId&&s.setId===source.setId),paperUnits=paperSources.flatMap(s=>s.evidenceUnits);
  if(paperUnits.some(u=>u.chunkId===row.id&&u.text.includes(row.graphQuote))){covered++;continue;}
  if(paperUnits.length>=maxUnits||paperUnits.some(u=>u.chunkId===row.id)){omitted++;continue;}
  const unit={...sourceUnit(row,[],row.graphQuote),graphContext:row.graphContext},next={...source,evidenceUnits:[...source.evidenceUnits,unit]},delta=evidenceSourceTokenSize(next)-evidenceSourceTokenSize(source);
  if(evidenceSourceTokenSize(next)<=1400&&tokens+delta<=maxTokens){source.evidenceUnits.push(unit);tokens+=delta;included++;continue;}
  // Keep a full primary table intact. A linked note can use its own bounded
  // source group while sharing the same paper/unit and total-token limits.
  let suffix=sources.length+1;while(sources.some(s=>s.id===`S${suffix}`))suffix++;
  const supplement={id:`S${suffix}`,documentId:source.documentId,title:source.title,setId:source.setId,extractionId:source.extractionId,chunkId:row.id,pages:unit.pages,text:unit.text,evidenceUnits:[unit],contextOfChunkId:source.chunkId};
  const cost=evidenceSourceTokenSize(supplement);if(cost>1400||tokens+cost>maxTokens){omitted++;continue;}
  sources.push(supplement);tokens+=cost;included++;
 }
 return {...selection,sources,diagnostics:{...selection.diagnostics,selectedSourceTokens:tokens,selectedUnits:sources.reduce((n,s)=>n+s.evidenceUnits.length,0),entryContext:{status:'completed',included,covered,omitted,scope:'Additional exact source quotes only; preserves every previously selected source and unit.'}}};
}
